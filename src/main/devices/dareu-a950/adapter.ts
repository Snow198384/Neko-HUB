import HID from 'node-hid';
import type { IDeviceAdapter } from '../../../shared/extensions';
import type {
  BatteryInfo,
  ConnectionMode,
  DeviceOnlineState,
  DpiStage,
  LogicalDeviceSummary,
  MouseButtonBinding,
  MouseConfig,
  MouseConfigPatch,
} from '../../../shared/types';
import type { HidQueue } from '../../hid/HidQueue';
import { dpiIdToValue, dpiValueToId } from './dpiMap';
import { A950Protocol, A950_24G_PID, A950_WIRED_PID, DAREU_VID, compxChecksum } from './protocol';

const DEFAULT_STAGE_COLORS = ['#ef4444', '#3b82f6', '#22c55e', '#a855f7', '#f59e0b'];

const DEFAULT_BUTTONS: MouseButtonBinding[] = [
  { keyId: 1, label: '左键', actionType: 'mouse_button', param: 1 },
  { keyId: 2, label: '右键', actionType: 'mouse_button', param: 2 },
  { keyId: 3, label: '中键', actionType: 'mouse_button', param: 3 },
  { keyId: 4, label: '后退', actionType: 'mouse_button', param: 4 },
  { keyId: 5, label: '前进', actionType: 'mouse_button', param: 5 },
  { keyId: 6, label: 'DPI 循环', actionType: 'dpi_cycle', param: 0 },
];

const A950_CAPABILITIES = {
  hasBattery: true,
  hasRgb: false,
  hasFnLayer: false,
  hasDpiStages: true,
  hasSensorTuning: true,
  supportsWiredAnd24gMerge: true,
  hasButtonRemap: true,
  hasPollingRate: true,
  hasSleepTimer: true,
};

const DEFAULT_CONFIG: MouseConfig = {
  deviceId: 'dareu-a950',
  protocolName: 'Compx 17B',
  firmwareVersion: '01.02',
  battery: { level: 95, charging: false, cached: true },
  state: 'sleeping',
  activeProfile: 1,
  pollingRate: 1000,
  supportedPollingRates: [125, 250, 500, 1000],
  dpiRange: { min: 100, max: 12000, step: 50 },
  capabilities: A950_CAPABILITIES,
  stageCount: 5,
  activeStage: 3,
  dpiStages: [400, 800, 1600, 3200, 6400].map((v, idx) => ({
    index: idx + 1,
    value: v,
    color: DEFAULT_STAGE_COLORS[idx],
  })),
  buttons: DEFAULT_BUTTONS,
  sensor: {
    lodMm: 1,
    debounceMs: 4,
    motionSync: true,
    angleSnapping: false,
    rippleControl: false,
  },
  sleepSeconds: 300,
};

function rateIdToHz(id: number): 125 | 250 | 500 | 1000 {
  if (id === 8) return 125;
  if (id === 4) return 250;
  if (id === 2) return 500;
  return 1000;
}

function hzToRateId(hz: number): number {
  if (hz === 125) return 8;
  if (hz === 250) return 4;
  if (hz === 500) return 2;
  return 1;
}

export class DareuA950Adapter implements IDeviceAdapter<MouseConfig, MouseConfigPatch> {
  readonly id = 'dareu-a950';
  readonly mergeKey = 'dareu-a950';

  private channels = new Map<ConnectionMode, { proto: A950Protocol; featPath: string }>();
  private state: DeviceOnlineState = 'disconnected';
  private cachedBattery: BatteryInfo = { level: 95, charging: false, cached: true };
  private cachedConfig: MouseConfig = structuredClone(DEFAULT_CONFIG);
  private hasSyncedOnce = false;

  constructor(private readonly queue: HidQueue) {}

