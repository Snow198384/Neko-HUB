import HID from 'node-hid';
import type { IDeviceAdapter } from '../../../shared/extensions';
import type {
  BatteryInfo,
  ConnectionMode,
  DeviceCapabilities,
  DeviceOnlineState,
  LogicalDeviceSummary,
  MouseConfig,
  MouseConfigPatch,
} from '../../../shared/types';
import type { HidQueue } from '../../hid/HidQueue';
import { RAPOO_VID, RapooProtocol, lookupRapooModel, type RapooModelMeta } from './protocol';

const TELEMETRY_CAPS: DeviceCapabilities = {
  hasBattery: true,
  hasRgb: false,
  hasFnLayer: false,
  hasDpiStages: false,
  hasSensorTuning: false,
  supportsWiredAnd24gMerge: true,
  hasButtonRemap: false,
  hasPollingRate: false,
  hasSleepTimer: false,
};

export class RapooMouseAdapter implements IDeviceAdapter<MouseConfig, MouseConfigPatch> {
  readonly id: string;
  readonly mergeKey: string;
  private readonly meta: RapooModelMeta;

  private channels = new Map<ConnectionMode, { proto: RapooProtocol; path: string }>();
  private state: DeviceOnlineState = 'disconnected';
  private cachedBattery: BatteryInfo = { level: 100, charging: false, cached: true };

  constructor(
    private readonly queue: HidQueue,
    meta: RapooModelMeta
  ) {
    this.meta = meta;
    this.id = meta.mergeKey;
    this.mergeKey = meta.mergeKey;
  }

  matchDevice(vid: number, pid: number, usagePage?: number, usage?: number): ConnectionMode | null {
    if (vid !== RAPOO_VID || usagePage !== 0xff00 || usage !== 0x0002) return null;
    const m = lookupRapooModel(pid);
    if (m.mergeKey !== this.mergeKey) return null;
    return m.mode;
  }

  syncConnectedChannels(allDevices: HID.Device[]): void {
    const found = new Map<ConnectionMode, string>();
    for (const d of allDevices) {
      if (d.vendorId !== RAPOO_VID || d.usagePage !== 0xff00 || d.usage !== 0x0002 || !d.path) continue;
      const m = lookupRapooModel(d.productId, d.product);
      if (m.mergeKey !== this.mergeKey) continue;
      found.set(m.mode, d.path);
    }

    for (const [mode, ch] of this.channels) {
      if (!found.has(mode) || found.get(mode) !== ch.path) {
        ch.proto.close();
        this.channels.delete(mode);
      }
    }
    for (const [mode, path] of found) {
      if (!this.channels.has(mode)) {
        const proto = new RapooProtocol(this.id, path, this.queue);
        proto.open();
        this.channels.set(mode, { proto, path });
        this.state = 'online';
      }
    }
    if (this.channels.size === 0) {
      this.state = 'disconnected';
    }
  }

  hasChannels(): boolean {
    return this.channels.size > 0;
  }

  getState(): DeviceOnlineState {
    return this.state;
  }

  async refreshBattery(): Promise<void> {
    const ch = this.channels.get('wired') ?? this.channels.get('dongle24g');
    if (!ch) {
      this.state = 'disconnected';
      return;
    }
    const r = ch.proto.readBattery();
    if (r) {
      this.cachedBattery = { level: r.level, charging: r.charging, cached: false };
    }
    this.state = 'online';
  }

  getCachedSummary(): LogicalDeviceSummary {
    const availableModes = Array.from(this.channels.keys());
    const activeMode: ConnectionMode = availableModes.includes('wired') ? 'wired' : 'dongle24g';
    return {
      id: this.id,
      name: this.meta.name,
      brand: 'Rapoo 雷柏',
      model: 'VT / MT 系列无线鼠标',
      protocolId: 'rapoo-r7',
      protocolName: 'Rapoo Report 0x07',
      kind: 'mouse',
      state: this.channels.size === 0 ? 'disconnected' : this.state,
      activeMode,
      availableModes,
      battery: this.channels.size > 0 ? this.cachedBattery : null,
      firmwareVersion: 'HID',
      capabilities: TELEMETRY_CAPS,
      highlights: [
        this.cachedBattery.charging ? '充电中' : '电量被动监听',
        'Rapoo Report 0x07',
      ],
    };
  }

  async getSummary(): Promise<LogicalDeviceSummary> {
    await this.refreshBattery();
    return this.getCachedSummary();
  }

  async readFullConfig(): Promise<MouseConfig> {
    await this.refreshBattery();
    return {
      deviceId: this.id,
      protocolName: 'Rapoo Report 0x07',
      firmwareVersion: 'HID',
      battery: this.cachedBattery,
      state: this.state,
      activeProfile: 1,
      pollingRate: 1000,
      supportedPollingRates: [1000],
      dpiRange: { min: 400, max: 26000, step: 50 },
      capabilities: TELEMETRY_CAPS,
      stageCount: 1,
      activeStage: 1,
      dpiStages: [{ index: 1, value: 1600, color: '#38bdf8' }],
      buttons: [],
      sensor: { lodMm: 1, debounceMs: 0, motionSync: false, angleSnapping: false, rippleControl: false },
      sleepSeconds: 0,
    };
  }

  async applyPatch(): Promise<MouseConfig> {
    return this.readFullConfig();
  }

  dispose(): void {
    for (const ch of this.channels.values()) ch.proto.close();
    this.channels.clear();
  }
}
