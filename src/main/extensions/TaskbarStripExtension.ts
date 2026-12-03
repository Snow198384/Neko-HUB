import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BrowserWindow, Menu, Notification, Tray, app, nativeImage, nativeTheme, screen } from 'electron';
import type { ITrayExtension } from '../../shared/extensions';
import {
  DEFAULT_TRAY_SETTINGS,
  type DeviceBatteryTelemetry,
  type HoverCardPayload,
  type LogicalDeviceSummary,
  type TaskbarStripState,
  type TaskbarStripStyle,
  type TraySettings,
} from '../../shared/types';
import { IPC_CHANNELS } from '../../shared/ipc';
import { BatteryHistoryStore } from './batteryHistory';
import {
  type Rect,
  applyNoActivateToolWindow,
  computeHoverCardBounds,
  computeStripBounds,
  detectWindowsTaskbarLight,
  ensureStripAboveTaskbar,
  isFullscreenAppActive,
  probeWin32Taskbar,
  raiseWindowTopmost,
} from './win32Taskbar';

const TRAY_CONFIG_VERSION = 2;
const TASKBAR_STRIP_WIP = true;
const HOVER_IDLE_DESTROY_MS = 30_000;
const GUARD_INTERVAL_MS = 5_000;

function normalizeStripStyle(raw: unknown): TaskbarStripStyle {
  return raw === 'rings' ? 'rings' : 'standard';
}

function normalizeThreshold(raw: unknown): number {
  const n = Number(raw);
  return [10, 15, 20, 30].includes(n) ? n : DEFAULT_TRAY_SETTINGS.lowBatteryThreshold;
}

export class TaskbarStripExtension implements ITrayExtension {
  readonly id = 'batteryhub-taskbar-strip';

  private mainTray: Tray | null = null;
  private stripWin: BrowserWindow | null = null;
  private hoverWin: BrowserWindow | null = null;
  private guardTimer: NodeJS.Timeout | null = null;
  private hoverHideTimer: NodeJS.Timeout | null = null;
  private hoverIdleDestroyTimer: NodeJS.Timeout | null = null;

  private latestDevices = new Map<string, LogicalDeviceSummary>();
  private notifiedLow = new Set<string>();
  private settings: TraySettings;
  private readonly settingsPath: string;
  private readonly historyStore: BatteryHistoryStore;

  private lightTaskbar = !nativeTheme.shouldUseDarkColors;
  private stripWidth = 140;
  private lastStripBounds: Rect | null = null;
  private lastAnchor = { deviceId: '', x: 0, w: 60 };
  private isHoveringStrip = false;
  private isHoveringCard = false;
  private powerPaused = false;
  private lastReportedStripActive: boolean | null = null;
  private lastMenuSig = '';
  private lastStripSig = '';

  private readonly onDisplayMetricsChanged = () => {
    if (this.stripWin && !this.stripWin.isDestroyed()) {
      this.repositionStrip();
    }
  };

  constructor(
    private readonly callbacks: {
      onOpenMain: (navigateToPage?: string) => void;
      onRefreshDevices: () => void;
      onQuit: () => void;
      onSettingsChanged: (settings: TraySettings) => void;
      onStripActiveChanged?: (active: boolean) => void;
    }
  ) {
    const userDir = app.getPath('userData');
    this.settingsPath = join(userDir, 'nekohub-tray.json');
    this.historyStore = new BatteryHistoryStore(join(userDir, 'nekohub-battery-history.json'));
    this.settings = this.loadSettings();
  }

