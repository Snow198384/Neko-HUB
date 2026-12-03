import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { BrowserWindow, app, ipcMain, nativeTheme, powerMonitor } from 'electron';
import { IPC_CHANNELS } from '../shared/ipc';
import type {
  AppearanceSettings,
  KeyboardConfigPatch,
  MouseConfigPatch,
  TraySettings,
} from '../shared/types';
import { ExtensionHost } from './extensions/ExtensionHost';
import { TaskbarStripExtension } from './extensions/TaskbarStripExtension';
import { HidManager } from './hid/HidManager';

let mainWindow: BrowserWindow | null = null;
const extensionHost = new ExtensionHost();
let hidManager: HidManager | null = null;
let trayExt: TaskbarStripExtension | null = null;
let currentAppearance: AppearanceSettings = { theme: 'system', material: 'mica' };
let interactTimer: NodeJS.Timeout | null = null;
let usbChangeTimer: NodeJS.Timeout | null = null;
let isQuitting = false;

function applyWindowMaterial(win: BrowserWindow, material: AppearanceSettings['material']): void {
  try {
    win.setBackgroundMaterial(material);
  } catch {
    try {
      win.setBackgroundMaterial('none');
    } catch {
      /* ignore */
    }
  }
}

function resolveAppIcon(): string | undefined {
  const candidates = [
    join(process.resourcesPath, 'icon.ico'),
    join(process.resourcesPath, 'icon.png'),
    join(__dirname, '../../resources/icon.ico'),
    join(__dirname, '../../resources/icon.png'),
  ];
  return candidates.find((p) => existsSync(p));
}

function createOrShowMainWindow(opts?: { fromTray?: boolean; navigateTo?: string }): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
    if (opts?.navigateTo) {
      mainWindow.webContents.send(IPC_CHANNELS.NAVIGATE_TO_PAGE, opts.navigateTo);
    }
    return;
  }

  hidManager?.setBackgroundMode(false);

  mainWindow = new BrowserWindow({
    title: 'Neko HUB',
    icon: resolveAppIcon(),
    width: 1180,
    height: 760,
    minWidth: 960,
    minHeight: 640,
    titleBarStyle: 'hidden',
    titleBarOverlay: false,
    transparent: false,
    backgroundColor: '#00000000',
    backgroundMaterial: currentAppearance.material,
    show: false,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  const markInteracting = () => {
    hidManager?.setWindowInteracting(true);
    if (interactTimer) clearTimeout(interactTimer);
    interactTimer = setTimeout(() => {
      hidManager?.setWindowInteracting(false);
    }, 450);
  };
  mainWindow.on('move', markInteracting);
  mainWindow.on('resize', markInteracting);

  // Native Win32 WM_DEVICECHANGE (0x0219) for instant USB hotplug detection
  if (process.platform === 'win32') {
    try {
      mainWindow.hookWindowMessage(0x0219, () => {
        if (usbChangeTimer) clearTimeout(usbChangeTimer);
        usbChangeTimer = setTimeout(() => {
          void hidManager?.refreshDevices();
        }, 650);
      });
    } catch {
      /* ignore if message hook unsupported */
    }
  }

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
    if (opts?.navigateTo) {
      mainWindow?.webContents.send(IPC_CHANNELS.NAVIGATE_TO_PAGE, opts.navigateTo);
    }
  });

  const query: Record<string, string> = {};
  if (opts?.fromTray) query.fromTray = '1';

  if (process.env.ELECTRON_RENDERER_URL) {
    const u = new URL(process.env.ELECTRON_RENDERER_URL);
    if (opts?.fromTray) u.searchParams.set('fromTray', '1');
    void mainWindow.loadURL(u.toString());
  } else {
    void mainWindow.loadFile(join(__dirname, '../renderer/index.html'), { query });
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
    if (!isQuitting) {
      // Renderer & GPU process destroyed -> switch HID polling to low-CPU background mode
      hidManager?.setBackgroundMode(true);
    }
  });
}

