import type { ExtensionDescriptor } from './extensions';
import type {
  AppearanceSettings,
  KeyboardConfig,
  KeyboardConfigPatch,
  LogicalDeviceSummary,
  MouseConfig,
  MouseConfigPatch,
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

  WINDOW_MINIMIZE: 'window:minimize',
  WINDOW_MAXIMIZE: 'window:maximize',
  WINDOW_CLOSE: 'window:close',
  WINDOW_IS_MAXIMIZED: 'window:isMaximized',

  APPEARANCE_GET: 'appearance:get',
  APPEARANCE_SET: 'appearance:set',
  APPEARANCE_SYSTEM_DARK: 'appearance:systemDark',

  TRAY_GET_SETTINGS: 'tray:getSettings',
  TRAY_UPDATE_SETTINGS: 'tray:updateSettings',
  TRAY_TOGGLE_PIN: 'tray:togglePin',
  TRAY_SETTINGS_UPDATED: 'tray:settingsUpdated',
  NAVIGATE_TO_PAGE: 'app:navigateToPage',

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

  minimizeWindow(): Promise<void>;
  maximizeWindow(): Promise<void>;
  closeWindow(): Promise<void>;
  isWindowMaximized(): Promise<boolean>;

  getAppearance(): Promise<AppearanceSettings>;
  setAppearance(settings: AppearanceSettings): Promise<{ actualDark: boolean }>;
  onSystemThemeChanged(cb: (isDark: boolean) => void): () => void;

  getTraySettings(): Promise<TraySettings>;
  updateTraySettings(patch: Partial<TraySettings>): Promise<TraySettings>;
  togglePinDevice(deviceId: string): Promise<TraySettings>;
  onTraySettingsUpdated(cb: (settings: TraySettings) => void): () => void;
  onNavigateToPage(cb: (page: string) => void): () => void;

  listExtensions(): Promise<ExtensionDescriptor[]>;
}
