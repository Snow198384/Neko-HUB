import { contextBridge, ipcRenderer } from 'electron';
import { IPC_CHANNELS, type UniDriveApi } from '../shared/ipc';
import type {
  AppearanceSettings,
  HoverCardPayload,
  KeyboardConfigPatch,
  LogicalDeviceSummary,
  MouseConfigPatch,
  TaskbarStripState,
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

  listProtocolCatalog: () => ipcRenderer.invoke(IPC_CHANNELS.PROTOCOLS_CATALOG),
  listSupportedDevices: () => ipcRenderer.invoke(IPC_CHANNELS.PROTOCOLS_MODELS),
  scanRawHidDevices: () => ipcRenderer.invoke(IPC_CHANNELS.HID_SCAN_RAW),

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
  toggleDeviceVisibleOnStrip: (deviceId: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.TRAY_TOGGLE_DEVICE_VISIBLE, deviceId),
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

  getStripState: () => ipcRenderer.invoke(IPC_CHANNELS.STRIP_GET_STATE),
  onStripStateUpdated: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, state: TaskbarStripState) => cb(state);
    ipcRenderer.on(IPC_CHANNELS.STRIP_STATE_UPDATED, handler);
    return () => ipcRenderer.removeListener(IPC_CHANNELS.STRIP_STATE_UPDATED, handler);
  },
  reportStripWidth: (width: number) => ipcRenderer.send(IPC_CHANNELS.STRIP_REPORT_WIDTH, width),
  stripHoverEnter: (deviceId: string, anchorX: number, anchorW: number) =>
    ipcRenderer.send(IPC_CHANNELS.STRIP_HOVER_ENTER, deviceId, anchorX, anchorW),
  stripHoverLeave: () => ipcRenderer.send(IPC_CHANNELS.STRIP_HOVER_LEAVE),
  stripOpenDevice: (deviceId: string) => ipcRenderer.send(IPC_CHANNELS.STRIP_OPEN_DEVICE, deviceId),
  stripContextMenu: (deviceId?: string) => ipcRenderer.send(IPC_CHANNELS.STRIP_CONTEXT_MENU, deviceId),
  onHoverCardData: (cb) => {
    const handler = (_e: Electron.IpcRendererEvent, payload: HoverCardPayload) => cb(payload);
    ipcRenderer.on(IPC_CHANNELS.HOVER_CARD_DATA, handler);
    return () => ipcRenderer.removeListener(IPC_CHANNELS.HOVER_CARD_DATA, handler);
  },
  reportHoverCardMouse: (inside: boolean) => ipcRenderer.send(IPC_CHANNELS.HOVER_CARD_MOUSE, inside),
  getBatteryTelemetry: (deviceId: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.BATTERY_GET_TELEMETRY, deviceId),

  listExtensions: () => ipcRenderer.invoke(IPC_CHANNELS.EXTENSIONS_LIST),
};

contextBridge.exposeInMainWorld('unidrive', api);
