import HID from 'node-hid';
import type { IDeviceAdapter } from '../../../shared/extensions';
import type {
  BatteryInfo,
  ConnectionMode,
  DeviceCapabilities,
  DeviceKind,
  DeviceOnlineState,
  KeyboardConfig,
  KeyboardConfigPatch,
  LogicalDeviceSummary,
  MouseConfig,
  MouseConfigPatch,
} from '../../../shared/types';
import type { HidQueue } from '../../hid/HidQueue';
import { RONGYUAN_VIDS, RongYuanProtocol } from './protocol';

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
  hasKeyRemap: false,
  hasPerformanceTuning: false,
};

export class RongYuanAdapter
  implements IDeviceAdapter<MouseConfig | KeyboardConfig, MouseConfigPatch | KeyboardConfigPatch>
{
  readonly id: string;
  readonly mergeKey: string;
  readonly kind: DeviceKind;
  private readonly displayName: string;
  private readonly brandName: string;

  private proto: RongYuanProtocol | null = null;
  private hidPath: string | null = null;
  private state: DeviceOnlineState = 'disconnected';
  private cachedBattery: BatteryInfo = { level: 100, charging: false, cached: true };

  constructor(
    private readonly queue: HidQueue,
    private readonly vid: number,
    private readonly pid: number,
    productName?: string
  ) {
    const isRainyS1 = vid === 0x3151 && pid === 0x5043;
    this.kind = isRainyS1 ? 'mouse' : 'keyboard';
    this.id = `rongyuan-${vid.toString(16)}-${pid.toString(16)}`;
    this.mergeKey = this.id;
    this.brandName = isRainyS1 ? 'WOBKEY' : 'Akko / MonsGeek';
    this.displayName = isRainyS1
      ? 'WOB Rainy S1'
      : productName?.trim() || `${this.brandName} (${pid.toString(16).toUpperCase()})`;
  }

  matchDevice(vid: number, pid: number, usage?: number): ConnectionMode | null {
    if (!RONGYUAN_VIDS.has(vid) || pid !== this.pid) return null;
    if (usage !== 0x0002) return null;
    return 'dongle24g';
  }

  syncConnectedChannels(allDevices: HID.Device[]): void {
    const dev = allDevices.find(
      (d) =>
        d.vendorId === this.vid &&
        d.productId === this.pid &&
        d.usage === 0x0002 &&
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
      this.proto = new RongYuanProtocol(this.id, dev.path, this.queue);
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
    const bat = await this.proto.getBattery().catch(() => null);
    if (bat) {
      this.state = 'online';
      this.cachedBattery = { ...bat, cached: false };
    } else {
      this.state = 'sleeping';
    }
  }

  getCachedSummary(): LogicalDeviceSummary {
    return {
      id: this.id,
      name: this.displayName,
      brand: this.brandName,
      model: this.kind === 'mouse' ? 'RongYuan 2.4G 鼠标' : 'RongYuan 2.4G 无线键盘',
      protocolId: 'rongyuan-f7',
      protocolName: 'RongYuan 0xF7',
      kind: this.kind,
      state: this.proto ? this.state : 'disconnected',
      activeMode: 'dongle24g',
      availableModes: this.proto ? ['dongle24g'] : [],
      battery: this.proto ? this.cachedBattery : null,
      firmwareVersion: 'HID',
      capabilities: TELEMETRY_CAPS,
      highlights: [
        this.cachedBattery.charging ? '充电中' : '电量实时监控',
        'RongYuan 0xF7',
      ],
    };
  }

  async getSummary(): Promise<LogicalDeviceSummary> {
    await this.refreshBattery();
    return this.getCachedSummary();
  }

  async readFullConfig(): Promise<MouseConfig | KeyboardConfig> {
    await this.refreshBattery();
    if (this.kind === 'mouse') {
      return {
        deviceId: this.id,
        protocolName: 'RongYuan 0xF7',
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

    return {
      deviceId: this.id,
      protocolName: 'RongYuan 0xF7',
      firmwareVersion: 'HID',
      battery: this.cachedBattery,
      capabilities: TELEMETRY_CAPS,
      lightModes: [],
      luminanceMax: 4,
      speedMax: 4,
      lighting: {
        enabled: false,
        mode: 1,
        luminance: 0,
        speed: 0,
        direction: true,
        chroma: false,
        color: '#38bdf8',
      },
      performance: {
        pollingRate: 1000,
        osMode: 'win',
        lockWin: false,
        wasdSwap: false,
        sixKeyRollover: false,
        lowLatency: false,
        sleepIndex: 0,
      },
      layout: [],
      defaultKeys: [],
      fnKeys: [],
    };
  }

  async applyPatch(): Promise<MouseConfig | KeyboardConfig> {
    return this.readFullConfig();
  }

  dispose(): void {
    this.proto?.close();
    this.proto = null;
  }
}