  matchDevice(vid: number, pid: number, usagePage?: number, usage?: number): ConnectionMode | null {
    if (vid !== DAREU_VID) return null;
    if (usagePage !== 0xff02 || usage !== 0x0002) return null;
    if (pid === A950_WIRED_PID) return 'wired';
    if (pid === A950_24G_PID) return 'dongle24g';
    return null;
  }

  syncConnectedChannels(allDevices: HID.Device[]): void {
    const found = new Map<ConnectionMode, { featPath: string; inPath: string | null }>();
    for (const d of allDevices) {
      if (d.vendorId !== DAREU_VID || !d.path) continue;
      if (d.productId === A950_WIRED_PID && d.usagePage === 0xff02 && d.usage === 0x0002) {
        const inDev = allDevices.find(
          (x) => x.vendorId === DAREU_VID && x.productId === A950_WIRED_PID && x.usagePage === 0xff01
        );
        found.set('wired', { featPath: d.path, inPath: inDev?.path ?? null });
      }
      if (d.productId === A950_24G_PID && d.usagePage === 0xff02 && d.usage === 0x0002) {
        const inDev = allDevices.find(
          (x) => x.vendorId === DAREU_VID && x.productId === A950_24G_PID && x.usagePage === 0xff01
        );
        found.set('dongle24g', { featPath: d.path, inPath: inDev?.path ?? null });
      }
    }

    for (const [mode, ch] of this.channels) {
      if (!found.has(mode) || found.get(mode)!.featPath !== ch.featPath) {
        ch.proto.close();
        this.channels.delete(mode);
      }
    }
    for (const [mode, info] of found) {
      if (!this.channels.has(mode)) {
        const proto = new A950Protocol(info.featPath, info.inPath, this.queue);
        this.channels.set(mode, { proto, featPath: info.featPath });
      }
    }
    if (this.channels.size === 0) {
      this.state = 'disconnected';
    }
  }

  private getActiveProtocol(): { mode: ConnectionMode; proto: A950Protocol } | null {
    const wired = this.channels.get('wired');
    if (wired) return { mode: 'wired', proto: wired.proto };
    const dongle = this.channels.get('dongle24g');
    if (dongle) return { mode: 'dongle24g', proto: dongle.proto };
    return null;
  }

  getState(): DeviceOnlineState {
    return this.state;
  }

  async refreshBattery(): Promise<void> {
    const active = this.getActiveProtocol();
    if (!active) {
      this.state = 'disconnected';
      return;
    }
    const online = active.mode === 'wired' ? true : await active.proto.checkActive();
    const bat = await active.proto.getBattery();
    this.state = online ? 'online' : 'sleeping';
    if (bat) {
      this.cachedBattery = { ...bat, cached: !online };
      this.cachedConfig.battery = this.cachedBattery;
    }
    this.cachedConfig.state = this.state;
  }

  getCachedSummary(): LogicalDeviceSummary {
    const availableModes = Array.from(this.channels.keys());
    const active = this.getActiveProtocol();
    const activeDpi =
      this.cachedConfig.dpiStages.find((s) => s.index === this.cachedConfig.activeStage)?.value ?? 1600;

    return {
      id: this.id,
      name: '达尔优 A950',
      brand: 'DAREU 达尔优',
      model: 'A950 (PAW3311)',
      protocolId: 'compx-17b',
      protocolName: 'Compx 17B',
      kind: 'mouse',
      state: this.channels.size === 0 ? 'disconnected' : this.state,
      activeMode: active?.mode ?? 'dongle24g',
      availableModes,
      battery: this.channels.size > 0 ? this.cachedBattery : null,
      firmwareVersion: this.cachedConfig.firmwareVersion,
      capabilities: A950_CAPABILITIES,
      highlights: [
        `${activeDpi} DPI (档位 ${this.cachedConfig.activeStage}/${this.cachedConfig.stageCount})`,
        `${this.cachedConfig.pollingRate} Hz 回报率`,
      ],
    };
  }

