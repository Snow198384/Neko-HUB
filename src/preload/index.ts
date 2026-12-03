import { contextBridge, ipcRenderer } from 'electron';
import { IPC_CHANNELS, type UniDriveApi } from '../shared/ipc';
import type {
  AppearanceSettings,
  KeyboardConfigPatch,
  LogicalDeviceSummary,
  MouseConfigPatch,
  TraySettings,
} from '../shared/types';

const api: UniDriveApi = {
  listDevices: () => ipcRenderer.invoke(IPC_CHANNELS.DEVICES_LIST),
  refreshDevices: () => ipcRenderer.invoke(IPC_CHANNELS.DEVICES_REFRESH),
  onDevicesUpdated: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, devices: LogicalDeviceSummary[]) => cb(devices);
    ipcRenderer.on(IPC_CHANNELS.DEVICES_UPDATED, handler);
    return () => ipcRenderer.removeListener(IPC_CHANNELS.DEVICES_UPDATED, handler);
  },

  readMouseConfig: (deviceId) => ipcRenderer.invoke(IPC_CHANNELS.MOUSE_READ_CONFIG, deviceId),
  applyMousePatch: (deviceId, patch: MouseConfigPatch) =>
    ipcRenderer.invoke(IPC_CHANNELS.MOUSE_APPLY_PATCH, deviceId, patch),

  readKeyboardConfig: (deviceId) => ipcRenderer.invoke(IPC_CHANNELS.KEYBOARD_READ_CONFIG, deviceId),
  applyKeyboardPatch: (deviceId, patch: KeyboardConfigPatch) =>
    ipcRenderer.invoke(IPC_CHANNELS.KEYBOARD_APPLY_PATCH, deviceId, patch),

  minimizeWindow: () => ipcRenderer.invoke(IPC_CHANNELS.WINDOW_MINIMIZE),
  maximizeWindow: () => ipcRenderer.invoke(IPC_CHANNELS.WINDOW_MAXIMIZE),
  closeWindow: () => ipcRenderer.invoke(IPC_CHANNELS.WINDOW_CLOSE),
  isWindowMaximized: () => ipcRenderer.invoke(IPC_CHANNELS.WINDOW_IS_MAXIMIZED),

  getAppearance: () => ipcRenderer.invoke(IPC_CHANNELS.APPEARANCE_GET),
  setAppearance: (settings: AppearanceSettings) => ipcRenderer.invoke(IPC_CHANNELS.APPEARANCE_SET, settings),
  onSystemThemeChanged: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, isDark: boolean) => cb(isDark);
    ipcRenderer.on(IPC_CHANNELS.APPEARANCE_SYSTEM_DARK, handler);
    return () => ipcRenderer.removeListener(IPC_CHANNELS.APPEARANCE_SYSTEM_DARK, handler);
  },

  getTraySettings: () => ipcRenderer.invoke(IPC_CHANNELS.TRAY_GET_SETTINGS),
  updateTraySettings: (patch: Partial<TraySettings>) =>
    ipcRenderer.invoke(IPC_CHANNELS.TRAY_UPDATE_SETTINGS, patch),
  togglePinDevice: (deviceId: string) => ipcRenderer.invoke(IPC_CHANNELS.TRAY_TOGGLE_PIN, deviceId),
  onTraySettingsUpdated: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, settings: TraySettings) => cb(settings);
    ipcRenderer.on(IPC_CHANNELS.TRAY_SETTINGS_UPDATED, handler);
    return () => ipcRenderer.removeListener(IPC_CHANNELS.TRAY_SETTINGS_UPDATED, handler);
  },
  onNavigateToPage: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, page: string) => cb(page);
    ipcRenderer.on(IPC_CHANNELS.NAVIGATE_TO_PAGE, handler);
    return () => ipcRenderer.removeListener(IPC_CHANNELS.NAVIGATE_TO_PAGE, handler);
  },

  listExtensions: () => ipcRenderer.invoke(IPC_CHANNELS.EXTENSIONS_LIST),
};

contextBridge.exposeInMainWorld('unidrive', api);
