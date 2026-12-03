import React, { useEffect, useState } from 'react';
import { Copy, Minus, Moon, Square, Sun, X } from 'lucide-react';
import nekoIcon from '../../assets/neko-icon.png';
import { useAppStore } from '../../stores/useAppStore';

export const TitleBar: React.FC = () => {
  const [maximized, setMaximized] = useState(false);
  const { appearance, isDark, updateAppearance } = useAppStore();

  useEffect(() => {
    void window.unidrive.isWindowMaximized().then(setMaximized);
  }, []);

  const handleMaximize = async () => {
    await window.unidrive.maximizeWindow();
    setMaximized(await window.unidrive.isWindowMaximized());
  };

  const toggleThemeQuick = () => {
    const nextTheme = isDark ? 'light' : 'dark';
    void updateAppearance({ ...appearance, theme: nextTheme });
  };

  return (
    <header className="h-10 shrink-0 flex items-center justify-between pl-4 pr-0 drag-region select-none border-b border-[var(--fluent-border)]">
      <div className="flex items-center gap-2.5">
        <img
          src={nekoIcon}
          alt="Neko HUB"
          className="w-5 h-5 rounded-md object-cover shadow-xs"
        />
        <span className="text-xs font-semibold tracking-wide text-[var(--fluent-text)]">
          Neko HUB
        </span>
        <span className="text-[11px] text-[var(--fluent-text-muted)] hidden sm:inline">
          外设统一驱动中心
        </span>
      </div>

      <div className="flex items-center h-full no-drag">
        <button
          type="button"
          onClick={toggleThemeQuick}
          title={isDark ? '切换为浅色模式' : '切换为深色模式'}
          className="h-full px-3 flex items-center justify-center text-[var(--fluent-text-muted)] hover:text-[var(--fluent-text)] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] transition-colors cursor-pointer"
        >
          {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
        </button>
        <button
          type="button"
          onClick={() => void window.unidrive.minimizeWindow()}
          className="h-full w-11 flex items-center justify-center text-[var(--fluent-text-muted)] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] transition-colors cursor-pointer"
          title="最小化"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => void handleMaximize()}
          className="h-full w-11 flex items-center justify-center text-[var(--fluent-text-muted)] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] transition-colors cursor-pointer"
          title={maximized ? '还原' : '最大化'}
        >
          {maximized ? <Copy className="w-3 h-3" /> : <Square className="w-3 h-3" />}
        </button>
        <button
          type="button"
          onClick={() => void window.unidrive.closeWindow()}
          className="h-full w-11 flex items-center justify-center text-[var(--fluent-text-muted)] hover:bg-[#c42b1c] hover:text-white transition-colors cursor-pointer"
          title="关闭"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </header>
  );
};