  async getSummary(): Promise<LogicalDeviceSummary> {
    const active = this.getActiveProtocol();
    if (active) {
      await this.refreshBattery();
      if (this.state === 'online' && !this.hasSyncedOnce) {
        await this.readFullConfig().catch(() => undefined);
      }
    } else {
      this.state = 'disconnected';
    }

    return this.getCachedSummary();
  }

  async readFullConfig(): Promise<MouseConfig> {
    const active = this.getActiveProtocol();
    if (!active) {
      this.state = 'disconnected';
      return { ...this.cachedConfig, state: 'disconnected' };
    }

    const online = active.mode === 'wired' ? true : await active.proto.checkActive();
    const bat = await active.proto.getBattery();
    if (bat) this.cachedBattery = { ...bat, cached: !online };

    if (!online) {
      this.state = 'sleeping';
      this.cachedConfig.state = 'sleeping';
      this.cachedConfig.battery = this.cachedBattery;
      return structuredClone(this.cachedConfig);
    }

    this.state = 'online';
    const fw = await active.proto.getFirmwareVersion();
    const profile = await active.proto.getActiveProfile();
    const cfgBuf = await active.proto.getBuffer(0, 43);
    const btnBuf = await active.proto.getBuffer(96, 119);
    const sensorBuf = await active.proto.getBuffer(169, 184);
    const lodBuf = await active.proto.getBuffer(10, 11);

    if (cfgBuf) {
      this.cachedConfig.pollingRate = rateIdToHz(cfgBuf[0]);
      const stageCount = Math.max(1, Math.min(5, cfgBuf[2] || 5));
      const activeStage = Math.max(1, Math.min(stageCount, (cfgBuf[4] ?? 0) + 1));
      this.cachedConfig.stageCount = stageCount;
      this.cachedConfig.activeStage = activeStage;

      const stages: DpiStage[] = [];
      for (let i = 0; i < 5; i++) {
        const d = 12 + 4 * i;
        const dpiId = ((cfgBuf[d + 2] ?? 0) << 8) | (cfgBuf[d] ?? 0);
        stages.push({
          index: i + 1,
          value: dpiId > 0 ? dpiIdToValue(dpiId) : DEFAULT_CONFIG.dpiStages[i].value,
          color: DEFAULT_STAGE_COLORS[i],
        });
      }
      this.cachedConfig.dpiStages = stages;
    }

    if (btnBuf) {
      this.cachedConfig.buttons = DEFAULT_BUTTONS.map((def, i) => {
        const r = i * 4;
        const t = btnBuf[r];
        const p1 = btnBuf[r + 1];
        const p2 = btnBuf[r + 2];
        if (t === 0) return { ...def, actionType: 'disabled', param: 0 };
        if (t === 1) return { ...def, actionType: 'mouse_button', param: Math.round(Math.log2(p1 || 1)) + 1 };
        if (t === 2 && p1 === 1) return { ...def, actionType: 'dpi_cycle', param: 0 };
        if (t === 2 && p1 === 2) return { ...def, actionType: 'dpi_up', param: 0 };
        if (t === 2 && p1 === 3) return { ...def, actionType: 'dpi_down', param: 0 };
        if (t === 4 && p2 === 2) return { ...def, actionType: 'double_click', param: 1 };
        return def;
      });
    }

    if (lodBuf) {
      this.cachedConfig.sensor.lodMm = lodBuf[0] === 2 ? 2 : 1;
    }

    if (sensorBuf) {
      this.cachedConfig.sensor.debounceMs = sensorBuf[0] ?? 4;
      this.cachedConfig.sensor.motionSync = sensorBuf[2] === 1;
      this.cachedConfig.sensor.angleSnapping = sensorBuf[6] === 1;
      this.cachedConfig.sensor.rippleControl = sensorBuf[8] === 1;
      const sleepEnabled = sensorBuf[12] === 1;
      const sleepTenSec = sensorBuf[14] ?? 30;
      this.cachedConfig.sleepSeconds = sleepEnabled ? sleepTenSec * 10 : 0;
    }

    this.cachedConfig.firmwareVersion = fw;
    this.cachedConfig.activeProfile = profile;
    this.cachedConfig.battery = this.cachedBattery;
    this.cachedConfig.state = 'online';
    this.hasSyncedOnce = true;

    return structuredClone(this.cachedConfig);
  }

