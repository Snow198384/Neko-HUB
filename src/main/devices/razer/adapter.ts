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
import { RAZER_MOUSE_CATALOG, RAZER_VID, RazerProtocol, type RazerModelMeta } from './protocol';

const RAZER_CAPABILITIES: DeviceCapabilities = {
  hasBattery: true,
  hasRgb: false,
  hasFnLayer: false,
  hasDpiStages: true,
  hasSensorTuning: false,
  supportsWiredAnd24gMerge: true,
  hasButtonRemap: false,
  hasPollingRate: true,
  hasSleepTimer: true,
};

export class RazerMouseAdapter implements IDeviceAdapter<MouseConfig, MouseConfigPatch> {
  readonly id: string;
  readonly mergeKey: string;
  private readonly meta: RazerModelMeta;

  private channels = new Map<ConnectionMode, { proto: RazerProtocol; path: string; usesPollRate2: boolean }>();
  private state: DeviceOnlineState = 'disconnected';
  private cachedBattery: BatteryInfo = { level: 100, charging: false, cached: true };
  private cachedConfig: MouseConfig;
  private hasSyncedOnce = false;

  constructor(
    private readonly queue: HidQueue,
    meta: RazerModelMeta
  ) {
    this.meta = meta;
    this.id = meta.mergeKey;
    this.mergeKey = meta.mergeKey;
    this.cachedConfig = {
      deviceId: this.id,
      protocolName: 'Razer 90B Feature',
      firmwareVersion: 'v1.00',
      battery: this.cachedBattery,
      state: 'sleeping',
      activeProfile: 1,
      pollingRate: 1000,
      supportedPollingRates: meta.supportedPollingRates,
      dpiRange: { min: 100, max: meta.maxDpi, step: 50 },
      capabilities: RAZER_CAPABILITIES,
      stageCount: 1,
      activeStage: 1,
      dpiStages: [{ index: 1, value: 1600, color: '#22c55e' }],
      buttons: [],
      sensor: {
        lodMm: 1,
        debounceMs: 0,
        motionSync: false,
        angleSnapping: false,
        rippleControl: false,
      },
      sleepSeconds: 300,
    };
  }

  matchDevice(vid: number, pid: number): ConnectionMode | null {
    if (vid !== RAZER_VID) return null;
    const m = RAZER_MOUSE_CATALOG[pid];
    if (!m || m.mergeKey !== this.mergeKey) return null;
    return m.mode;
  }

  syncConnectedChannels(allDevices: HID.Device[]): void {
    const found = new Map<ConnectionMode, { path: string; meta: RazerModelMeta }>();
    for (const d of allDevices) {
      if (d.vendorId !== RAZER_VID || !d.path) continue;
      const m = RAZER_MOUSE_CATALOG[d.productId];
      if (!m || m.mergeKey !== this.mergeKey) continue;
      // Prefer non-mouse-boot interface (interface 2 or 0, avoid duplicate picks)
      if (!found.has(m.mode) || d.usagePage === 0xff00 || d.interface === 2) {
        found.set(m.mode, { path: d.path, meta: m });
      }
    }

    for (const [mode, ch] of this.channels) {
      if (!found.has(mode) || found.get(mode)!.path !== ch.path) {
        ch.proto.close();
        this.channels.delete(mode);
      }
    }
    for (const [mode, info] of found) {
      if (!this.channels.has(mode)) {
        const proto = new RazerProtocol(this.id, info.path, info.meta.txId, this.queue);
        this.channels.set(mode, { proto, path: info.path, usesPollRate2: info.meta.usesPollRate2 });
      }
    }
    if (this.channels.size === 0) {
      this.state = 'disconnected';
    }
  }

  hasChannels(): boolean {
    return this.channels.size > 0;
  }

