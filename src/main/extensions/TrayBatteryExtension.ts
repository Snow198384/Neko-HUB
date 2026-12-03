import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Menu, Notification, Tray, app, nativeImage, nativeTheme } from 'electron';
import type { ITrayExtension } from '../../shared/extensions';
import type { LogicalDeviceSummary, TraySettings } from '../../shared/types';
import { createBatteryTrayIcon } from './trayBitmap';

const DEFAULT_TRAY_SETTINGS: TraySettings = {
  closeToTray: true,
  pinnedDeviceIds: [],
  iconStyle: 'number',
  lowBatteryNotify: true,
};

interface PinnedTrayEntry {
  tray: Tray;
  lastSig: string;
}

export class TrayBatteryExtension implements ITrayExtension {
  readonly id = 'tray-battery-monitor';

  private mainTray: Tray | null = null;
  private pinnedTrays = new Map<string, PinnedTrayEntry>();
  private latestDevices = new Map<string, LogicalDeviceSummary>();
  private notifiedLow = new Set<string>();
  private settings: TraySettings;
  private readonly settingsPath: string;

  constructor(
    private readonly callbacks: {
      onOpenMain: (navigateToPage?: string) => void;
      onRefreshDevices: () => void;
      onQuit: () => void;
      onSettingsChanged: (settings: TraySettings) => void;
    }
  ) {
    this.settingsPath = join(app.getPath('userData'), 'nekohub-tray.json');
    this.settings = this.loadSettings();
  }

  private loadSettings(): TraySettings {
    try {
      if (existsSync(this.settingsPath)) {
        const raw = JSON.parse(readFileSync(this.settingsPath, 'utf8')) as Partial<TraySettings>;
        return {
          closeToTray: raw.closeToTray ?? DEFAULT_TRAY_SETTINGS.closeToTray,
          pinnedDeviceIds: Array.isArray(raw.pinnedDeviceIds) ? raw.pinnedDeviceIds : [],
          iconStyle: raw.iconStyle === 'ring' ? 'ring' : 'number',
          lowBatteryNotify: raw.lowBatteryNotify ?? DEFAULT_TRAY_SETTINGS.lowBatteryNotify,
        };
      }
    } catch {
      /* ignore corrupt config */
    }
    return { ...DEFAULT_TRAY_SETTINGS };
  }

  private saveSettings(): void {
    try {
      writeFileSync(this.settingsPath, JSON.stringify(this.settings, null, 2), 'utf8');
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
    return createBatteryTrayIcon({
      level: 100,
      charging: false,
      sleeping: false,
      style: 'ring',
      darkTaskbar: nativeTheme.shouldUseDarkColors,
    });
  }

  init(): void {
    if (!this.mainTray) {
      this.mainTray = new Tray(this.resolveMainIcon());
      this.mainTray.setToolTip('Neko HUB — 外设电量监控');
      this.mainTray.on('click', () => this.callbacks.onOpenMain());
      this.mainTray.on('double-click', () => this.callbacks.onOpenMain());
      this.rebuildMainMenu();
    }
    this.syncPinnedTrays();
  }

  getSettings(): TraySettings {
    return { ...this.settings, pinnedDeviceIds: [...this.settings.pinnedDeviceIds] };
  }

  updateSettings(patch: Partial<TraySettings>): TraySettings {
    this.settings = {
      ...this.settings,
      ...patch,
      pinnedDeviceIds: patch.pinnedDeviceIds ?? this.settings.pinnedDeviceIds,
    };
    this.saveSettings();
    this.syncPinnedTrays(true);
    this.rebuildMainMenu();
    this.callbacks.onSettingsChanged(this.getSettings());
    return this.getSettings();
  }

  togglePinDevice(deviceId: string): TraySettings {
    const exists = this.settings.pinnedDeviceIds.includes(deviceId);
    const next = exists
      ? this.settings.pinnedDeviceIds.filter((id) => id !== deviceId)
      : [...this.settings.pinnedDeviceIds, deviceId];
    return this.updateSettings({ pinnedDeviceIds: next });
  }

  onDeviceUpdated(summary: LogicalDeviceSummary): void {
    this.latestDevices.set(summary.id, summary);
    if (summary.battery && (summary.battery.charging || summary.battery.level >= 25)) {
      this.notifiedLow.delete(summary.id);
    }
    this.refreshAllTrays();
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
      /* ignore notification failure */
    }
  }

