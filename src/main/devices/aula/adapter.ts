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
import { AulaProtocol } from './protocol';

export type AulaVariant = 'sc580' | 'pixart-09' | 'kbd-aa' | 'bytech-20';

export interface AulaModelSpec {
  id: string;
  name: string;
  brand: string;
  model: string;
  kind: DeviceKind;
  variant: AulaVariant;
  protocolId: string;
  protocolName: string;
  mode: ConnectionMode;
  vid: number;
  pid: number;
  usagePage: number;
}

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

export class AulaDeviceAdapter
  implements IDeviceAdapter<MouseConfig | KeyboardConfig, MouseConfigPatch | KeyboardConfigPatch>
{
  readonly id: string;
  readonly mergeKey: string;
  private readonly spec: AulaModelSpec;

  private proto: AulaProtocol | null = null;
  private hidPath: string | null = null;
  private state: DeviceOnlineState = 'disconnected';
  private cachedBattery: BatteryInfo = { level: 100, charging: false, cached: true };

  constructor(
    private readonly queue: HidQueue,
    spec: AulaModelSpec
  ) {
    this.spec = spec;
    this.id = spec.id;
    this.mergeKey = spec.id;
  }

  matchDevice(vid: number, pid: number, usagePage?: number): ConnectionMode | null {
    if (vid !== this.spec.vid || pid !== this.spec.pid) return null;
    if (this.spec.usagePage !== 0 && usagePage !== this.spec.usagePage) return null;
    return this.spec.mode;
  }

  syncConnectedChannels(allDevices: HID.Device[]): void {
    const dev = allDevices.find(
      (d) =>
        d.vendorId === this.spec.vid &&
        d.productId === this.spec.pid &&
        (this.spec.usagePage === 0 || d.usagePage === this.spec.usagePage) &&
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
      this.proto = new AulaProtocol(
        this.id,
        dev.path,
        this.queue,
        this.spec.variant === 'pixart-09'
      );
      if (this.spec.variant === 'pixart-09') {
        this.proto.open();
        this.state = 'online';
      }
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
    if (this.spec.variant === 'pixart-09') {
      const p = this.proto.getPassiveBattery();
      if (p) {
        this.cachedBattery = { ...p, cached: false };
      }
      this.state = 'online';
      return;
    }

    let res: { level: number; charging: boolean; offline?: boolean } | null = null;
    if (this.spec.variant === 'sc580') {
      res = await this.proto.querySc580(this.spec.mode === 'wired').catch(() => null);
    } else if (this.spec.variant === 'kbd-aa') {
      res = await this.proto.queryKbdAa(this.spec.mode === 'wired' ? 65 : 33).catch(() => null);
    } else {
      res = await this.proto.queryBytech20().catch(() => null);
    }

    if (res?.offline) {
      this.state = 'sleeping';
      this.cachedBattery = { ...this.cachedBattery, cached: true };
    } else if (res) {
      this.state = 'online';
      this.cachedBattery = { level: res.level, charging: res.charging, cached: false };
    } else {
      this.state = 'sleeping';
    }
  }

  getCachedSummary(): LogicalDeviceSummary {
    return {
      id: this.id,
      name: this.spec.name,
      brand: this.spec.brand,
      model: this.spec.model,
      protocolId: this.spec.protocolId,
      protocolName: this.spec.protocolName,
      kind: this.spec.kind,
      state: this.proto ? this.state : 'disconnected',
      activeMode: this.spec.mode,
      availableModes: this.proto ? [this.spec.mode] : [],
      battery: this.proto ? this.cachedBattery : null,
      firmwareVersion: 'HID',
      capabilities: TELEMETRY_CAPS,
      highlights: [
        this.cachedBattery.charging ? '充电中' : '电量实时监控',
        this.spec.protocolName,
      ],
    };
  }

  async getSummary(): Promise<LogicalDeviceSummary> {
    await this.refreshBattery();
    return this.getCachedSummary();
  }

  async readFullConfig(): Promise<MouseConfig | KeyboardConfig> {
    await this.refreshBattery();
    if (this.spec.kind === 'mouse') {
      return {
        deviceId: this.id,
        protocolName: this.spec.protocolName,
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
      protocolName: this.spec.protocolName,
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