  private getActiveProtocol(): { mode: ConnectionMode; proto: RazerProtocol; usesPollRate2: boolean } | null {
    const wired = this.channels.get('wired');
    if (wired) return { mode: 'wired', ...wired };
    const dongle = this.channels.get('dongle24g');
    if (dongle) return { mode: 'dongle24g', ...dongle };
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
    const bat = await active.proto.getBattery().catch(() => null);
    if (bat) {
      this.state = 'online';
      this.cachedBattery = { ...bat, cached: false };
      this.cachedConfig.battery = this.cachedBattery;
      this.cachedConfig.state = 'online';
    } else {
      this.state = 'sleeping';
      this.cachedConfig.state = 'sleeping';
    }
  }

  getCachedSummary(): LogicalDeviceSummary {
    const availableModes = Array.from(this.channels.keys());
    const active = this.getActiveProtocol();
    const activeDpi = this.cachedConfig.dpiStages[0]?.value ?? 1600;
    return {
      id: this.id,
      name: this.meta.name,
      brand: 'Razer 雷蛇',
      model: 'Focus Pro 光学鼠标',
      protocolId: 'razer-90b',
      protocolName: 'Razer 90B Feature',
      kind: 'mouse',
      state: this.channels.size === 0 ? 'disconnected' : this.state,
      activeMode: active?.mode ?? 'dongle24g',
      availableModes,
      battery: this.channels.size > 0 ? this.cachedBattery : null,
      firmwareVersion: this.cachedConfig.firmwareVersion,
      capabilities: RAZER_CAPABILITIES,
      highlights: [`${activeDpi} DPI`, `${this.cachedConfig.pollingRate} Hz 回报率`],
    };
  }

  async getSummary(): Promise<LogicalDeviceSummary> {
    await this.refreshBattery();
    if (this.state === 'online' && !this.hasSyncedOnce) {
      await this.readFullConfig().catch(() => undefined);
    }
    return this.getCachedSummary();
  }

  async readFullConfig(): Promise<MouseConfig> {
    const active = this.getActiveProtocol();
    if (!active) {
      this.state = 'disconnected';
      return { ...this.cachedConfig, state: 'disconnected' };
    }

    const bat = await active.proto.getBattery().catch(() => null);
    if (!bat) {
      this.state = 'sleeping';
      this.cachedConfig.state = 'sleeping';
      return structuredClone(this.cachedConfig);
    }

    this.state = 'online';
    this.cachedBattery = { ...bat, cached: false };
    this.cachedConfig.battery = this.cachedBattery;

    const [fw, dpi, rate, idle] = await Promise.all([
      active.proto.getFirmwareVersion().catch(() => 'v1.00'),
      active.proto.getDpi().catch(() => null),
      active.proto.getPollingRate(active.usesPollRate2).catch(() => null),
      active.proto.getIdleTime().catch(() => null),
    ]);

    this.cachedConfig.firmwareVersion = fw;
    if (dpi) this.cachedConfig.dpiStages = [{ index: 1, value: dpi, color: '#22c55e' }];
    if (rate) this.cachedConfig.pollingRate = rate;
    if (idle) this.cachedConfig.sleepSeconds = idle;
    this.cachedConfig.state = 'online';
    this.hasSyncedOnce = true;
    return structuredClone(this.cachedConfig);
  }

  async applyPatch(patch: MouseConfigPatch): Promise<MouseConfig> {
    const active = this.getActiveProtocol();
    if (!active) throw new Error(`${this.meta.name} 未连接`);

    if (patch.type === 'dpiStage') {
      const ok = await active.proto.setDpi(patch.value);
      if (ok) this.cachedConfig.dpiStages = [{ index: 1, value: patch.value, color: '#22c55e' }];
    } else if (patch.type === 'pollingRate') {
      const ok = await active.proto.setPollingRate(patch.value, active.usesPollRate2);
      if (ok) this.cachedConfig.pollingRate = patch.value;
    } else if (patch.type === 'sleepSeconds') {
      const ok = await active.proto.setIdleTime(patch.value);
      if (ok) this.cachedConfig.sleepSeconds = patch.value;
    }
    return structuredClone(this.cachedConfig);
  }

  dispose(): void {
    for (const ch of this.channels.values()) ch.proto.close();
    this.channels.clear();
  }
}
