export type DeviceKind = 'mouse' | 'keyboard';

export type ConnectionMode = 'wired' | 'dongle24g';

export type DeviceOnlineState = 'online' | 'sleeping' | 'disconnected';

export interface BatteryInfo {
  level: number; // 0-100
  charging: boolean;
  cached?: boolean; // true when device is sleeping and level comes from dongle cache
}

export interface DeviceCapabilities {
  hasBattery: boolean;
  hasRgb: boolean;
  hasFnLayer: boolean;
  hasDpiStages: boolean;
  hasSensorTuning: boolean;
  supportsWiredAnd24gMerge: boolean;
  hasButtonRemap?: boolean;
  hasPollingRate?: boolean;
  hasSleepTimer?: boolean;
  hasKeyRemap?: boolean;
  hasPerformanceTuning?: boolean;
}

export interface LogicalDeviceSummary {
  id: string; // e.g. 'dareu-a950' | 'vxe-v87' | 'logitech-c547'
  name: string;
  brand: string;
  model: string;
  protocolId: string;
  protocolName: string;
  kind: DeviceKind;
  state: DeviceOnlineState;
  activeMode: ConnectionMode;
  availableModes: ConnectionMode[];
  battery: BatteryInfo | null;
  firmwareVersion: string;
  capabilities: DeviceCapabilities;
  /** Short summary shown on Home card */
  highlights: string[];
}

// ==========================================
// 达尔优 A950 鼠标配置模型
// ==========================================

export type MouseButtonActionType =
  | 'mouse_button'
  | 'dpi_cycle'
  | 'dpi_up'
  | 'dpi_down'
  | 'double_click'
  | 'keyboard_key'
  | 'media'
  | 'disabled';

export interface MouseButtonBinding {
  keyId: number; // 1..6
  label: string; // 左键, 右键, 中键, 后退, 前进, DPI键
  actionType: MouseButtonActionType;
  /** mouse_button: 1=Left,2=Right,3=Middle,4=Back,5=Forward; keyboard_key: HID usage; media: preset code */
  param: number;
  /** Optional modifier bitmask for keyboard_key */
  modifiers?: number;
}

export interface DpiStage {
  index: number; // 1..5
  value: number; // 100..12000 (step 50)
  color: string; // UI preview color
}

export interface MouseConfig {
  deviceId: string;
  protocolName: string;
  firmwareVersion: string;
  battery: BatteryInfo;
  state: DeviceOnlineState;
  activeProfile: number;
  pollingRate: number;
  supportedPollingRates: number[];
  dpiRange: { min: number; max: number; step: number };
  capabilities: DeviceCapabilities;
  stageCount: number;
  activeStage: number; // 1-based
  dpiStages: DpiStage[];
  buttons: MouseButtonBinding[];
  sensor: {
    lodMm: 1 | 2;
    debounceMs: number; // 0..20
    motionSync: boolean;
    angleSnapping: boolean;
    rippleControl: boolean;
  };
  sleepSeconds: number; // 0 = never, or 60..1800
}

export type MouseConfigPatch =
  | { type: 'pollingRate'; value: number }
  | { type: 'activeStage'; value: number }
  | { type: 'dpiStage'; stageIndex: number; value: number }
  | { type: 'button'; binding: MouseButtonBinding }
  | { type: 'sensor'; key: keyof MouseConfig['sensor']; value: number | boolean }
  | { type: 'sleepSeconds'; value: number };

// ==========================================
// VXE V87 键盘配置模型
// ==========================================

export interface KeyCapLayoutItem {
  index: number; // Matrix index (0..127)
  name: string;
  code: string;
  left: number; // px from official layout
  top: number;
  width: number;
  height: number;
  isFnDisable?: boolean;
  defaultValue: [number, number, number];
  defaultFnValue: [number, number, number];
}

export interface KeyBindingValue {
  index: number;
  /** Raw 3-byte VGN/Weisheng code: [type, modifierOrSub, keyCode] */
  value: [number, number, number];
}

export interface KeyboardLightModeInfo {
  value: number;
  name: string;
  disableSpeed?: boolean;
  disableDirection?: boolean;
  disableColor?: boolean;
  disableChroma?: boolean;
}

export interface KeyboardLightingConfig {
  enabled: boolean;
  mode: number; // 1..20
  luminance: number; // 0..4
  speed: number; // 0..4 (UI: 0 slowest .. 4 fastest)
  direction: boolean; // true = forward/right, false = reverse/left
  chroma: boolean; // rainbow/colorful mode
  color: string; // #RRGGBB
}