  private loadSettings(): TraySettings {
    try {
      if (existsSync(this.settingsPath)) {
        const raw = JSON.parse(readFileSync(this.settingsPath, 'utf8')) as Partial<TraySettings> & {
          iconStyle?: string;
          configVersion?: number;
        };
        const migratedStyle =
          raw.stripStyle !== undefined
            ? normalizeStripStyle(raw.stripStyle)
            : raw.iconStyle === 'ring' || raw.iconStyle === 'ring-icon'
              ? 'rings'
              : 'standard';
        const isCurrentVersion = raw.configVersion === TRAY_CONFIG_VERSION;
        const loaded: TraySettings = {
          closeToTray: raw.closeToTray ?? DEFAULT_TRAY_SETTINGS.closeToTray,
          showTaskbarStrip: TASKBAR_STRIP_WIP
            ? false
            : isCurrentVersion
              ? (raw.showTaskbarStrip ?? DEFAULT_TRAY_SETTINGS.showTaskbarStrip)
              : DEFAULT_TRAY_SETTINGS.showTaskbarStrip,
          stripStyle: migratedStyle,
          showHoverCard: raw.showHoverCard ?? DEFAULT_TRAY_SETTINGS.showHoverCard,
          colorByLevel: Boolean(raw.colorByLevel),
          lowBatteryThreshold: normalizeThreshold(raw.lowBatteryThreshold),
          lowBatteryNotify: raw.lowBatteryNotify ?? DEFAULT_TRAY_SETTINGS.lowBatteryNotify,
          stripOffsetX: typeof raw.stripOffsetX === 'number' ? raw.stripOffsetX : DEFAULT_TRAY_SETTINGS.stripOffsetX,
          hiddenDeviceIds: Array.isArray(raw.hiddenDeviceIds) ? raw.hiddenDeviceIds : [],
        };
        if (!isCurrentVersion) {
          this.settings = loaded;
          this.saveSettings();
        }
        return loaded;
      }
    } catch {
      /* ignore corrupt config */
    }
    return { ...DEFAULT_TRAY_SETTINGS, hiddenDeviceIds: [] };
  }

  private saveSettings(): void {
    try {
      writeFileSync(
        this.settingsPath,
        JSON.stringify({ configVersion: TRAY_CONFIG_VERSION, ...this.settings }, null, 2),
        'utf8'
      );
    } catch {
      /* ignore */
    }
  }

  private resolveMainIcon(): Electron.NativeImage {
    const candidates = [
      join(process.resourcesPath, 'icon.png'),
      join(process.resourcesPath, 'icon.ico'),
      join(__dirname, '../../resources/icon.png'),
      join(__dirname, '../../resources/icon.ico'),
    ];
    for (const p of candidates) {
      if (existsSync(p)) {
        const img = nativeImage.createFromPath(p);
        if (!img.isEmpty()) return img.resize({ width: 16, height: 16 });
      }
    }
    return nativeImage.createEmpty();
  }

  init(): void {
    if (!this.mainTray) {
      this.mainTray = new Tray(this.resolveMainIcon());
      this.mainTray.setToolTip('Neko HUB — 外设电量监控');
      this.mainTray.on('click', () => this.callbacks.onOpenMain());
      this.mainTray.on('double-click', () => this.callbacks.onOpenMain());
      this.rebuildMainMenu();
    }
    if (this.settings.showTaskbarStrip) {
      void this.syncTaskbarTheme(false);
    }
    this.syncStripLifecycle();
    screen.on('display-metrics-changed', this.onDisplayMetricsChanged);
  }

  isStripActive(): boolean {
    return this.settings.showTaskbarStrip && this.getVisibleBatteryDevices().length > 0;
  }

  setPowerPaused(paused: boolean): void {
    this.powerPaused = paused;
    if (paused) {
      if (this.guardTimer) {
        clearInterval(this.guardTimer);
        this.guardTimer = null;
      }
      this.hideHoverCard();
    } else if (this.stripWin && !this.stripWin.isDestroyed()) {
      this.repositionStrip();
      this.startGuardTimer();
    }
  }

  async syncTaskbarTheme(forceRedraw = true): Promise<void> {
    if (!this.settings.showTaskbarStrip) return;
    const next = await detectWindowsTaskbarLight(!nativeTheme.shouldUseDarkColors);
    const changed = next !== this.lightTaskbar;
    this.lightTaskbar = next;
    if (changed || forceRedraw) {
      this.pushStripState(changed);
    }
  }

  getSettings(): TraySettings {
    return { ...this.settings, hiddenDeviceIds: [...this.settings.hiddenDeviceIds] };
  }

