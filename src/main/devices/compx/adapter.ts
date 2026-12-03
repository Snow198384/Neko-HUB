import HID from 'node-hid';
import type { IDeviceAdapter } from '../../../shared/extensions';
import type {
  BatteryInfo,
  ConnectionMode,
  DeviceCapabilities,
  DeviceOnlineState,
  DpiStage,
  LogicalDeviceSummary,
  MouseButtonBinding,
  MouseConfig,
  MouseConfigPatch,
} from '../../../shared/types';
import type { HidQueue } from '../../hid/HidQueue';
import {
  CompxProtocol,
  compxChecksum,
  compxHzToRateId,
  compxRateIdToHz,
  decodePaw3395Dpi,
  encodePaw3395Dpi,
} from './protocol';

export interface CompxModelProfile {
  mergeKey: string;
  name: string;
  brand: string;
  model: string;
  mode: ConnectionMode;
  supportedPollingRates: number[];
  maxDpi: number;
}

export const COMPX_VENDORS = new Set([0x260d, 0x3554, 0x373b, 0x35bb, 0x3537]);

export const COMPX_KNOWN_MODELS: Record<string, CompxModelProfile> = {
  // VXE / ATK / VGN (0x373B, 0x3554 & 0x3537)
  '3537:2106': { mergeKey: 'vxe-r1-3537', name: 'VXE 蜻蜓 R1 Wireless', brand: 'VXE', model: 'VXE R1 (Compx 17B)', mode: 'dongle24g', supportedPollingRates: [125, 250, 500, 1000, 2000, 4000], maxDpi: 26000 },
  '373b:1011': { mergeKey: 'atk-f1', name: 'ATK F1 Wireless', brand: 'ATK', model: 'ATK F1 (PAW3950)', mode: 'dongle24g', supportedPollingRates: [125, 250, 500, 1000, 2000, 4000, 8000], maxDpi: 26000 },
  '373b:1012': { mergeKey: 'atk-f1', name: 'ATK F1 Wireless', brand: 'ATK', model: 'ATK F1 (PAW3950)', mode: 'wired', supportedPollingRates: [125, 250, 500, 1000, 2000, 4000, 8000], maxDpi: 26000 },
  '373b:1015': { mergeKey: 'atk-x1', name: 'ATK X1 Wireless', brand: 'ATK', model: 'ATK X1 (PAW3950)', mode: 'dongle24g', supportedPollingRates: [125, 250, 500, 1000, 2000, 4000, 8000], maxDpi: 26000 },
  '373b:1016': { mergeKey: 'atk-x1', name: 'ATK X1 Wireless', brand: 'ATK', model: 'ATK X1 (PAW3950)', mode: 'wired', supportedPollingRates: [125, 250, 500, 1000, 2000, 4000, 8000], maxDpi: 26000 },
  '3554:f58e': { mergeKey: 'vxe-r1', name: 'VXE 蜻蜓 R1', brand: 'VXE', model: 'VXE Dragonfly R1 (PAW3395)', mode: 'dongle24g', supportedPollingRates: [125, 250, 500, 1000, 2000, 4000], maxDpi: 26000 },
  '3554:f58f': { mergeKey: 'vxe-r1', name: 'VXE 蜻蜓 R1', brand: 'VXE', model: 'VXE Dragonfly R1 (PAW3395)', mode: 'wired', supportedPollingRates: [125, 250, 500, 1000, 2000, 4000], maxDpi: 26000 },
  // Scyrox (0x3554)
  '3554:f5f4': { mergeKey: 'scyrox-v8', name: 'Scyrox V8', brand: 'Scyrox', model: 'Scyrox Wireless 8K', mode: 'dongle24g', supportedPollingRates: [125, 250, 500, 1000, 2000, 4000, 8000], maxDpi: 26000 },
  '3554:f5f6': { mergeKey: 'scyrox-v8', name: 'Scyrox V8', brand: 'Scyrox', model: 'Scyrox Wireless 8K', mode: 'wired', supportedPollingRates: [125, 250, 500, 1000, 2000, 4000, 8000], maxDpi: 26000 },
  '3554:f5f7': { mergeKey: 'scyrox-v6', name: 'Scyrox V6', brand: 'Scyrox', model: 'Scyrox Wireless 8K', mode: 'dongle24g', supportedPollingRates: [125, 250, 500, 1000, 2000, 4000, 8000], maxDpi: 26000 },
  '3554:f517': { mergeKey: 'scyrox-v6', name: 'Scyrox V6', brand: 'Scyrox', model: 'Scyrox Wireless 8K', mode: 'dongle24g', supportedPollingRates: [125, 250, 500, 1000, 2000, 4000, 8000], maxDpi: 26000 },
  '3554:f515': { mergeKey: 'scyrox-v6', name: 'Scyrox V6', brand: 'Scyrox', model: 'Scyrox Wireless 8K', mode: 'wired', supportedPollingRates: [125, 250, 500, 1000, 2000, 4000, 8000], maxDpi: 26000 },
  // HECATE (0x35BB)
  '35bb:d3fb': { mergeKey: 'hecate-g3m-pro', name: 'HECATE G3M PRO', brand: '漫步者电竞 HECATE', model: 'G3M PRO 升级版', mode: 'dongle24g', supportedPollingRates: [125, 250, 500, 1000], maxDpi: 26000 },
  '35bb:d3fc': { mergeKey: 'hecate-g3m-pro', name: 'HECATE G3M PRO', brand: '漫步者电竞 HECATE', model: 'G3M PRO 升级版', mode: 'wired', supportedPollingRates: [125, 250, 500, 1000], maxDpi: 26000 },
  '35bb:d013': { mergeKey: 'hecate-g5m-pro', name: 'HECATE G5M PRO', brand: '漫步者电竞 HECATE', model: 'G5M PRO / ULTRA', mode: 'dongle24g', supportedPollingRates: [125, 250, 500, 1000, 2000, 4000], maxDpi: 26000 },
  '35bb:d012': { mergeKey: 'hecate-g5m-pro', name: 'HECATE G5M PRO', brand: '漫步者电竞 HECATE', model: 'G5M PRO / ULTRA', mode: 'wired', supportedPollingRates: [125, 250, 500, 1000, 2000, 4000], maxDpi: 26000 },
};