export interface KeyboardPerformanceConfig {
  pollingRate: 1000 | 500 | 250 | 125;
  osMode: 'win' | 'mac';
  lockWin: boolean;
  wasdSwap: boolean;
  sixKeyRollover: boolean; // false = NKRO, true = 6KRO
  lowLatency: boolean; // scanKeyDelay
  sleepIndex: number; // 0=关闭, 1=1min, 2=3min, 3=5min, 4=10min, 5=30min
}

export interface KeyboardConfig {
  deviceId: string;
  protocolName: string;
  firmwareVersion: string;
  battery: BatteryInfo;
  capabilities: DeviceCapabilities;
  lightModes: KeyboardLightModeInfo[];
  luminanceMax: number;
  speedMax: number;
  viaMeta?: {
    protocolVersion: string;
    layerCount: number;
    rgbChannel: 'rgb_matrix' | 'rgblight' | 'none';
  };
  lighting: KeyboardLightingConfig;
  performance: KeyboardPerformanceConfig;
  layout: KeyCapLayoutItem[];
  defaultKeys: [number, number, number][];
  fnKeys: [number, number, number][];
}

export type KeyboardConfigPatch =
  | { type: 'lighting'; value: Partial<KeyboardLightingConfig> }
  | { type: 'performance'; value: Partial<KeyboardPerformanceConfig> }
  | { type: 'key'; layer: 'default' | 'fn'; keyIndex: number; value: [number, number, number] };

// ==========================================
// 外观与系统设置
// ==========================================

export type ThemeMode = 'system' | 'light' | 'dark';
export type GlassMaterial = 'mica' | 'tabbed' | 'acrylic' | 'none';

export interface AppearanceSettings {
  theme: ThemeMode;
  material: GlassMaterial;
}

export type TaskbarStripStyle = 'standard' | 'rings';

export interface TraySettings {
  closeToTray: boolean;
  showTaskbarStrip: boolean;
  stripStyle: TaskbarStripStyle;
  showHoverCard: boolean;
  colorByLevel: boolean;
  lowBatteryThreshold: number; // 10 | 15 | 20 | 30
  lowBatteryNotify: boolean;
  stripOffsetX: number; // px fine-tune offset from TrayNotifyWnd left edge
  hiddenDeviceIds: string[];
}

export const DEFAULT_TRAY_SETTINGS: TraySettings = {
  closeToTray: true,
  showTaskbarStrip: false,
  stripStyle: 'standard',
  showHoverCard: true,
  colorByLevel: false,
  lowBatteryThreshold: 15,
  lowBatteryNotify: true,
  stripOffsetX: 12,
  hiddenDeviceIds: [],
};

export interface BatteryHistoryPoint {
  ts: number;
  level: number;
  charging: boolean;
}

export interface DeviceBatteryTelemetry {
  deviceId: string;
  points: BatteryHistoryPoint[];
  estimatedHoursLeft: number | null;
}

export interface TaskbarStripState {
  devices: LogicalDeviceSummary[];
  settings: TraySettings;
  lightTaskbar: boolean;
}

export interface HoverCardPayload {
  device: LogicalDeviceSummary;
  telemetry: DeviceBatteryTelemetry;
  settings: TraySettings;
  lightTaskbar: boolean;
}

// ==========================================
// 协议目录与 HID 硬件诊断
// ==========================================

export interface ProtocolCatalogEntry {
  id: string;
  name: string;
  kind: 'mouse' | 'keyboard' | 'both';
  transport: string;
  status: 'verified-hw' | 'protocol-ready';
  brands: string[];
  sampleModels: string[];
  features: string[];
  matchSummary: string;
  sourceRef: string;
}

export interface RawHidDeviceInfo {
  vendorId: number;
  productId: number;
  manufacturer: string;
  product: string;
  usagePage: number;
  usage: number;
  matchedProtocolId: string | null;
  matchedDeviceName: string | null;
}

export interface SupportedDeviceEntry {
  id: string;
  brand: string;
  model: string;
  kind: DeviceKind;
  protocolId: string;
  protocolName: string;
  vidPid: string;
  capabilityTier: 'full-rw' | 'telemetry-only';
  verificationStatus: 'verified-hw' | 'protocol-tested';
}
