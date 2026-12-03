import HID from 'node-hid';
import type { IDeviceAdapter } from '../../../shared/extensions';
import type {
  BatteryInfo,
  ConnectionMode,
  DeviceOnlineState,
  KeyboardConfig,
  KeyboardConfigPatch,
  LogicalDeviceSummary,
} from '../../../shared/types';
import type { HidQueue } from '../../hid/HidQueue';
import { VXE_V87_LAYOUT, VXE_V87_LIGHT_MODES, VXE_V87_SLEEP_OPTIONS } from './layout';
import { V87Protocol, V87_24G_PID, V87_WIRED_PID, VXE_VID } from './protocol';

function rateIdxToHz(idx: number): 1000 | 500 | 250 | 125 {
  if (idx === 1) return 500;
  if (idx === 2) return 250;
  if (idx === 3) return 125;
  return 1000;
}

function hzToRateIdx(hz: 1000 | 500 | 250 | 125): number {
  if (hz === 500) return 1;
  if (hz === 250) return 2;
  if (hz === 125) return 3;
  return 0;
}

function speedRawToUi(raw: number): number {
  if (raw === 4) return 0;
  if (raw === 3) return 1;
  if (raw === 2) return 2;
  if (raw === 1) return 3;
  return 4;
}

function speedUiToRaw(ui: number): number {
  if (ui <= 0) return 4;
  if (ui === 1) return 3;
  if (ui === 2) return 2;
  if (ui === 3) return 1;
  return 0;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [103, 204, 251];
  return [
    parseInt(clean.slice(0, 2), 16) || 0,
    parseInt(clean.slice(2, 4), 16) || 0,
    parseInt(clean.slice(4, 6), 16) || 0,
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

export interface WeishengAdapterOptions {
  id: string;
  name: string;
  brand: string;
  model: string;
  wiredPids: number[];
  donglePids: number[];
}

const DEFAULT_VXE_V87_OPTS: WeishengAdapterOptions = {
  id: 'vxe-v87',
  name: 'VXE V87',
  brand: 'VGN / VXE',
  model: 'VXE V87 三模机械键盘',
  wiredPids: [V87_WIRED_PID],
  donglePids: [V87_24G_PID],
};

const WEISHENG_CAPABILITIES = {
  hasBattery: true,
  hasRgb: true,
  hasFnLayer: true,
  hasDpiStages: false,
  hasSensorTuning: false,
  supportsWiredAnd24gMerge: true,
  hasKeyRemap: true,
  hasPerformanceTuning: true,
};

export class VxeV87Adapter implements IDeviceAdapter<KeyboardConfig, KeyboardConfigPatch> {
  readonly id: string;
  readonly mergeKey: string;
  private readonly opts: WeishengAdapterOptions;

  private channels = new Map<ConnectionMode, { proto: V87Protocol; path: string }>();
  private state: DeviceOnlineState = 'disconnected';
  private funcBuffer: Uint8Array = new Uint8Array(48);
  private rawDefaultKeys: Uint8Array = new Uint8Array(384);
  private rawFnKeys: Uint8Array = new Uint8Array(384);
  private cachedBattery: BatteryInfo = { level: 100, charging: false };
  private cachedVersion = 'v6a06';
  private hasSyncedOnce = false;
  private lastResponsiveMode: ConnectionMode | null = null;

  constructor(private readonly queue: HidQueue, opts: WeishengAdapterOptions = DEFAULT_VXE_V87_OPTS) {
    this.opts = opts;
    this.id = opts.id;
    this.mergeKey = opts.id;
    // Initialize default key arrays from layout
    for (const k of VXE_V87_LAYOUT) {
      const off = k.index * 3;
      this.rawDefaultKeys[off] = k.defaultValue[0];
      this.rawDefaultKeys[off + 1] = k.defaultValue[1];
      this.rawDefaultKeys[off + 2] = k.defaultValue[2];
      this.rawFnKeys[off] = k.defaultFnValue[0];
      this.rawFnKeys[off + 1] = k.defaultFnValue[1];
      this.rawFnKeys[off + 2] = k.defaultFnValue[2];
    }
  }

  matchDevice(vid: number, pid: number, usagePage?: number, usage?: number): ConnectionMode | null {
    if (vid !== VXE_VID || usagePage !== 0xff1c || usage !== 0x0092) return null;
    if (this.opts.wiredPids.includes(pid)) return 'wired';
    if (this.opts.donglePids.includes(pid)) return 'dongle24g';
    return null;
  }

  syncConnectedChannels(allDevices: HID.Device[]): void {
    const found = new Map<ConnectionMode, string>();
    for (const d of allDevices) {
      if (d.vendorId !== VXE_VID || d.usagePage !== 0xff1c || d.usage !== 0x0092 || !d.path) continue;
      if (this.opts.wiredPids.includes(d.productId)) found.set('wired', d.path);
      if (this.opts.donglePids.includes(d.productId)) found.set('dongle24g', d.path);
    }

    for (const [mode, ch] of this.channels) {
      if (!found.has(mode) || found.get(mode) !== ch.path) {
        ch.proto.close();
        this.channels.delete(mode);
      }
    }
    for (const [mode, path] of found) {
      if (!this.channels.has(mode)) {
        this.channels.set(mode, { proto: new V87Protocol(path, mode === 'dongle24g', this.queue), path });
      }
    }
    if (this.channels.size === 0) {
      this.state = 'disconnected';
    }
  }

  private async pickResponsiveProtocol(): Promise<{ mode: ConnectionMode; proto: V87Protocol } | null> {
    // Prefer wired when both wired and 2.4G dongle are present
    const order: ConnectionMode[] = ['wired', 'dongle24g'];
    for (const mode of order) {
      const ch = this.channels.get(mode);
      if (!ch) continue;
      const bat = await ch.proto.getBattery();
      if (bat !== null) {
        // Wired 100% is full, not actively charging
        this.cachedBattery = { level: bat, charging: mode === 'wired' && bat < 100 };
        this.state = 'online';
        this.lastResponsiveMode = mode;
        return { mode, proto: ch.proto };
      }
    }
    this.lastResponsiveMode = null;
    if (this.channels.size > 0) {
      this.state = 'sleeping';
    }
    return null;
  }

  private getFastProtocol(): { mode: ConnectionMode; proto: V87Protocol } | null {
    if (this.lastResponsiveMode) {
      const ch = this.channels.get(this.lastResponsiveMode);
      if (ch) return { mode: this.lastResponsiveMode, proto: ch.proto };
    }
    return null;
  }

  getState(): DeviceOnlineState {
    return this.state;
  }

  async refreshBattery(): Promise<void> {
    await this.pickResponsiveProtocol();
  }

  private buildConfigObject(): KeyboardConfig {
    const f = this.funcBuffer;
    const sleepIdx = VXE_V87_SLEEP_OPTIONS.findIndex(
      (opt) => opt.bytes[0] === f[13] && opt.bytes[1] === f[14]
    );
    const defaultKeys: [number, number, number][] = [];
    const fnKeys: [number, number, number][] = [];
    for (let i = 0; i < 128; i++) {
      const o = i * 3;
      defaultKeys.push([this.rawDefaultKeys[o] ?? 0, this.rawDefaultKeys[o + 1] ?? 0, this.rawDefaultKeys[o + 2] ?? 0]);
      fnKeys.push([this.rawFnKeys[o] ?? 0, this.rawFnKeys[o + 1] ?? 0, this.rawFnKeys[o + 2] ?? 0]);
    }

    return {
      deviceId: this.id,
      protocolName: 'Weisheng 64B',
      firmwareVersion: this.cachedVersion,
      battery: this.cachedBattery,
      capabilities: WEISHENG_CAPABILITIES,
      lightModes: VXE_V87_LIGHT_MODES,
      luminanceMax: 4,
      speedMax: 4,
      lighting: {
        enabled: f[28] === 0,
        mode: f[1] || 1,
        luminance: f[2] ?? 4,
        speed: speedRawToUi(f[3] ?? 2),
        direction: f[4] !== 0,
        chroma: f[5] !== 0,
        color: rgbToHex(f[6] ?? 103, f[7] ?? 204, f[8] ?? 251),
      },
      performance: {
        pollingRate: rateIdxToHz(f[22] ?? 0),
        osMode: f[27] !== 0 ? 'mac' : 'win',
        lockWin: f[21] !== 0,
        wasdSwap: f[19] !== 0,
        sixKeyRollover: f[20] !== 0,
        lowLatency: f[33] !== 0,
        sleepIndex: sleepIdx >= 0 ? sleepIdx : 3,
      },
      layout: VXE_V87_LAYOUT,
      defaultKeys,
      fnKeys,
    };
  }

  getCachedSummary(): LogicalDeviceSummary {
    const availableModes = Array.from(this.channels.keys());
    const activeMode: ConnectionMode =
      this.lastResponsiveMode && this.channels.has(this.lastResponsiveMode)
        ? this.lastResponsiveMode
        : availableModes.includes('wired')
          ? 'wired'
          : 'dongle24g';
    const modeName = VXE_V87_LIGHT_MODES.find((m) => m.value === (this.funcBuffer[1] || 1))?.name ?? '常亮';
    const rate = rateIdxToHz(this.funcBuffer[22] ?? 0);

    return {
      id: this.id,
      name: this.opts.name,
      brand: this.opts.brand,
      model: this.opts.model,
      protocolId: 'weisheng-64b',
      protocolName: 'Weisheng 64B',
      kind: 'keyboard',
      state: this.channels.size === 0 ? 'disconnected' : this.state,
      activeMode,
      availableModes,
      battery: this.channels.size > 0 ? this.cachedBattery : null,
      firmwareVersion: this.cachedVersion,
      capabilities: WEISHENG_CAPABILITIES,
      highlights: [
        this.funcBuffer[28] === 0 ? `RGB · ${modeName}` : 'RGB · 已关闭',
        `${rate} Hz · ${this.funcBuffer[27] !== 0 ? 'Mac' : 'Win'} 模式`,
      ],
    };
  }

  async getSummary(): Promise<LogicalDeviceSummary> {
    const active = await this.pickResponsiveProtocol();

    if (active && !this.hasSyncedOnce) {
      await this.readFullConfig().catch(() => undefined);
    }

    return this.getCachedSummary();
  }

  async readFullConfig(): Promise<KeyboardConfig> {
    const active = await this.pickResponsiveProtocol();
    if (!active) {
      return this.buildConfigObject();
    }

    const ver = await active.proto.getVersion();
    if (ver) this.cachedVersion = ver;

    const func = await active.proto.getFunctionBuffer();
    if (func) this.funcBuffer = func;

    const defKeys = await active.proto.readKeyMatrix('default');
    if (defKeys && defKeys.length >= 360) {
      this.rawDefaultKeys.set(defKeys.slice(0, 384));
    }

    const fnKeys = await active.proto.readKeyMatrix('fn');
    if (fnKeys && fnKeys.length >= 360) {
      this.rawFnKeys.set(fnKeys.slice(0, 384));
    }

    this.hasSyncedOnce = true;
    return this.buildConfigObject();
  }

  async applyPatch(patch: KeyboardConfigPatch): Promise<KeyboardConfig> {
    let active = this.getFastProtocol();
    if (!active) {
      active = await this.pickResponsiveProtocol();
    }
    if (!active) {
      throw new Error('VXE V87 当前未响应，请确认键盘已连接有线或处于 2.4G 模式');
    }

    const executeWrite = async (proto: V87Protocol): Promise<boolean> => {
      if (patch.type === 'lighting') {
        const v = patch.value;
        if (v.enabled !== undefined) this.funcBuffer[28] = v.enabled ? 0 : 1;
        if (v.mode !== undefined) {
          this.funcBuffer[1] = v.mode;
          this.funcBuffer[28] = v.mode === 20 ? 1 : 0;
        }
        if (v.luminance !== undefined) this.funcBuffer[2] = Math.max(0, Math.min(4, v.luminance));
        if (v.speed !== undefined) this.funcBuffer[3] = speedUiToRaw(v.speed);
        if (v.direction !== undefined) this.funcBuffer[4] = v.direction ? 1 : 0;
        if (v.chroma !== undefined) this.funcBuffer[5] = v.chroma ? 1 : 0;
        if (v.color !== undefined) {
          const [r, g, b] = hexToRgb(v.color);
          this.funcBuffer[6] = r;
          this.funcBuffer[7] = g;
          this.funcBuffer[8] = b;
        }
        return await proto.setFunctionBuffer(this.funcBuffer);
      } else if (patch.type === 'performance') {
        const v = patch.value;
        if (v.pollingRate !== undefined) this.funcBuffer[22] = hzToRateIdx(v.pollingRate);
        if (v.osMode !== undefined) this.funcBuffer[27] = v.osMode === 'mac' ? 1 : 0;
        if (v.lockWin !== undefined) this.funcBuffer[21] = v.lockWin ? 1 : 0;
        if (v.wasdSwap !== undefined) this.funcBuffer[19] = v.wasdSwap ? 1 : 0;
        if (v.sixKeyRollover !== undefined) this.funcBuffer[20] = v.sixKeyRollover ? 1 : 0;
        if (v.lowLatency !== undefined) this.funcBuffer[33] = v.lowLatency ? 1 : 0;
        if (v.sleepIndex !== undefined) {
          const opt = VXE_V87_SLEEP_OPTIONS[v.sleepIndex] ?? VXE_V87_SLEEP_OPTIONS[3];
          this.funcBuffer[13] = opt.bytes[0];
          this.funcBuffer[14] = opt.bytes[1];
        }
        return await proto.setFunctionBuffer(this.funcBuffer);
      } else if (patch.type === 'key') {
        const target = patch.layer === 'fn' ? this.rawFnKeys : this.rawDefaultKeys;
        const off = patch.keyIndex * 3;
        target[off] = patch.value[0];
        target[off + 1] = patch.value[1];
        target[off + 2] = patch.value[0] === 20 && patch.value[2] === 0 ? 255 : patch.value[2];
        return await proto.writeKeyMatrix(patch.layer, target);
      }
      return true;
    };

    const ok = await executeWrite(active.proto);
    if (!ok) {
      // Cached channel failed (e.g. cable unplugged); probe other channel and retry once
      const fallback = await this.pickResponsiveProtocol();
      if (!fallback) {
        throw new Error('VXE V87 写入超时，请确认设备已连接');
      }
      await executeWrite(fallback.proto);
    }

    return this.buildConfigObject();
  }

  dispose(): void {
    for (const ch of this.channels.values()) ch.proto.close();
    this.channels.clear();
  }
}