const DEFAULT_STAGE_COLORS = ['#ef4444', '#3b82f6', '#22c55e', '#a855f7', '#f59e0b'];

const DEFAULT_BUTTONS: MouseButtonBinding[] = [
  { keyId: 1, label: '左键', actionType: 'mouse_button', param: 1 },
  { keyId: 2, label: '右键', actionType: 'mouse_button', param: 2 },
  { keyId: 3, label: '中键', actionType: 'mouse_button', param: 3 },
  { keyId: 4, label: '后退', actionType: 'mouse_button', param: 4 },
  { keyId: 5, label: '前进', actionType: 'mouse_button', param: 5 },
  { keyId: 6, label: 'DPI 循环', actionType: 'dpi_cycle', param: 0 },
];

const COMPX_CAPABILITIES: DeviceCapabilities = {
  hasBattery: true,
  hasRgb: false,
  hasFnLayer: false,
  hasDpiStages: true,
  hasSensorTuning: true,
  supportsWiredAnd24gMerge: true,
  hasButtonRemap: false,
  hasPollingRate: true,
  hasSleepTimer: true,
};

export function lookupCompxModel(vid: number, pid: number, productName?: string): CompxModelProfile {
  const key = `${vid.toString(16)}:${pid.toString(16)}`;
  const known = COMPX_KNOWN_MODELS[key];
  if (known) return known;

  const is24g = Boolean(productName && /2\.4g|dongle|receiver|wireless|4k|8k/i.test(productName));
  const brand =
    vid === 0x260d
      ? 'DAREU 达尔优'
      : vid === 0x373b
        ? 'ATK / VXE'
        : vid === 0x35bb
          ? 'HECATE 漫步者'
          : 'Compx 无线鼠标';
  return {
    mergeKey: `compx-${vid.toString(16)}-${pid.toString(16)}`,
    name: productName?.trim() || `${brand} (${pid.toString(16).toUpperCase()})`,
    brand,
    model: 'Compx 17B (PAW3395/3950)',
    mode: is24g ? 'dongle24g' : 'dongle24g',
    supportedPollingRates: [125, 250, 500, 1000, 2000, 4000],
    maxDpi: 26000,
  };
}

export class CompxMouseAdapter implements IDeviceAdapter<MouseConfig, MouseConfigPatch> {
  readonly id: string;
  readonly mergeKey: string;
  private readonly profile: CompxModelProfile;

  private channels = new Map<ConnectionMode, { proto: CompxProtocol; featPath: string }>();
  private state: DeviceOnlineState = 'disconnected';
  private cachedBattery: BatteryInfo = { level: 100, charging: false, cached: true };
  private cachedConfig: MouseConfig;
  private hasSyncedOnce = false;

