import type { ExtensionDescriptor } from './extensions';
import type {
  AppearanceSettings,
  DeviceBatteryTelemetry,
  HoverCardPayload,
  KeyboardConfig,
  KeyboardConfigPatch,
  LogicalDeviceSummary,
  MouseConfig,
  MouseConfigPatch,
  ProtocolCatalogEntry,
  RawHidDeviceInfo,
  SupportedDeviceEntry,
  TaskbarStripState,
  TraySettings,
} from './types';

export const IPC_CHANNELS = {
  DEVICES_LIST: 'devices:list',
  DEVICES_REFRESH: 'devices:refresh',
  DEVICES_UPDATED: 'devices:updated',

  MOUSE_READ_CONFIG: 'mouse:readConfig',
  MOUSE_APPLY_PATCH: 'mouse:applyPatch',

  KEYBOARD_READ_CONFIG: 'keyboard:readConfig',
  KEYBOARD_APPLY_PATCH: 'keyboard:applyPatch',

  PROTOCOLS_CATALOG: 'protocols:catalog',
  PROTOCOLS_MODELS: 'protocols:models',
  HID_SCAN_RAW: 'hid:scanRaw',

  WINDOW_MINIMIZE: 'window:minimize',
  WINDOW_MAXIMIZE: 'window:maximize',
  WINDOW_CLOSE: 'window:close',
  WINDOW_IS_MAXIMIZED: 'window:isMaximized',

  APPEARANCE_GET: 'appearance:get',
  APPEARANCE_SET: 'appearance:set',
  APPEARANCE_SYSTEM_DARK: 'appearance:systemDark',

  TRAY_GET_SETTINGS: 'tray:getSettings',
  TRAY_UPDATE_SETTINGS: 'tray:updateSettings',
  TRAY_TOGGLE_DEVICE_VISIBLE: 'tray:toggleDeviceVisible',
  TRAY_SETTINGS_UPDATED: 'tray:settingsUpdated',
  NAVIGATE_TO_PAGE: 'app:navigateToPage',

  STRIP_GET_STATE: 'strip:getState',
  STRIP_STATE_UPDATED: 'strip:stateUpdated',
  STRIP_REPORT_WIDTH: 'strip:reportWidth',
  STRIP_HOVER_ENTER: 'strip:hoverEnter',
  STRIP_HOVER_LEAVE: 'strip:hoverLeave',
  STRIP_OPEN_DEVICE: 'strip:openDevice',
  STRIP_CONTEXT_MENU: 'strip:contextMenu',
  HOVER_CARD_DATA: 'hoverCard:data',
  HOVER_CARD_MOUSE: 'hoverCard:mouse',
  BATTERY_GET_TELEMETRY: 'battery:getTelemetry',

  EXTENSIONS_LIST: 'extensions:list',
} as const;

export interface UniDriveApi {
  listDevices(): Promise<LogicalDeviceSummary[]>;
  refreshDevices(): Promise<LogicalDeviceSummary[]>;
  onDevicesUpdated(cb: (devices: LogicalDeviceSummary[]) => void): () => void;

  readMouseConfig(deviceId: string): Promise<MouseConfig>;
  applyMousePatch(deviceId: string, patch: MouseConfigPatch): Promise<MouseConfig>;

  readKeyboardConfig(deviceId: string): Promise<KeyboardConfig>;
  applyKeyboardPatch(deviceId: string, patch: KeyboardConfigPatch): Promise<KeyboardConfig>;

  listProtocolCatalog(): Promise<ProtocolCatalogEntry[]>;
  listSupportedDevices(): Promise<SupportedDeviceEntry[]>;
  scanRawHidDevices(): Promise<RawHidDeviceInfo[]>;

  minimizeWindow(): Promise<void>;
  maximizeWindow(): Promise<void>;
  closeWindow(): Promise<void>;
  isWindowMaximized(): Promise<boolean>;

  getAppearance(): Promise<AppearanceSettings>;
  setAppearance(settings: AppearanceSettings): Promise<{ actualDark: boolean }>;
  onSystemThemeChanged(cb: (isDark: boolean) => void): () => void;

  getTraySettings(): Promise<TraySettings>;
  updateTraySettings(patch: Partial<TraySettings>): Promise<TraySettings>;
  toggleDeviceVisibleOnStrip(deviceId: string): Promise<TraySettings>;
  onTraySettingsUpdated(cb: (settings: TraySettings) => void): () => void;
  onNavigateToPage(cb: (page: string) => void): () => void;

  getStripState(): Promise<TaskbarStripState>;
  onStripStateUpdated(cb: (state: TaskbarStripState) => void): () => void;
  reportStripWidth(width: number): void;
  stripHoverEnter(deviceId: string, anchorX: number, anchorW: number): void;
  stripHoverLeave(): void;
  stripOpenDevice(deviceId: string): void;
  stripContextMenu(deviceId?: string): void;
  onHoverCardData(cb: (payload: HoverCardPayload) => void): () => void;
  reportHoverCardMouse(inside: boolean): void;
  getBatteryTelemetry(deviceId: string): Promise<DeviceBatteryTelemetry>;

  listExtensions(): Promise<ExtensionDescriptor[]>;
}