  updateSettings(patch: Partial<TraySettings>): TraySettings {
    const prevShowStrip = this.settings.showTaskbarStrip;
    this.settings = {
      ...this.settings,
      ...patch,
      showTaskbarStrip: TASKBAR_STRIP_WIP
        ? false
        : patch.showTaskbarStrip !== undefined
          ? patch.showTaskbarStrip
          : this.settings.showTaskbarStrip,
      stripStyle: patch.stripStyle !== undefined ? normalizeStripStyle(patch.stripStyle) : this.settings.stripStyle,
      lowBatteryThreshold:
        patch.lowBatteryThreshold !== undefined
          ? normalizeThreshold(patch.lowBatteryThreshold)
          : this.settings.lowBatteryThreshold,
      hiddenDeviceIds: patch.hiddenDeviceIds ?? this.settings.hiddenDeviceIds,
    };
    this.saveSettings();
    if (!this.settings.showHoverCard) {
      this.destroyHoverWin();
    }
    if (!prevShowStrip && this.settings.showTaskbarStrip) {
      void this.syncTaskbarTheme(false);
    }
    this.rebuildMainMenu();
    this.syncStripLifecycle();
    this.pushStripState();
    this.repositionStrip();
    this.callbacks.onSettingsChanged(this.getSettings());
    return this.getSettings();
  }

  toggleDeviceVisibleOnStrip(deviceId: string): TraySettings {
    const hidden = this.settings.hiddenDeviceIds.includes(deviceId);
    const next = hidden
      ? this.settings.hiddenDeviceIds.filter((id) => id !== deviceId)
      : [...this.settings.hiddenDeviceIds, deviceId];
    return this.updateSettings({ hiddenDeviceIds: next });
  }

  private getVisibleBatteryDevices(): LogicalDeviceSummary[] {
    return Array.from(this.latestDevices.values()).filter(
      (d) => Boolean(d.battery) && !this.settings.hiddenDeviceIds.includes(d.id)
    );
  }

  getStripState(): TaskbarStripState {
    return {
      devices: this.getVisibleBatteryDevices(),
      settings: this.getSettings(),
      lightTaskbar: this.lightTaskbar,
    };
  }

  getBatteryTelemetry(deviceId: string): DeviceBatteryTelemetry {
    return this.historyStore.getTelemetry(deviceId);
  }

  onDeviceUpdated(summary: LogicalDeviceSummary): void {
    this.latestDevices.set(summary.id, summary);
    this.processBatteryRecord(summary);
    this.rebuildMainMenu();
    this.syncStripLifecycle();
    this.pushStripState();
  }

  syncDevices(devices: LogicalDeviceSummary[]): void {
    const activeIds = new Set(devices.map((d) => d.id));
    for (const id of Array.from(this.latestDevices.keys())) {
      if (!activeIds.has(id)) {
        this.latestDevices.delete(id);
      }
    }
    for (const dev of devices) {
      this.latestDevices.set(dev.id, dev);
      this.processBatteryRecord(dev);
    }
    this.rebuildMainMenu();
    this.syncStripLifecycle();
    this.pushStripState();
  }

  private processBatteryRecord(dev: LogicalDeviceSummary): void {
    if (!dev.battery) return;
    this.historyStore.record(dev.id, dev.battery.level, dev.battery.charging);

    if (dev.battery.charging || dev.battery.level > this.settings.lowBatteryThreshold + 5) {
      this.notifiedLow.delete(dev.id);
    }
    if (
      dev.battery.level <= this.settings.lowBatteryThreshold &&
      !dev.battery.charging &&
      dev.activeMode !== 'wired'
    ) {
      this.onLowBattery(dev, this.settings.lowBatteryThreshold);
    }
  }

