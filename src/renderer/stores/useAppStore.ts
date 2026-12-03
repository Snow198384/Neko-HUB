import { create } from 'zustand';
import type { ExtensionDescriptor } from '../../shared/extensions';
import type {
  AppearanceSettings,
  KeyboardConfig,
  KeyboardConfigPatch,
  LogicalDeviceSummary,
  MouseConfig,
  MouseConfigPatch,
  TraySettings,
} from '../../shared/types';

export type ActivePage = 'home' | 'battery' | 'dareu-a950' | 'vxe-v87' | 'settings';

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
  mouseConfig: MouseConfig | null;
  keyboardConfig: KeyboardConfig | null;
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
  togglePinDevice: (deviceId: string) => Promise<void>;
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
  updateAppearance: (next: AppearanceSettings) => Promise<void>;
  setSystemDark: (dark: boolean) => void;
}

let toastTimer: ReturnType<typeof setTimeout> | null = null;

export const useAppStore = create<AppState>((set, get) => ({
  activePage: 'home',
  devices: [],
  mouseConfig: null,
  keyboardConfig: null,
  extensions: [],
  loadingConfig: false,
  loadingDeviceId: null,
  scanningDevices: true,
  savingConfig: false,
  toast: null,
  appearance: loadSavedAppearance(),
  traySettings: {
    closeToTray: true,
    pinnedDeviceIds: [],
    iconStyle: 'number',
    lowBatteryNotify: true,
  },
  isDark: window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false,
  introEnabled: loadSavedIntroEnabled(),
  showIntro: loadSavedIntroEnabled() && !window.location.search.includes('fromTray=1'),
  introPlayKey: 0,

  setActivePage: (page) => {
    set({ activePage: page });
    if (page === 'dareu-a950' && !get().mouseConfig) void get().loadMouseConfig('dareu-a950');
    if (page === 'vxe-v87' && !get().keyboardConfig) void get().loadKeyboardConfig('vxe-v87');
  },

  setDevices: (devices) => set({ devices }),

  setTraySettings: (traySettings) => set({ traySettings }),

  updateTraySettings: async (patch) => {
    const next = await window.unidrive.updateTraySettings(patch);
    set({ traySettings: next });
  },

  togglePinDevice: async (deviceId) => {
    const next = await window.unidrive.togglePinDevice(deviceId);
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

      const [devices, extensions, traySettings] = await Promise.all([
        window.unidrive.refreshDevices(),
        window.unidrive.listExtensions(),
        window.unidrive.getTraySettings(),
      ]);
      set({ devices, extensions, traySettings });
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
      if (page === 'dareu-a950') void get().loadMouseConfig('dareu-a950');
      if (page === 'vxe-v87') void get().loadKeyboardConfig('vxe-v87');
    } finally {
      set({ scanningDevices: false });
    }
  },

  loadMouseConfig: async (deviceId) => {
    if (get().loadingDeviceId === deviceId) return;
    set({ loadingConfig: true, loadingDeviceId: deviceId });
    try {
      const cfg = await window.unidrive.readMouseConfig(deviceId);
      set({ mouseConfig: cfg });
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
      set({ mouseConfig: cfg });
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
      set({ keyboardConfig: cfg });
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
      set({ keyboardConfig: cfg });
    } catch (err) {
      get().showToast(err instanceof Error ? err.message : '写入键盘设置失败', 'error');
    } finally {
      set({ savingConfig: false });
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