  refreshAllTrays(forceRedraw = false): void {
    this.rebuildMainMenu();
    this.syncPinnedTrays(forceRedraw);
  }

  private buildContextMenu(focusDeviceId?: string): Menu {
    const devices = Array.from(this.latestDevices.values());
    const deviceItems: Electron.MenuItemConstructorOptions[] =
      devices.length > 0
        ? devices.map((d) => {
            const pinned = this.settings.pinnedDeviceIds.includes(d.id);
            const batText = d.battery
              ? `${d.battery.level}%${d.battery.charging ? ' ⚡' : d.state === 'sleeping' ? ' (休眠)' : ''}`
              : '未知';
            return {
              label: `${pinned ? '📌 ' : ''}${d.name}  —  ${batText}`,
              sublabel: pinned ? '点击取消固定到任务栏' : '点击固定到任务栏',
              click: () => this.togglePinDevice(d.id),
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
        label: '任务栏电量样式',
        submenu: [
          {
            label: '极简高清数字 (Octans 风)',
            type: 'radio',
            checked: this.settings.iconStyle === 'number',
            click: () => this.updateSettings({ iconStyle: 'number' }),
          },
          {
            label: 'Neko 迷你圆环',
            type: 'radio',
            checked: this.settings.iconStyle === 'ring',
            click: () => this.updateSettings({ iconStyle: 'ring' }),
          },
        ],
      },
      {
        label: '关闭窗口时驻留托盘',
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

  private syncPinnedTrays(forceRedraw = false): void {
    const dark = nativeTheme.shouldUseDarkColors;
    const wanted = new Set(
      this.settings.pinnedDeviceIds.filter((id) => {
        const d = this.latestDevices.get(id);
        return Boolean(d && d.battery);
      })
    );

    // Destroy unpinned or disconnected trays
    for (const [id, entry] of this.pinnedTrays) {
      if (!wanted.has(id)) {
        entry.tray.destroy();
        this.pinnedTrays.delete(id);
      }
    }

    // Create or update pinned device trays
    for (const id of wanted) {
      const dev = this.latestDevices.get(id)!;
      const bat = dev.battery!;
      const sleeping = dev.state === 'sleeping';
      const sig = `${bat.level}|${bat.charging}|${sleeping}|${this.settings.iconStyle}|${dark}`;

      let entry = this.pinnedTrays.get(id);
      if (!entry) {
        const icon = createBatteryTrayIcon({
          level: bat.level,
          charging: bat.charging,
          sleeping,
          style: this.settings.iconStyle,
          darkTaskbar: dark,
        });
        const tray = new Tray(icon);
        tray.on('click', () => this.callbacks.onOpenMain(id));
        tray.on('double-click', () => this.callbacks.onOpenMain(id));
        entry = { tray, lastSig: sig };
        this.pinnedTrays.set(id, entry);
      } else if (forceRedraw || entry.lastSig !== sig) {
        const icon = createBatteryTrayIcon({
          level: bat.level,
          charging: bat.charging,
          sleeping,
          style: this.settings.iconStyle,
          darkTaskbar: dark,
        });
        entry.tray.setImage(icon);
        entry.lastSig = sig;
      }

      const statusStr = bat.charging ? '充电中 ⚡' : sleeping ? '无线休眠 (缓存)' : '实时电量';
      entry.tray.setToolTip(`${dev.name}：${bat.level}% (${statusStr})`);
      entry.tray.setContextMenu(this.buildContextMenu(id));
    }
  }

  dispose(): void {
    this.mainTray?.destroy();
    this.mainTray = null;
    for (const entry of this.pinnedTrays.values()) {
      entry.tray.destroy();
    }
    this.pinnedTrays.clear();
  }
}