  onLowBattery(device: LogicalDeviceSummary, thresholdPct: number): void {
    if (!this.settings.lowBatteryNotify || !device.battery) return;
    if (this.notifiedLow.has(device.id)) return;
    this.notifiedLow.add(device.id);
    try {
      if (Notification.isSupported()) {
        new Notification({
          title: `${device.name} 电量低`,
          body: `当前剩余电量 ${device.battery.level}%（≤ ${thresholdPct}%），请及时充电。`,
        }).show();
      }
    } catch {
      /* ignore */
    }
  }

  private loadOverlayView(win: BrowserWindow, view: 'taskbar-strip' | 'hover-card'): void {
    if (process.env.ELECTRON_RENDERER_URL) {
      const u = new URL(process.env.ELECTRON_RENDERER_URL);
      u.searchParams.set('view', view);
      void win.loadURL(u.toString());
    } else {
      void win.loadFile(join(__dirname, '../renderer/index.html'), { query: { view } });
    }
  }

  private getTaskbarGeometry(): { taskbarDip: Rect; notifyLeftDip: number | null; displayBounds: Rect } {
    const primary = screen.getPrimaryDisplay();
    const probed = probeWin32Taskbar(primary.scaleFactor);
    if (probed && probed.isHorizontalBottom) {
      return {
        taskbarDip: probed.taskbarDip,
        notifyLeftDip: probed.notifyLeftDip,
        displayBounds: primary.bounds,
      };
    }

    const work = primary.workArea;
    const full = primary.bounds;
    const tbH = Math.max(40, full.y + full.height - (work.y + work.height));
    return {
      taskbarDip: {
        x: full.x,
        y: full.y + full.height - tbH,
        width: full.width,
        height: tbH,
      },
      notifyLeftDip: null,
      displayBounds: full,
    };
  }

  private syncStripLifecycle(): void {
    if (TASKBAR_STRIP_WIP) {
      if (this.lastReportedStripActive !== false) {
        this.lastReportedStripActive = false;
        this.callbacks.onStripActiveChanged?.(false);
      }
      this.destroyOverlays();
      return;
    }

    const visible = this.getVisibleBatteryDevices();
    const shouldShow = this.settings.showTaskbarStrip && visible.length > 0;

    if (this.lastReportedStripActive !== shouldShow) {
      this.lastReportedStripActive = shouldShow;
      this.callbacks.onStripActiveChanged?.(shouldShow);
    }

    if (!shouldShow) {
      this.destroyOverlays();
      return;
    }

    if (!this.stripWin || this.stripWin.isDestroyed()) {
      const { taskbarDip, notifyLeftDip } = this.getTaskbarGeometry();
      const bounds = computeStripBounds({
        taskbarDip,
        notifyLeftDip,
        stripWidth: this.stripWidth,
        offsetX: this.settings.stripOffsetX,
      });
      this.lastStripBounds = bounds;
      this.lastStripSig = '';

      this.stripWin = new BrowserWindow({
        width: bounds.width,
        height: bounds.height,
        x: bounds.x,
        y: bounds.y,
        frame: false,
        transparent: true,
        backgroundColor: '#00000000',
        resizable: false,
        movable: false,
        minimizable: false,
        maximizable: false,
        skipTaskbar: true,
        focusable: false,
        hasShadow: false,
        show: false,
        webPreferences: {
          preload: join(__dirname, '../preload/index.js'),
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: false,
          spellcheck: false,
          backgroundThrottling: true,
        },
      });

      this.stripWin.setAlwaysOnTop(true, 'screen-saver');
      applyNoActivateToolWindow(this.stripWin.getNativeWindowHandle());
      this.loadOverlayView(this.stripWin, 'taskbar-strip');

      const showStripSafely = () => {
        if (!this.stripWin || this.stripWin.isDestroyed()) return;
        if (isFullscreenAppActive()) return;
        this.repositionStrip();
        this.stripWin.showInactive();
        this.stripWin.setAlwaysOnTop(true, 'screen-saver');
        raiseWindowTopmost(this.stripWin.getNativeWindowHandle());
        this.pushStripState(true);
      };

      this.stripWin.once('ready-to-show', showStripSafely);
      this.stripWin.webContents.once('did-finish-load', showStripSafely);

      this.startGuardTimer();
    }
  }