  async applyPatch(patch: MouseConfigPatch): Promise<MouseConfig> {
    const active = this.getActiveProtocol();
    if (!active) throw new Error('达尔优 A950 未连接');
    const online = active.mode === 'wired' ? true : await active.proto.checkActive();
    if (!online) {
      this.state = 'sleeping';
      throw new Error('鼠标当前处于无线休眠状态，请轻移或点击鼠标唤醒后再保存设置');
    }

    const p = active.proto;
    const makePair = (val: number): [number, number] => {
      const b = new Uint8Array([val & 0xff, 0]);
      b[1] = compxChecksum(b);
      return [b[0], b[1]];
    };

    switch (patch.type) {
      case 'pollingRate': {
        await p.setBuffer(0, makePair(hzToRateId(patch.value)));
        this.cachedConfig.pollingRate = patch.value;
        break;
      }
      case 'activeStage': {
        await p.setBuffer(4, makePair(Math.max(0, patch.value - 1)));
        this.cachedConfig.activeStage = patch.value;
        break;
      }
      case 'dpiStage': {
        const dpiId = dpiValueToId(patch.value);
        const addr = 12 + 4 * (patch.stageIndex - 1);
        const quad = new Uint8Array([dpiId & 0xff, dpiId & 0xff, (dpiId >> 8) & 0xff, 0]);
        quad[3] = compxChecksum(quad);
        await p.setBuffer(addr, quad);
        const target = this.cachedConfig.dpiStages.find((s) => s.index === patch.stageIndex);
        if (target) target.value = patch.value;
        break;
      }
      case 'button': {
        await p.setButtonAssign(patch.binding);
        const idx = this.cachedConfig.buttons.findIndex((b) => b.keyId === patch.binding.keyId);
        if (idx >= 0) this.cachedConfig.buttons[idx] = patch.binding;
        break;
      }
      case 'sensor': {
        if (patch.key === 'lodMm') {
          await p.setBuffer(10, makePair(Number(patch.value)));
          this.cachedConfig.sensor.lodMm = patch.value === 2 ? 2 : 1;
        } else if (patch.key === 'debounceMs') {
          await p.setBuffer(169, makePair(Number(patch.value)));
          this.cachedConfig.sensor.debounceMs = Number(patch.value);
        } else if (patch.key === 'motionSync') {
          await p.setBuffer(171, makePair(patch.value ? 1 : 0));
          this.cachedConfig.sensor.motionSync = Boolean(patch.value);
        } else if (patch.key === 'angleSnapping') {
          await p.setBuffer(175, makePair(patch.value ? 1 : 0));
          this.cachedConfig.sensor.angleSnapping = Boolean(patch.value);
        } else if (patch.key === 'rippleControl') {
          await p.setBuffer(177, makePair(patch.value ? 1 : 0));
          this.cachedConfig.sensor.rippleControl = Boolean(patch.value);
        }
        break;
      }
      case 'sleepSeconds': {
        if (patch.value <= 0) {
          await p.setBuffer(181, makePair(0));
        } else {
          await p.setBuffer(181, makePair(1));
          await p.setBuffer(183, makePair(Math.round(patch.value / 10)));
        }
        this.cachedConfig.sleepSeconds = patch.value;
        break;
      }
    }

    return structuredClone(this.cachedConfig);
  }

  dispose(): void {
    for (const ch of this.channels.values()) ch.proto.close();
    this.channels.clear();
  }
}