function registerIpc(): void {
  ipcMain.handle(IPC_CHANNELS.DEVICES_LIST, () => hidManager?.getCachedSummaries() ?? []);
  ipcMain.handle(IPC_CHANNELS.DEVICES_REFRESH, () => hidManager?.refreshDevices() ?? []);

  ipcMain.handle(IPC_CHANNELS.MOUSE_READ_CONFIG, (_e, deviceId: string) =>
    hidManager!.readMouseConfig(deviceId)
  );
  ipcMain.handle(IPC_CHANNELS.MOUSE_APPLY_PATCH, (_e, deviceId: string, patch: MouseConfigPatch) =>
    hidManager!.applyMousePatch(deviceId, patch)
  );

  ipcMain.handle(IPC_CHANNELS.KEYBOARD_READ_CONFIG, (_e, deviceId: string) =>
    hidManager!.readKeyboardConfig(deviceId)
  );
  ipcMain.handle(IPC_CHANNELS.KEYBOARD_APPLY_PATCH, (_e, deviceId: string, patch: KeyboardConfigPatch) =>
    hidManager!.applyKeyboardPatch(deviceId, patch)
  );

  ipcMain.handle(IPC_CHANNELS.PROTOCOLS_CATALOG, () => hidManager?.listProtocolCatalog() ?? []);
  ipcMain.handle(IPC_CHANNELS.PROTOCOLS_MODELS, () => hidManager?.listSupportedDevices() ?? []);
  ipcMain.handle(IPC_CHANNELS.HID_SCAN_RAW, () => hidManager?.scanRawHidDevices() ?? []);

  ipcMain.handle(IPC_CHANNELS.WINDOW_MINIMIZE, () => mainWindow?.minimize());
  ipcMain.handle(IPC_CHANNELS.WINDOW_MAXIMIZE, () => {
    if (!mainWindow) return;
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
  });
  ipcMain.handle(IPC_CHANNELS.WINDOW_CLOSE, () => {
    if (!mainWindow) return;
    if (trayExt?.getSettings().closeToTray) {
      // Destroy BrowserWindow completely so Chromium renderer memory is freed while tray stays alive
      mainWindow.destroy();
    } else {
      isQuitting = true;
      app.quit();
    }
  });
  ipcMain.handle(IPC_CHANNELS.WINDOW_IS_MAXIMIZED, () => mainWindow?.isMaximized() ?? false);

  ipcMain.handle(IPC_CHANNELS.APPEARANCE_GET, () => currentAppearance);
  ipcMain.handle(IPC_CHANNELS.APPEARANCE_SET, (_e, settings: AppearanceSettings) => {
    currentAppearance = settings;
    nativeTheme.themeSource = settings.theme;
    if (mainWindow && !mainWindow.isDestroyed()) {
      applyWindowMaterial(mainWindow, settings.material);
    }
    return { actualDark: nativeTheme.shouldUseDarkColors };
  });

  ipcMain.handle(IPC_CHANNELS.TRAY_GET_SETTINGS, () => trayExt?.getSettings());
  ipcMain.handle(IPC_CHANNELS.TRAY_UPDATE_SETTINGS, (_e, patch: Partial<TraySettings>) =>
    trayExt?.updateSettings(patch)
  );
  ipcMain.handle(IPC_CHANNELS.TRAY_TOGGLE_DEVICE_VISIBLE, (_e, deviceId: string) =>
    trayExt?.toggleDeviceVisibleOnStrip(deviceId)
  );

  ipcMain.handle(IPC_CHANNELS.STRIP_GET_STATE, () => trayExt?.getStripState());
  ipcMain.on(IPC_CHANNELS.STRIP_REPORT_WIDTH, (_e, width: number) =>
    trayExt?.reportStripWidth(width)
  );
  ipcMain.on(IPC_CHANNELS.STRIP_HOVER_ENTER, (_e, deviceId: string, anchorX: number, anchorW: number) =>
    trayExt?.handleStripHoverEnter(deviceId, anchorX, anchorW)
  );
  ipcMain.on(IPC_CHANNELS.STRIP_HOVER_LEAVE, () => trayExt?.handleStripHoverLeave());
  ipcMain.on(IPC_CHANNELS.STRIP_OPEN_DEVICE, (_e, deviceId: string) =>
    createOrShowMainWindow({ fromTray: true, navigateTo: deviceId })
  );
  ipcMain.on(IPC_CHANNELS.STRIP_CONTEXT_MENU, (_e, deviceId?: string) =>
    trayExt?.popupContextMenu(deviceId)
  );
  ipcMain.on(IPC_CHANNELS.HOVER_CARD_MOUSE, (_e, inside: boolean) =>
    trayExt?.handleHoverCardMouse(inside)
  );
  ipcMain.handle(IPC_CHANNELS.BATTERY_GET_TELEMETRY, (_e, deviceId: string) =>
    trayExt?.getBatteryTelemetry(deviceId)
  );

  ipcMain.handle(IPC_CHANNELS.EXTENSIONS_LIST, () => extensionHost.listDescriptors());

  nativeTheme.on('updated', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(
        IPC_CHANNELS.APPEARANCE_SYSTEM_DARK,
        nativeTheme.shouldUseDarkColors
      );
    }
    void trayExt?.syncTaskbarTheme(true);
  });
}

app.setName('Neko HUB');

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    createOrShowMainWindow({ fromTray: true });
  });

  app.whenReady().then(() => {
    trayExt = new TaskbarStripExtension({
      onOpenMain: (navigateTo) => createOrShowMainWindow({ fromTray: true, navigateTo }),
      onRefreshDevices: () => void hidManager?.refreshDevices(),
      onQuit: () => {
        isQuitting = true;
        app.quit();
      },
      onSettingsChanged: (settings) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send(IPC_CHANNELS.TRAY_SETTINGS_UPDATED, settings);
        }
      },
      onStripActiveChanged: (active) => {
        hidManager?.setStripActive(active);
      },
    });
    extensionHost.registerTrayExtension(trayExt);

    hidManager = new HidManager(extensionHost, (devices) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send(IPC_CHANNELS.DEVICES_UPDATED, devices);
      }
    });

    registerIpc();
    trayExt.init();
    hidManager.setStripActive(trayExt.isStripActive());
    createOrShowMainWindow();
    hidManager.start();

    powerMonitor.on('suspend', () => {
      hidManager?.pausePolling();
      trayExt?.setPowerPaused(true);
    });
    powerMonitor.on('resume', () => {
      trayExt?.setPowerPaused(false);
      setTimeout(() => hidManager?.resumePolling(), 1500);
    });
    powerMonitor.on('lock-screen', () => {
      trayExt?.setPowerPaused(true);
    });
    powerMonitor.on('unlock-screen', () => {
      trayExt?.setPowerPaused(false);
    });

    app.on('activate', () => {
      createOrShowMainWindow({ fromTray: true });
    });
  });
}

app.on('before-quit', () => {
  isQuitting = true;
  hidManager?.stop();
  trayExt?.dispose();
});

// Prevent app exit when mainWindow is destroyed for low-memory tray驻留
app.on('window-all-closed', () => {
  if (isQuitting || !trayExt?.getSettings().closeToTray) {
    app.quit();
  }
});