  private startGuardTimer(): void {
    if (this.guardTimer || this.powerPaused) return;
    this.guardTimer = setInterval(() => {
      if (this.powerPaused || !this.stripWin || this.stripWin.isDestroyed()) return;
      const fsActive = isFullscreenAppActive();
      if (fsActive) {
        if (this.stripWin.isVisible()) this.stripWin.hide();
        this.hideHoverCard();
        return;
      }
      if (!this.stripWin.isVisible()) {
        this.stripWin.showInactive();
      }
      this.repositionStrip();
      ensureStripAboveTaskbar(this.stripWin.getNativeWindowHandle());
    }, GUARD_INTERVAL_MS);
  }

  private cancelHoverIdleDestroy(): void {
    if (this.hoverIdleDestroyTimer) {
      clearTimeout(this.hoverIdleDestroyTimer);
      this.hoverIdleDestroyTimer = null;
    }
  }

  private destroyHoverWin(): void {
    this.cancelHoverIdleDestroy();
    if (this.hoverHideTimer) {
      clearTimeout(this.hoverHideTimer);
      this.hoverHideTimer = null;
    }
    if (this.hoverWin && !this.hoverWin.isDestroyed()) {
      this.hoverWin.destroy();
    }
    this.hoverWin = null;
  }

  private destroyOverlays(): void {
    if (this.guardTimer) {
      clearInterval(this.guardTimer);
      this.guardTimer = null;
    }
    this.destroyHoverWin();
    if (this.stripWin && !this.stripWin.isDestroyed()) {
      this.stripWin.destroy();
    }
    this.stripWin = null;
    this.lastStripBounds = null;
    this.lastStripSig = '';
  }

  reportStripWidth(width: number): void {
    const next = Math.max(48, Math.min(520, Math.ceil(width)));
    if (Math.abs(next - this.stripWidth) < 2) return;
    this.stripWidth = next;
    this.repositionStrip();
  }

  private repositionStrip(): void {
    if (!this.stripWin || this.stripWin.isDestroyed()) return;
    const { taskbarDip, notifyLeftDip } = this.getTaskbarGeometry();
    const bounds = computeStripBounds({
      taskbarDip,
      notifyLeftDip,
      stripWidth: this.stripWidth,
      offsetX: this.settings.stripOffsetX,
    });
    if (
      !this.lastStripBounds ||
      this.lastStripBounds.x !== bounds.x ||
      this.lastStripBounds.y !== bounds.y ||
      this.lastStripBounds.width !== bounds.width ||
      this.lastStripBounds.height !== bounds.height
    ) {
      this.lastStripBounds = bounds;
      this.stripWin.setBounds(bounds, false);
    }
  }

  private computeStateSig(includeLightTaskbar: boolean): string {
    const devPart = Array.from(this.latestDevices.values())
      .sort((a, b) => a.id.localeCompare(b.id))
      .map(
        (d) =>
          `${d.id}:${d.name}:${d.state}:${d.activeMode}:${d.battery ? `${d.battery.level}:${d.battery.charging ? 1 : 0}` : 'none'}`
      )
      .join('|');
    const s = this.settings;
    const settingsPart = [
      s.showTaskbarStrip ? 1 : 0,
      s.stripStyle,
      s.showHoverCard ? 1 : 0,
      s.colorByLevel ? 1 : 0,
      s.lowBatteryThreshold,
      s.closeToTray ? 1 : 0,
      [...s.hiddenDeviceIds].sort().join(','),
    ].join(';');
    return `${devPart}#${settingsPart}${includeLightTaskbar ? `#${this.lightTaskbar ? 1 : 0}` : ''}`;
  }