  constructor(
    private readonly queue: HidQueue,
    profile: CompxModelProfile
  ) {
    this.profile = profile;
    this.id = profile.mergeKey;
    this.mergeKey = profile.mergeKey;
    this.cachedConfig = {
      deviceId: this.id,
      protocolName: 'Compx 17B',
      firmwareVersion: '01.00',
      battery: this.cachedBattery,
      state: 'sleeping',
      activeProfile: 1,
      pollingRate: 1000,
      supportedPollingRates: profile.supportedPollingRates,
      dpiRange: { min: 100, max: profile.maxDpi, step: 50 },
      capabilities: COMPX_CAPABILITIES,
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
  }

  matchDevice(vid: number, pid: number, usagePage?: number, usage?: number): ConnectionMode | null {
    if (!COMPX_VENDORS.has(vid) || usagePage !== 0xff02 || usage !== 0x0002) return null;
    const matched = lookupCompxModel(vid, pid);
    if (matched.mergeKey !== this.mergeKey) return null;
    return matched.mode;
  }

  syncConnectedChannels(allDevices: HID.Device[]): void {
    const found = new Map<ConnectionMode, { featPath: string; inPath: string | null }>();
    for (const d of allDevices) {
      if (!COMPX_VENDORS.has(d.vendorId) || !d.path) continue;
      if (d.usagePage !== 0xff02 || d.usage !== 0x0002) continue;
      const matched = lookupCompxModel(d.vendorId, d.productId, d.product);
      if (matched.mergeKey !== this.mergeKey) continue;
      const inDev = allDevices.find(
        (x) => x.vendorId === d.vendorId && x.productId === d.productId && x.usagePage === 0xff01
      );
      found.set(matched.mode, { featPath: d.path, inPath: inDev?.path ?? null });
    }

    for (const [mode, ch] of this.channels) {
      if (!found.has(mode) || found.get(mode)!.featPath !== ch.featPath) {
        ch.proto.close();
        this.channels.delete(mode);
      }
    }
    for (const [mode, info] of found) {
      if (!this.channels.has(mode)) {
        const proto = new CompxProtocol(this.id, info.featPath, info.inPath, this.queue);
        this.channels.set(mode, { proto, featPath: info.featPath });
      }
    }
    if (this.channels.size === 0) {
      this.state = 'disconnected';
    }
  }

  hasChannels(): boolean {
    return this.channels.size > 0;
  }

  private getActiveProtocol(): { mode: ConnectionMode; proto: CompxProtocol } | null {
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
      this.cachedBattery = { level: bat.level, charging: bat.charging, cached: !online };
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
      name: this.profile.name,
      brand: this.profile.brand,
      model: this.profile.model,
      protocolId: 'compx-17b',
      protocolName: 'Compx 17B',
      kind: 'mouse',
      state: this.channels.size === 0 ? 'disconnected' : this.state,
      activeMode: active?.mode ?? 'dongle24g',
      availableModes,
      battery: this.channels.size > 0 ? this.cachedBattery : null,
      firmwareVersion: this.cachedConfig.firmwareVersion,
      capabilities: COMPX_CAPABILITIES,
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
    if (bat) this.cachedBattery = { level: bat.level, charging: bat.charging, cached: !online };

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
    const sensorBuf = await active.proto.getBuffer(169, 184);
    const lodBuf = await active.proto.getBuffer(10, 11);

    if (cfgBuf) {
      this.cachedConfig.pollingRate = compxRateIdToHz(cfgBuf[0]);
      const stageCount = Math.max(1, Math.min(5, cfgBuf[2] || 5));
      const activeStage = Math.max(1, Math.min(stageCount, (cfgBuf[4] ?? 0) + 1));
      this.cachedConfig.stageCount = stageCount;
      this.cachedConfig.activeStage = activeStage;

      const stages: DpiStage[] = [];
      for (let i = 0; i < 5; i++) {
        const d = 12 + 4 * i;
        stages.push({
          index: i + 1,
          value: decodePaw3395Dpi(cfgBuf[d] ?? 0, cfgBuf[d + 2] ?? 0),
          color: DEFAULT_STAGE_COLORS[i],
        });
      }
      this.cachedConfig.dpiStages = stages;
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
    if (!active) throw new Error(`${this.profile.name} 未连接`);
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
        await p.setBuffer(0, makePair(compxHzToRateId(patch.value)));
        this.cachedConfig.pollingRate = patch.value;
        break;
      }
      case 'activeStage': {
        await p.setBuffer(4, makePair(Math.max(0, patch.value - 1)));
        this.cachedConfig.activeStage = patch.value;
        break;
      }
      case 'dpiStage': {
        const { lo, hi } = encodePaw3395Dpi(patch.value);
        const addr = 12 + 4 * (patch.stageIndex - 1);
        const quad = new Uint8Array([lo, lo, hi, 0]);
        quad[3] = compxChecksum(quad);
        await p.setBuffer(addr, quad);
        const target = this.cachedConfig.dpiStages.find((s) => s.index === patch.stageIndex);
        if (target) target.value = patch.value;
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
      case 'button':
        break;
    }

    return structuredClone(this.cachedConfig);
  }

  dispose(): void {
    for (const ch of this.channels.values()) ch.proto.close();
    this.channels.clear();
  }
}
