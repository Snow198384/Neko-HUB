import { create } from 'zustand';
import type { ExtensionDescriptor } from '../../shared/extensions';
import {
  type AppearanceSettings,
  DEFAULT_TRAY_SETTINGS,
  type KeyboardConfig,
  type KeyboardConfigPatch,
  type LogicalDeviceSummary,
  type MouseConfig,
  type MouseConfigPatch,
  type ProtocolCatalogEntry,
  type RawHidDeviceInfo,
  type SupportedDeviceEntry,
  type TraySettings,
} from '../../shared/types';

export type ActivePage = string;

const APPEARANCE_STORAGE_KEY = 'nekohub.appearance';
const LEGACY_APPEARANCE_STORAGE_KEY = 'unidrive.appearance';
const INTRO_STORAGE_KEY = 'nekohub.introEnabled';

function loadSavedIntroEnabled(): boolean {
  try {
    const raw = localStorage.getItem(INTRO_STORAGE_KEY);
    if (raw !== null) return raw === 'true';
  } catch {
    /* ignore */
  }
  return true;
}

function loadSavedAppearance(): AppearanceSettings {
  try {
    const raw =
      localStorage.getItem(APPEARANCE_STORAGE_KEY) ??
      localStorage.getItem(LEGACY_APPEARANCE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AppearanceSettings>;
      return {
        theme: parsed.theme ?? 'system',
        material: parsed.material ?? 'mica',
      };
    }
  } catch {
    /* ignore */
  }
  return { theme: 'system', material: 'mica' };
}

interface AppState {
  activePage: ActivePage;
  devices: LogicalDeviceSummary[];
  mouseConfigs: Record<string, MouseConfig>;
  keyboardConfigs: Record<string, KeyboardConfig>;
  protocolCatalog: ProtocolCatalogEntry[];
  supportedDevices: SupportedDeviceEntry[];
  rawHidDevices: RawHidDeviceInfo[];
  scanningRawHid: boolean;
  extensions: ExtensionDescriptor[];
  loadingConfig: boolean;
  loadingDeviceId: string | null;
  scanningDevices: boolean;
  savingConfig: boolean;
  toast: { id: number; kind: 'info' | 'error'; message: string } | null;
  appearance: AppearanceSettings;
  traySettings: TraySettings;
  isDark: boolean;
  introEnabled: boolean;
  showIntro: boolean;
  introPlayKey: number;

  setActivePage: (page: ActivePage) => void;
  setDevices: (devices: LogicalDeviceSummary[]) => void;
  setTraySettings: (settings: TraySettings) => void;
  updateTraySettings: (patch: Partial<TraySettings>) => Promise<void>;
  toggleDeviceVisibleOnStrip: (deviceId: string) => Promise<void>;
  showToast: (message: string, kind?: 'info' | 'error') => void;
  clearToast: () => void;
  setIntroEnabled: (enabled: boolean) => void;
  replayIntro: () => void;
  finishIntro: () => void;

  initApp: () => Promise<void>;
  refreshDevices: () => Promise<void>;
  loadMouseConfig: (deviceId: string) => Promise<void>;
  patchMouse: (deviceId: string, patch: MouseConfigPatch) => Promise<void>;
  loadKeyboardConfig: (deviceId: string) => Promise<void>;
  patchKeyboard: (deviceId: string, patch: KeyboardConfigPatch) => Promise<void>;
  loadProtocolCatalog: () => Promise<void>;
  scanRawHid: () => Promise<void>;
  updateAppearance: (next: AppearanceSettings) => Promise<void>;
  setSystemDark: (dark: boolean) => void;
}

let toastTimer: ReturnType<typeof setTimeout> | null = null;

