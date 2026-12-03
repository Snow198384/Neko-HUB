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
import { AtkProtocol } from './protocol';

export type Atk64Variant = '54l15' | 'mouseinfo';

const TELEMETRY_CAPS: DeviceCapabilities = {
  hasBattery: true,
  hasRgb: false,
  hasFnLayer: false,
  hasDpiStages: false,
  hasSensorTuning: false,
  supportsWiredAnd24gMerge: false,
  hasButtonRemap: false,
  hasPollingRate: false,
  hasSleepTimer: false,
};

export class AtkMouseAdapter implements IDeviceAdapter<MouseConfig, MouseConfigPatch> {
  readonly id: string;
  readonly mergeKey: string;

  private proto: AtkProtocol | null = null;
  private hidPath: string | null = null;
  private state: DeviceOnlineState = 'disconnected';
  private cachedBattery: BatteryInfo = { level: 100, charging: false, cached: true };

  constructor(
    private readonly queue: HidQueue,
    private readonly vid: number,
    private readonly pid: number,
    private readonly usagePage: number,
    private readonly variant: Atk64Variant,
    private readonly displayName: string
  ) {
    this.id = `atk64-${vid.toString(16)}-${pid.toString(16)}`;
    this.mergeKey = this.id;
  }

  matchDevice(vid: number, pid: number, usagePage?: number): ConnectionMode | null {
    if (vid !== this.vid || pid !== this.pid || usagePage !== this.usagePage) return null;
    return 'dongle24g';
  }

  syncConnectedChannels(allDevices: HID.Device[]): void {
    const dev = allDevices.find(
      (d) =>
        d.vendorId === this.vid &&
        d.productId === this.pid &&
        d.usagePage === this.usagePage &&
        d.path
    );
    if (!dev?.path) {
      this.proto?.close();
      this.proto = null;
      this.hidPath = null;
      this.state = 'disconnected';
      return;
    }
    if (this.hidPath !== dev.path) {
      this.proto?.close();
      this.hidPath = dev.path;
      this.proto = new AtkProtocol(this.id, dev.path, this.queue);
    }
  }

  hasChannels(): boolean {
    return this.proto !== null;
  }

  getState(): DeviceOnlineState {
    return this.state;
  }

  async refreshBattery(): Promise<void> {
    if (!this.proto) {
      this.state = 'disconnected';
      return;
    }
    const bat =
      this.variant === '54l15'
        ? await this.proto.query54L15().catch(() => null)
        : await this.proto.queryMouseInfo().catch(() => null);
    if (bat) {
      this.state = 'online';
      this.cachedBattery = { ...bat, cached: false };
    } else {
      this.state = 'sleeping';
    }
  }

  getCachedSummary(): LogicalDeviceSummary {
    const protoName = this.variant === '54l15' ? 'ATK nRF54L15 64B' : 'ATK MouseInfo 64B';
    return {
      id: this.id,
      name: this.displayName,
      brand: 'ATK / VXE / VGN',
      model: 'ATK 4K/8K 无线系列',
      protocolId: 'atk-64b',
      protocolName: protoName,
      kind: 'mouse',
      state: this.proto ? this.state : 'disconnected',
      activeMode: 'dongle24g',
      availableModes: this.proto ? ['dongle24g'] : [],
      battery: this.proto ? this.cachedBattery : null,
      firmwareVersion: 'HID',
      capabilities: TELEMETRY_CAPS,
      highlights: [
        this.cachedBattery.charging ? '充电中' : '电量实时监控',
        protoName,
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
      protocolName: this.variant === '54l15' ? 'ATK nRF54L15 64B' : 'ATK MouseInfo 64B',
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
    this.proto?.close();
    this.proto = null;
  }
}
