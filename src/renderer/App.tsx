import React, { useEffect } from 'react';
import { AlertCircle, Info, X } from 'lucide-react';
import { IntroSplash } from './components/IntroSplash';
import { Sidebar } from './components/Sidebar';
import { TitleBar } from './components/fluent/TitleBar';
import { BatteryPage } from './pages/BatteryPage';
import { HomePage } from './pages/HomePage';
import { KeyboardPage } from './pages/KeyboardPage';
import { MousePage } from './pages/MousePage';
import { ProtocolsPage } from './pages/ProtocolsPage';
import { SettingsPage } from './pages/SettingsPage';
import { useAppStore, type ActivePage } from './stores/useAppStore';

export const App: React.FC = () => {
  const {
    activePage,
    devices,
    setActivePage,
    isDark,
    showIntro,
    introPlayKey,
    finishIntro,
    toast,
    clearToast,
    initApp,
    setDevices,
    setTraySettings,
    setSystemDark,
  } = useAppStore();

  useEffect(() => {
    void initApp();
    const unsubDevices = window.unidrive.onDevicesUpdated((list) => {
      setDevices(list);
    });
    const unsubTheme = window.unidrive.onSystemThemeChanged((dark) => {
      setSystemDark(dark);
    });
    const unsubTray = window.unidrive.onTraySettingsUpdated((settings) => {
      setTraySettings(settings);
    });
    const unsubNav = window.unidrive.onNavigateToPage((page) => {
      setActivePage(page as ActivePage);
    });
    return () => {
      unsubDevices();
      unsubTheme();
      unsubTray();
      unsubNav();
    };
  }, [initApp, setDevices, setSystemDark, setTraySettings, setActivePage]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
  }, [isDark]);

  return (
    <div className="app-shell h-screen w-screen flex flex-col overflow-hidden relative">
      <TitleBar />
      {showIntro && <IntroSplash key={introPlayKey} onDone={finishIntro} />}

      <div className="flex-1 flex min-h-0">
        <Sidebar />

        <main className="flex-1 overflow-y-auto pl-6 pr-[18px] py-6 relative fluent-scroll-area">
          <div key={activePage} className="fluent-page-enter">
            {activePage === 'home' && <HomePage />}
            {activePage === 'battery' && <BatteryPage />}
            {activePage === 'protocols' && <ProtocolsPage />}
            {activePage === 'settings' && <SettingsPage />}
            {activePage !== 'home' &&
              activePage !== 'battery' &&
              activePage !== 'protocols' &&
              activePage !== 'settings' && (() => {
                const dev = devices.find((d) => d.id === activePage);
                if (!dev) return <HomePage />;
                return dev.kind === 'mouse' ? (
                  <MousePage deviceId={dev.id} />
                ) : (
                  <KeyboardPage deviceId={dev.id} />
                );
              })()}
          </div>

          {toast && (
            <div
              className={[
                'fixed bottom-5 right-5 z-50 flex items-center gap-2.5 px-4 py-2.5 rounded-xl border shadow-lg fluent-toast fluent-toast-enter text-xs max-w-md',
                toast.kind === 'error'
                  ? 'bg-red-500/15 border-red-500/35 text-red-700 dark:text-red-200'
                  : 'glass-card',
              ].join(' ')}
            >
              {toast.kind === 'error' ? (
                <AlertCircle className="w-4 h-4 text-red-500 shrink-0" />
              ) : (
                <Info className="w-4 h-4 text-[var(--fluent-accent)] shrink-0" />
              )}
              <span className="flex-1">{toast.message}</span>
              <button
                type="button"
                onClick={clearToast}
                className="opacity-70 hover:opacity-100 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </main>
      </div>
    </div>
  );
};

export default App;