export const useAppStore = create<AppState>((set, get) => ({
  activePage: 'home',
  devices: [],
  mouseConfigs: {},
  keyboardConfigs: {},
  protocolCatalog: [],
  supportedDevices: [],
  rawHidDevices: [],
  scanningRawHid: false,
  extensions: [],
  loadingConfig: false,
  loadingDeviceId: null,
  scanningDevices: true,
  savingConfig: false,
  toast: null,
  appearance: loadSavedAppearance(),
  traySettings: { ...DEFAULT_TRAY_SETTINGS, hiddenDeviceIds: [] },
  isDark: window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false,
  introEnabled: loadSavedIntroEnabled(),
  showIntro: loadSavedIntroEnabled() && !window.location.search.includes('fromTray=1'),
  introPlayKey: 0,

  setActivePage: (page) => {
    set({ activePage: page });
    const dev = get().devices.find((d) => d.id === page);
    if (dev?.kind === 'mouse' && !get().mouseConfigs[dev.id]) {
      void get().loadMouseConfig(dev.id);
    } else if (dev?.kind === 'keyboard' && !get().keyboardConfigs[dev.id]) {
      void get().loadKeyboardConfig(dev.id);
    }
    if (page === 'protocols' && get().protocolCatalog.length === 0) {
      void get().loadProtocolCatalog();
    }
  },

  setDevices: (devices) => set({ devices }),

  setTraySettings: (traySettings) => set({ traySettings }),

  updateTraySettings: async (patch) => {
    const next = await window.unidrive.updateTraySettings(patch);
    set({ traySettings: next });
  },

  toggleDeviceVisibleOnStrip: async (deviceId) => {
    const next = await window.unidrive.toggleDeviceVisibleOnStrip(deviceId);
    set({ traySettings: next });
  },

  showToast: (message, kind = 'info') => {
    const id = Date.now();
    set({ toast: { id, kind, message } });
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      if (get().toast?.id === id) set({ toast: null });
    }, 3200);
  },

  clearToast: () => set({ toast: null }),

  setIntroEnabled: (enabled) => {
    try {
      localStorage.setItem(INTRO_STORAGE_KEY, String(enabled));
    } catch {
      /* ignore */
    }
    set({ introEnabled: enabled });
  },

  replayIntro: () => {
    set((s) => ({ showIntro: true, introPlayKey: s.introPlayKey + 1 }));
  },

  finishIntro: () => set({ showIntro: false }),

  initApp: async () => {
    set({ scanningDevices: true });
    try {
      const saved = get().appearance;
      const { actualDark } = await window.unidrive.setAppearance(saved);
      set({ isDark: actualDark });

      const [devices, extensions, traySettings, protocolCatalog, supportedDevices] = await Promise.all([
        window.unidrive.refreshDevices(),
        window.unidrive.listExtensions(),
        window.unidrive.getTraySettings(),
        window.unidrive.listProtocolCatalog(),
        window.unidrive.listSupportedDevices(),
      ]);
      set({ devices, extensions, traySettings, protocolCatalog, supportedDevices });
    } finally {
      set({ scanningDevices: false });
    }
  },

  refreshDevices: async () => {
    set({ scanningDevices: true });
    try {
      const devices = await window.unidrive.refreshDevices();
      set({ devices });
      const page = get().activePage;
      const dev = devices.find((d) => d.id === page);
      if (dev?.kind === 'mouse') void get().loadMouseConfig(dev.id);
      if (dev?.kind === 'keyboard') void get().loadKeyboardConfig(dev.id);
    } finally {
      set({ scanningDevices: false });
    }
  },

  loadMouseConfig: async (deviceId) => {
    if (get().loadingDeviceId === deviceId) return;
    set({ loadingConfig: true, loadingDeviceId: deviceId });
    try {
      const cfg = await window.unidrive.readMouseConfig(deviceId);
      set((s) => ({ mouseConfigs: { ...s.mouseConfigs, [deviceId]: cfg } }));
    } catch (err) {
      get().showToast(err instanceof Error ? err.message : '读取鼠标配置失败', 'error');
    } finally {
      set({ loadingConfig: false, loadingDeviceId: null });
    }
  },

  patchMouse: async (deviceId, patch) => {
    set({ savingConfig: true });
    try {
      const cfg = await window.unidrive.applyMousePatch(deviceId, patch);
      set((s) => ({ mouseConfigs: { ...s.mouseConfigs, [deviceId]: cfg } }));
    } catch (err) {
      get().showToast(err instanceof Error ? err.message : '写入鼠标设置失败', 'error');
    } finally {
      set({ savingConfig: false });
    }
  },

  loadKeyboardConfig: async (deviceId) => {
    if (get().loadingDeviceId === deviceId) return;
    set({ loadingConfig: true, loadingDeviceId: deviceId });
    try {
      const cfg = await window.unidrive.readKeyboardConfig(deviceId);
      set((s) => ({ keyboardConfigs: { ...s.keyboardConfigs, [deviceId]: cfg } }));
    } catch (err) {
      get().showToast(err instanceof Error ? err.message : '读取键盘配置失败', 'error');
    } finally {
      set({ loadingConfig: false, loadingDeviceId: null });
    }
  },

  patchKeyboard: async (deviceId, patch) => {
    set({ savingConfig: true });
    try {
      const cfg = await window.unidrive.applyKeyboardPatch(deviceId, patch);
      set((s) => ({ keyboardConfigs: { ...s.keyboardConfigs, [deviceId]: cfg } }));
    } catch (err) {
      get().showToast(err instanceof Error ? err.message : '写入键盘设置失败', 'error');
    } finally {
      set({ savingConfig: false });
    }
  },

  loadProtocolCatalog: async () => {
    try {
      const [protocolCatalog, supportedDevices] = await Promise.all([
        window.unidrive.listProtocolCatalog(),
        window.unidrive.listSupportedDevices(),
      ]);
      set({ protocolCatalog, supportedDevices });
    } catch {
      /* ignore */
    }
  },

  scanRawHid: async () => {
    set({ scanningRawHid: true });
    try {
      const rawHidDevices = await window.unidrive.scanRawHidDevices();
      set({ rawHidDevices });
    } catch (err) {
      get().showToast(err instanceof Error ? err.message : '扫描 HID 接口失败', 'error');
    } finally {
      set({ scanningRawHid: false });
    }
  },

  updateAppearance: async (next) => {
    try {
      localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
    const { actualDark } = await window.unidrive.setAppearance(next);
    set({ appearance: next, isDark: actualDark });
  },

  setSystemDark: (dark) => {
    if (get().appearance.theme === 'system') {
      set({ isDark: dark });
    }
  },
}));
