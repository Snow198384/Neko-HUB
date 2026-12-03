import HID from 'node-hid';
import type {
  KeyboardConfig,
  KeyboardConfigPatch,
  LogicalDeviceSummary,
  MouseConfig,
  MouseConfigPatch,
} from '../../shared/types';
import type { ExtensionHost } from '../extensions/ExtensionHost';
import { DareuA950Adapter } from '../devices/dareu-a950/adapter';
import { VxeV87Adapter } from '../devices/vxe-v87/adapter';
import { HidQueue } from './HidQueue';

export class HidManager {
  private readonly a950Queue = new HidQueue('dareu-a950', 18);
  private readonly v87Queue = new HidQueue('vxe-v87', 12);

  private readonly a950: DareuA950Adapter;
  private readonly v87: VxeV87Adapter;

  private pollTimer: NodeJS.Timeout | null = null;
  private batteryTimer: NodeJS.Timeout | null = null;
  private lastSnapshotKey = '';
  private summaries: LogicalDeviceSummary[] = [];
  private windowInteracting = false;
  private backgroundMode = false;
  private paused = false;
  private isEnumerating = false;

  constructor(
    private readonly extensionHost: ExtensionHost,
    private readonly onUpdated: (devices: LogicalDeviceSummary[]) => void
  ) {
    for (const hook of extensionHost.getInspectorHooks()) {
      this.a950Queue.addHook(hook);
      this.v87Queue.addHook(hook);
    }
    this.a950 = new DareuA950Adapter(this.a950Queue);
    this.v87 = new VxeV87Adapter(this.v87Queue);
  }

  private restartTimers(): void {
    if (this.pollTimer) clearInterval(this.pollTimer);
    if (this.batteryTimer) clearInterval(this.batteryTimer);
    this.pollTimer = null;
    this.batteryTimer = null;
    if (this.paused) return;

    // WM_DEVICECHANGE handles instant USB hotplug; polling is fallback + mouse-wakeup check
    const hotplugMs = this.backgroundMode ? 20000 : 8000;
    const batteryMs = this.backgroundMode ? 60000 : 45000;

    this.pollTimer = setInterval(() => {
      void this.checkHotplugAndWakeup();
    }, hotplugMs);
    this.batteryTimer = setInterval(() => {
      void this.refreshBatteries();
    }, batteryMs);
  }

  start(): void {
    void this.refreshDevices();
    this.restartTimers();
  }

  setBackgroundMode(bg: boolean): void {
    if (this.backgroundMode === bg) return;
    this.backgroundMode = bg;
    this.restartTimers();
  }

  pausePolling(): void {
    this.paused = true;
    this.restartTimers();
  }

  resumePolling(): void {
    this.paused = false;
    void this.refreshDevices();
    this.restartTimers();
  }

  stop(): void {
    this.paused = true;
    if (this.pollTimer) clearInterval(this.pollTimer);
    if (this.batteryTimer) clearInterval(this.batteryTimer);
    this.a950.dispose();
    this.v87.dispose();
  }

  setWindowInteracting(interacting: boolean): void {
    this.windowInteracting = interacting;
  }

  private async enumerateHidAsync(): Promise<HID.Device[]> {
    return await HID.devicesAsync();
  }

  private async checkHotplugAndWakeup(): Promise<void> {
    if (this.windowInteracting || this.isEnumerating) return;
    this.isEnumerating = true;
    try {
      const devs = await this.enumerateHidAsync();
      const relevant = devs
        .filter((d) => d.vendorId === 0x260d || d.vendorId === 0x320f)
        .map((d) => `${d.vendorId}:${d.productId}:${d.path}`)
        .sort()
        .join('|');

      const topologyChanged = relevant !== this.lastSnapshotKey;
      const a950WasSleeping = this.a950.getState() === 'sleeping';

      if (topologyChanged) {
        this.lastSnapshotKey = relevant;
        this.a950.syncConnectedChannels(devs);
        this.v87.syncConnectedChannels(devs);
        await this.emitSummaries();
      } else if (a950WasSleeping) {
        await this.a950.refreshBattery();
        if (this.a950.getState() === 'online') {
          await this.emitSummaries();
        }
      }
    } catch {
      /* ignore transient enumeration error */
    } finally {
      this.isEnumerating = false;
    }
  }

  private async refreshBatteries(): Promise<void> {
    await this.a950.refreshBattery();
    await this.v87.refreshBattery();
    this.emitCachedSummaries();
  }

  async refreshDevices(): Promise<LogicalDeviceSummary[]> {
    if (this.isEnumerating) return this.summaries;
    this.isEnumerating = true;
    try {
      const devs = await this.enumerateHidAsync();
      this.lastSnapshotKey = devs
        .filter((d) => d.vendorId === 0x260d || d.vendorId === 0x320f)
        .map((d) => `${d.vendorId}:${d.productId}:${d.path}`)
        .sort()
        .join('|');

      this.a950.syncConnectedChannels(devs);
      this.v87.syncConnectedChannels(devs);

      return await this.emitSummaries();
    } finally {
      this.isEnumerating = false;
    }
  }

  private async emitSummaries(): Promise<LogicalDeviceSummary[]> {
    const list: LogicalDeviceSummary[] = [];
    const s1 = await this.a950.getSummary();
    if (s1.availableModes.length > 0) list.push(s1);
    const s2 = await this.v87.getSummary();
    if (s2.availableModes.length > 0) list.push(s2);

    this.summaries = list;
    this.extensionHost.notifyDevicesUpdated(list);
    this.onUpdated(list);
    return list;
  }

  private emitCachedSummaries(): void {
    const list: LogicalDeviceSummary[] = [];
    const s1 = this.a950.getCachedSummary();
    if (s1.availableModes.length > 0) list.push(s1);
    const s2 = this.v87.getCachedSummary();
    if (s2.availableModes.length > 0) list.push(s2);

    this.summaries = list;
    this.extensionHost.notifyDevicesUpdated(list);
    this.onUpdated(list);
  }

  getCachedSummaries(): LogicalDeviceSummary[] {
    return this.summaries;
  }

  async readMouseConfig(deviceId: string): Promise<MouseConfig> {
    if (deviceId !== this.a950.id) throw new Error(`未知鼠标设备: ${deviceId}`);
    const cfg = await this.a950.readFullConfig();
    this.emitCachedSummaries();
    return cfg;
  }

  async applyMousePatch(deviceId: string, patch: MouseConfigPatch): Promise<MouseConfig> {
    if (deviceId !== this.a950.id) throw new Error(`未知鼠标设备: ${deviceId}`);
    const cfg = await this.a950.applyPatch(patch);
    this.emitCachedSummaries();
    return cfg;
  }

  async readKeyboardConfig(deviceId: string): Promise<KeyboardConfig> {
    if (deviceId !== this.v87.id) throw new Error(`未知键盘设备: ${deviceId}`);
    const cfg = await this.v87.readFullConfig();
    this.emitCachedSummaries();
    return cfg;
  }

  async applyKeyboardPatch(deviceId: string, patch: KeyboardConfigPatch): Promise<KeyboardConfig> {
    if (deviceId !== this.v87.id) throw new Error(`未知键盘设备: ${deviceId}`);
    const cfg = await this.v87.applyPatch(patch);
    this.emitCachedSummaries();
    return cfg;
  }
}