  private pushStripState(force = false): void {
    const sig = this.computeStateSig(true);
    if (this.stripWin && !this.stripWin.isDestroyed() && (force || sig !== this.lastStripSig)) {
      this.lastStripSig = sig;
      this.stripWin.webContents.send(IPC_CHANNELS.STRIP_STATE_UPDATED, this.getStripState());
    }
    if (this.hoverWin && !this.hoverWin.isDestroyed() && this.hoverWin.isVisible() && this.lastAnchor.deviceId) {
      const dev = this.latestDevices.get(this.lastAnchor.deviceId);
      if (dev) {
        const payload: HoverCardPayload = {
          device: dev,
          telemetry: this.historyStore.getTelemetry(dev.id),
          settings: this.getSettings(),
          lightTaskbar: this.lightTaskbar,
        };
        this.hoverWin.webContents.send(IPC_CHANNELS.HOVER_CARD_DATA, payload);
      }
    }
  }

  handleStripHoverEnter(deviceId: string, anchorX: number, anchorW: number): void {
    if (TASKBAR_STRIP_WIP || !this.settings.showHoverCard || isFullscreenAppActive()) return;
    const dev = this.latestDevices.get(deviceId);
    if (!dev) return;

    this.isHoveringStrip = true;
    this.cancelHoverIdleDestroy();
    if (this.hoverHideTimer) {
      clearTimeout(this.hoverHideTimer);
      this.hoverHideTimer = null;
    }

    this.lastAnchor = { deviceId, x: anchorX, w: anchorW };

    const cardWidth = 312;
    const cardHeight = 258;
    const { taskbarDip, displayBounds } = this.getTaskbarGeometry();
    const stripX = this.lastStripBounds?.x ?? taskbarDip.x + taskbarDip.width - 320;
    const anchorCenterX = stripX + anchorX + anchorW / 2;

    const bounds = computeHoverCardBounds({
      taskbarDip,
      anchorCenterX,
      cardWidth,
      cardHeight,
      displayBounds,
    });

    const payload: HoverCardPayload = {
      device: dev,
      telemetry: this.historyStore.getTelemetry(dev.id),
      settings: this.getSettings(),
      lightTaskbar: this.lightTaskbar,
    };

    if (!this.hoverWin || this.hoverWin.isDestroyed()) {
      this.hoverWin = new BrowserWindow({
        width: bounds.width,
        height: bounds.height,
        x: bounds.x,
        y: bounds.y,
        frame: false,
        transparent: true,
        backgroundColor: '#00000000',
        resizable: false,
        movable: false,
        skipTaskbar: true,
        focusable: false,
        hasShadow: false,
        show: false,
        webPreferences: {
          preload: join(__dirname, '../preload/index.js'),
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: false,
          spellcheck: false,
          backgroundThrottling: true,
        },
      });
      this.hoverWin.setAlwaysOnTop(true, 'screen-saver');
      applyNoActivateToolWindow(this.hoverWin.getNativeWindowHandle());
      this.loadOverlayView(this.hoverWin, 'hover-card');
      const showHoverSafely = () => {
        if (this.hoverWin && !this.hoverWin.isDestroyed() && (this.isHoveringStrip || this.isHoveringCard)) {
          this.hoverWin.webContents.send(IPC_CHANNELS.HOVER_CARD_DATA, payload);
          this.hoverWin.showInactive();
          raiseWindowTopmost(this.hoverWin.getNativeWindowHandle());
        }
      };
      this.hoverWin.once('ready-to-show', showHoverSafely);
      this.hoverWin.webContents.once('did-finish-load', showHoverSafely);
      return;
    }

    this.hoverWin.setBounds(bounds, false);
    this.hoverWin.webContents.send(IPC_CHANNELS.HOVER_CARD_DATA, payload);
    if (!this.hoverWin.isVisible()) {
      this.hoverWin.showInactive();
    }
    raiseWindowTopmost(this.hoverWin.getNativeWindowHandle());
  }

  handleStripHoverLeave(): void {
    this.isHoveringStrip = false;
    this.scheduleHoverHide();
  }

  handleHoverCardMouse(inside: boolean): void {
    this.isHoveringCard = inside;
    if (inside) {
      this.cancelHoverIdleDestroy();
      if (this.hoverHideTimer) {
        clearTimeout(this.hoverHideTimer);
        this.hoverHideTimer = null;
      }
    } else {
      this.scheduleHoverHide();
    }
  }

