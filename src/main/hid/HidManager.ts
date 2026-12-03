import HID from 'node-hid';
import type {
  KeyboardConfig,
  KeyboardConfigPatch,
  LogicalDeviceSummary,
  MouseConfig,
  MouseConfigPatch,
  ProtocolCatalogEntry,
  RawHidDeviceInfo,
  SupportedDeviceEntry,
} from '../../shared/types';
import { DeviceRegistry } from '../devices/DeviceRegistry';
import { PROTOCOL_CATALOG, SUPPORTED_DEVICE_CATALOG } from '../devices/catalog';
import type { ExtensionHost } from '../extensions/ExtensionHost';

export class HidManager {
  private readonly registry: DeviceRegistry;

  private pollTimer: NodeJS.Timeout | null = null;
  private batteryTimer: NodeJS.Timeout | null = null;
  private lastSnapshotKey = '';
  private summaries: LogicalDeviceSummary[] = [];
  private windowInteracting = false;
  private backgroundMode = false;
  private stripActive = false;
  private lastEmittedSig = '';
  private paused = false;
  private isEnumerating = false;

  constructor(
    private readonly extensionHost: ExtensionHost,
    private readonly onUpdated: (devices: LogicalDeviceSummary[]) => void
  ) {
    this.registry = new DeviceRegistry(extensionHost);
  }

  private restartTimers(): void {
    if (this.pollTimer) clearInterval(this.pollTimer);
    if (this.batteryTimer) clearInterval(this.batteryTimer);
    this.pollTimer = null;
    this.batteryTimer = null;
    if (this.paused) return;

    // WM_DEVICECHANGE handles instant USB hotplug; polling is fallback + mouse-wakeup check
    const hotplugMs = this.backgroundMode ? (this.stripActive ? 20000 : 30000) : 8000;
    const batteryMs = this.backgroundMode ? (this.stripActive ? 60000 : 120000) : 45000;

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

  setStripActive(active: boolean): void {
    if (this.stripActive === active) return;
    this.stripActive = active;
    if (this.backgroundMode) {
      this.restartTimers();
    }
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
    this.registry.dispose();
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
      const relevant = this.registry.buildTopologyKey(devs);
      const topologyChanged = relevant !== this.lastSnapshotKey;

      if (topologyChanged) {
        this.lastSnapshotKey = relevant;
        this.registry.syncHidDevices(devs);
        await this.emitSummaries();
      } else {
        const woke = await this.registry.wakeSleepingDevices();
        if (woke) {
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
    await this.registry.refreshBatteries();
    this.emitCachedSummaries();
  }

  async refreshDevices(): Promise<LogicalDeviceSummary[]> {
    if (this.isEnumerating) return this.summaries;
    this.isEnumerating = true;
    try {
      const devs = await this.enumerateHidAsync();
      this.lastSnapshotKey = this.registry.buildTopologyKey(devs);
      this.registry.syncHidDevices(devs);
      return await this.emitSummaries();
    } finally {
      this.isEnumerating = false;
    }
  }

  private computeSummarySig(list: LogicalDeviceSummary[]): string {
    return list
      .map(
        (d) =>
          `${d.id}:${d.state}:${d.activeMode}:${d.battery ? `${d.battery.level}:${d.battery.charging ? 1 : 0}` : 'none'}:${d.highlights.join(',')}`
      )
      .join('|');
  }

  private async emitSummaries(): Promise<LogicalDeviceSummary[]> {
    const list = await this.registry.getSummaries();
    this.summaries = list;
    this.lastEmittedSig = this.computeSummarySig(list);
    this.extensionHost.notifyDevicesUpdated(list);
    this.onUpdated(list);
    return list;
  }

  private emitCachedSummaries(): void {
    const list = this.registry.getCachedSummaries();
    this.summaries = list;
    this.extensionHost.notifyDevicesUpdated(list);
    const sig = this.computeSummarySig(list);
    if (sig !== this.lastEmittedSig) {
      this.lastEmittedSig = sig;
      this.onUpdated(list);
    }
  }

  getCachedSummaries(): LogicalDeviceSummary[] {
    return this.summaries;
  }

  listProtocolCatalog(): ProtocolCatalogEntry[] {
    return PROTOCOL_CATALOG;
  }

  listSupportedDevices(): SupportedDeviceEntry[] {
    return SUPPORTED_DEVICE_CATALOG;
  }

  async scanRawHidDevices(): Promise<RawHidDeviceInfo[]> {
    const devs = await this.enumerateHidAsync();
    return this.registry.scanRawHid(devs);
  }

  async readMouseConfig(deviceId: string): Promise<MouseConfig> {
    const cfg = await this.registry.readMouseConfig(deviceId);
    this.emitCachedSummaries();
    return cfg;
  }

  async applyMousePatch(deviceId: string, patch: MouseConfigPatch): Promise<MouseConfig> {
    const cfg = await this.registry.applyMousePatch(deviceId, patch);
    this.emitCachedSummaries();
    return cfg;
  }

  async readKeyboardConfig(deviceId: string): Promise<KeyboardConfig> {
    const cfg = await this.registry.readKeyboardConfig(deviceId);
    this.emitCachedSummaries();
    return cfg;
  }

  async applyKeyboardPatch(deviceId: string, patch: KeyboardConfigPatch): Promise<KeyboardConfig> {
    const cfg = await this.registry.applyKeyboardPatch(deviceId, patch);
    this.emitCachedSummaries();
    return cfg;
  }
}
