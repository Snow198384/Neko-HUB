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
import {
  LOGITECH_DIRECT_MODELS,
  LOGITECH_RECEIVER_PIDS,
  LOGITECH_VID,
  LogitechHidppProtocol,
} from './protocol';

const LOGITECH_CAPABILITIES: DeviceCapabilities = {
  hasBattery: true,
  hasRgb: false,
  hasFnLayer: false,
  hasDpiStages: true,
  hasSensorTuning: false,
  supportsWiredAnd24gMerge: false,
  hasButtonRemap: false,
  hasPollingRate: true,
  hasSleepTimer: false,
};

export class LogitechMouseAdapter implements IDeviceAdapter<MouseConfig, MouseConfigPatch> {
  readonly id: string;
  readonly mergeKey: string;
  private readonly pid: number;
  private readonly isReceiver: boolean;
  private displayName: string;

  private proto: LogitechHidppProtocol | null = null;
  private hidPath: string | null = null;
  private devIdx: number | null = null;
  private state: DeviceOnlineState = 'disconnected';
  private cachedBattery: BatteryInfo = { level: 100, charging: false, cached: true };
  private cachedConfig: MouseConfig;
  private hasSyncedOnce = false;

  constructor(
    private readonly queue: HidQueue,
    pid: number,
    productName?: string
  ) {
    this.pid = pid;
    this.isReceiver = LOGITECH_RECEIVER_PIDS.has(pid) || /receiver|lightspeed|unifying|bolt/i.test(productName ?? '');
    this.id = `logitech-${pid.toString(16)}`;
    this.mergeKey = this.id;
    this.displayName =
      LOGITECH_DIRECT_MODELS[pid] ??
      (productName?.trim() || `Logitech HID++ (${pid.toString(16).toUpperCase()})`);

    this.cachedConfig = {
      deviceId: this.id,
      protocolName: 'Logitech HID++ 2.0',
      firmwareVersion: 'HID++ 2.0',
      battery: this.cachedBattery,
      state: 'sleeping',
      activeProfile: 1,
      pollingRate: 1000,
      supportedPollingRates: [125, 250, 500, 1000],
      dpiRange: { min: 100, max: 25600, step: 50 },
      capabilities: LOGITECH_CAPABILITIES,
      stageCount: 1,
      activeStage: 1,
      dpiStages: [{ index: 1, value: 1600, color: '#38bdf8' }],
      buttons: [],
      sensor: {
        lodMm: 1,
        debounceMs: 0,
        motionSync: false,
        angleSnapping: false,
        rippleControl: false,
      },
      sleepSeconds: 0,
    };
  }

  matchDevice(vid: number, pid: number, usagePage?: number): ConnectionMode | null {
    if (vid !== LOGITECH_VID || pid !== this.pid || usagePage !== 0xff00) return null;
    return this.isReceiver ? 'dongle24g' : 'wired';
  }

  syncConnectedChannels(allDevices: HID.Device[]): void {
    const candidates = allDevices.filter(
      (d) => d.vendorId === LOGITECH_VID && d.productId === this.pid && d.usagePage === 0xff00 && d.path
    );
    // Prefer long report endpoint (usage 0x0002) if present
    const picked = candidates.find((d) => d.usage === 0x0002) ?? candidates[0] ?? null;

    if (!picked?.path) {
      this.proto?.close();
      this.proto = null;
      this.hidPath = null;
      this.devIdx = null;
      this.state = 'disconnected';
      return;
    }

    if (this.hidPath !== picked.path) {
      this.proto?.close();
      this.hidPath = picked.path;
      this.proto = new LogitechHidppProtocol(this.id, picked.path, this.queue);
      this.devIdx = null;
    }
  }

  hasChannels(): boolean {
    return this.proto !== null;
  }

  getState(): DeviceOnlineState {
    return this.state;
  }

  private async ensureDevIdx(): Promise<number | null> {
    if (!this.proto) return null;
    if (this.devIdx !== null) return this.devIdx;
    this.devIdx = await this.proto.probeActiveDeviceIndex(this.isReceiver);
    return this.devIdx;
  }

  async refreshBattery(): Promise<void> {
    if (!this.proto) {
      this.state = 'disconnected';
      return;
    }
    const idx = await this.ensureDevIdx();
    if (idx === null) {
      this.state = 'sleeping';
      return;
    }
    const bat = await this.proto.getBattery(idx);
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
    const mode: ConnectionMode = this.isReceiver ? 'dongle24g' : 'wired';
    const activeDpi = this.cachedConfig.dpiStages[0]?.value ?? 1600;
    return {
      id: this.id,
      name: this.displayName,
      brand: 'Logitech 罗技',
      model: this.isReceiver ? 'Lightspeed / Bolt 无线设备' : 'HID++ 2.0 有线设备',
      protocolId: 'logitech-hidpp20',
      protocolName: 'Logitech HID++ 2.0',
      kind: 'mouse',
      state: this.proto ? this.state : 'disconnected',
      activeMode: mode,
      availableModes: this.proto ? [mode] : [],
      battery: this.proto ? this.cachedBattery : null,
      firmwareVersion: this.cachedConfig.firmwareVersion,
      capabilities: LOGITECH_CAPABILITIES,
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
    if (!this.proto) {
      this.state = 'disconnected';
      return { ...this.cachedConfig, state: 'disconnected' };
    }
    const idx = await this.ensureDevIdx();
    if (idx === null) {
      this.state = 'sleeping';
      this.cachedConfig.state = 'sleeping';
      return structuredClone(this.cachedConfig);
    }

    const [realName, fw, bat, dpi, rateInfo] = await Promise.all([
      this.proto.getDeviceName(idx),
      this.proto.getFirmwareVersion(idx),
      this.proto.getBattery(idx),
      this.proto.getDpi(idx),
      this.proto.getReportRateInfo(idx),
    ]);

    if (realName) this.displayName = realName;
    this.cachedConfig.firmwareVersion = fw;
    if (bat) {
      this.cachedBattery = { ...bat, cached: false };
      this.cachedConfig.battery = this.cachedBattery;
      this.state = 'online';
    } else {
      this.state = 'sleeping';
    }
    if (dpi) {
      this.cachedConfig.dpiStages = [{ index: 1, value: dpi, color: '#38bdf8' }];
    }
    if (rateInfo) {
      this.cachedConfig.pollingRate = rateInfo.currentHz;
      this.cachedConfig.supportedPollingRates = rateInfo.supportedHz;
    }

    this.cachedConfig.state = this.state;
    this.hasSyncedOnce = true;
    return structuredClone(this.cachedConfig);
  }

  async applyPatch(patch: MouseConfigPatch): Promise<MouseConfig> {
    if (!this.proto) throw new Error(`${this.displayName} 未连接`);
    const idx = await this.ensureDevIdx();
    if (idx === null) {
      this.state = 'sleeping';
      throw new Error('罗技设备处于无线休眠状态，请移动或点击鼠标唤醒后再试');
    }

    if (patch.type === 'dpiStage') {
      const ok = await this.proto.setDpi(idx, patch.value);
      if (ok) this.cachedConfig.dpiStages = [{ index: 1, value: patch.value, color: '#38bdf8' }];
    } else if (patch.type === 'pollingRate') {
      const ok = await this.proto.setReportRate(idx, patch.value);
      if (ok) this.cachedConfig.pollingRate = patch.value;
    }
    return structuredClone(this.cachedConfig);
  }

  dispose(): void {
    this.proto?.close();
    this.proto = null;
  }
}