  private scheduleHoverHide(): void {
    if (this.hoverHideTimer) clearTimeout(this.hoverHideTimer);
    this.hoverHideTimer = setTimeout(() => {
      this.hoverHideTimer = null;
      if (!this.isHoveringStrip && !this.isHoveringCard) {
        this.hideHoverCard();
      }
    }, 220);
  }

  private hideHoverCard(): void {
    if (this.hoverWin && !this.hoverWin.isDestroyed() && this.hoverWin.isVisible()) {
      this.hoverWin.hide();
    }
    this.cancelHoverIdleDestroy();
    if (this.hoverWin && !this.hoverWin.isDestroyed()) {
      this.hoverIdleDestroyTimer = setTimeout(() => {
        this.hoverIdleDestroyTimer = null;
        if (!this.isHoveringStrip && !this.isHoveringCard && this.hoverWin && !this.hoverWin.isDestroyed()) {
          this.hoverWin.destroy();
          this.hoverWin = null;
        }
      }, HOVER_IDLE_DESTROY_MS);
    }
  }

  popupContextMenu(focusDeviceId?: string): void {
    const menu = this.buildContextMenu(focusDeviceId);
    menu.popup();
  }

  private buildContextMenu(focusDeviceId?: string): Menu {
    const devices = Array.from(this.latestDevices.values());
    const deviceItems: Electron.MenuItemConstructorOptions[] =
      devices.length > 0
        ? devices.map((d) => {
            const iconEmoji = d.kind === 'mouse' ? '🖱️' : '⌨️';
            const fullOnPower = Boolean(
              d.battery && d.battery.level >= 100 && (d.battery.charging || d.activeMode === 'wired')
            );
            const batText = d.battery
              ? `${d.battery.level}%${fullOnPower ? ' 🔌已充满' : d.battery.charging ? ' ⚡充电中' : d.state === 'sleeping' ? ' (休眠)' : ''}`
              : '已连接';
            return {
              label: `${iconEmoji} ${d.name}  —  ${batText}`,
              click: () => this.callbacks.onOpenMain(d.id),
            };
          })
        : [{ label: '暂未检测到已连接设备', enabled: false }];

    const template: Electron.MenuItemConstructorOptions[] = [
      {
        label: focusDeviceId ? '打开此设备设置' : '打开 Neko HUB',
        click: () => this.callbacks.onOpenMain(focusDeviceId),
      },
      { type: 'separator' },
      ...deviceItems,
      { type: 'separator' },
      {
        label: '任务栏电量显示（开发中...）',
        enabled: false,
      },
      {
        label: '关闭窗口时驻留后台',
        type: 'checkbox',
        checked: this.settings.closeToTray,
        click: (item) => this.updateSettings({ closeToTray: item.checked }),
      },
      {
        label: '立即刷新电量',
        click: () => this.callbacks.onRefreshDevices(),
      },
      { type: 'separator' },
      {
        label: '退出 Neko HUB',
        click: () => this.callbacks.onQuit(),
      },
    ];

    return Menu.buildFromTemplate(template);
  }

  private rebuildMainMenu(): void {
    if (!this.mainTray) return;
    const sig = this.computeStateSig(false);
    if (sig === this.lastMenuSig) return;
    this.lastMenuSig = sig;
    const devices = Array.from(this.latestDevices.values());
    const tip =
      devices.length > 0
        ? devices
            .map((d) =>
              d.battery
                ? `${d.name}: ${d.battery.level}%${d.battery.charging ? ' ⚡' : d.state === 'sleeping' ? ' (休眠)' : ''}`
                : `${d.name}: 已连接`
            )
            .join('\n')
        : 'Neko HUB — 正在监听外设连接';
    this.mainTray.setToolTip(tip);
    this.mainTray.setContextMenu(this.buildContextMenu());
  }

  dispose(): void {
    screen.removeListener('display-metrics-changed', this.onDisplayMetricsChanged);
    this.historyStore.flush();
    this.destroyOverlays();
    this.mainTray?.destroy();
    this.mainTray = null;
  }
}
