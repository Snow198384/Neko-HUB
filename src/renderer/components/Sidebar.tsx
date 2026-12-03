import React from 'react';
import { BatteryCharging, Cpu, Keyboard, LayoutGrid, Mouse, RefreshCw, Settings } from 'lucide-react';
import { useAppStore, type ActivePage } from '../stores/useAppStore';
import { BatteryRing, Win11ProgressRing } from './fluent/FluentUI';

export const Sidebar: React.FC = () => {
  const { activePage, setActivePage, devices, scanningDevices, refreshDevices } = useAppStore();

  const NavItem = ({
    page,
    icon: Icon,
    title,
    subtitle,
    right,
  }: {
    page: ActivePage;
    icon: React.ElementType;
    title: string;
    subtitle?: string;
    right?: React.ReactNode;
  }) => {
    const active = activePage === page;
    return (
      <button
        type="button"
        onClick={() => setActivePage(page)}
        className={[
          'relative w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-left transition-all duration-150 active:scale-[0.985] cursor-pointer',
          active
            ? 'bg-white/75 dark:bg-white/12 shadow-xs border border-[var(--fluent-border)]'
            : 'hover:bg-black/[0.04] dark:hover:bg-white/[0.06] border border-transparent',
        ].join(' ')}
      >
        {active && (
          <span className="absolute left-0 top-2.5 bottom-2.5 w-[3px] rounded-full bg-[var(--fluent-accent)] fluent-indicator-in" />
        )}
        <div
          className={[
            'w-8 h-8 rounded-lg flex items-center justify-center shrink-0',
            active
              ? 'bg-[var(--fluent-accent)]/14 text-[var(--fluent-accent)]'
              : 'bg-black/[0.05] dark:bg-white/[0.06] text-[var(--fluent-text-muted)]',
          ].join(' ')}
        >
          <Icon className="w-4 h-4" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-medium text-[var(--fluent-text)] truncate">{title}</div>
          {subtitle && (
            <div className="text-[11px] text-[var(--fluent-text-muted)] truncate">{subtitle}</div>
          )}
        </div>
        {right}
      </button>
    );
  };

  return (
    <aside className="w-64 shrink-0 flex flex-col justify-between p-3 border-r border-[var(--fluent-border)] bg-black/[0.015] dark:bg-white/[0.015]">
      <div className="space-y-4">
        <div className="space-y-1">
          <NavItem page="home" icon={LayoutGrid} title="我的设备" subtitle="设备总览与连接状态" />
          <NavItem
            page="battery"
            icon={BatteryCharging}
            title="电量显示"
            subtitle="开发中..."
            right={
              <span className="px-1.5 py-0.5 rounded-md text-[10px] font-medium bg-amber-500/12 text-amber-600 dark:text-amber-300 border border-amber-500/25 shrink-0">
                开发中
              </span>
            }
          />
          <NavItem page="protocols" icon={Cpu} title="协议与支持库" subtitle="10 大协议 · 50+ 型号" />
        </div>

        <div>
          <div className="flex items-center justify-between px-2 mb-1.5">
            <span className="text-[11px] font-medium text-[var(--fluent-text-muted)] tracking-wide">
              已识别外设 ({devices.length})
            </span>
            <button
              type="button"
              disabled={scanningDevices}
              onClick={() => void refreshDevices()}
              title="重新扫描 USB / HID 设备"
              className="p-1 rounded-md text-[var(--fluent-text-muted)] hover:text-[var(--fluent-text)] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] cursor-pointer"
            >
              {scanningDevices ? (
                <Win11ProgressRing size="xs" />
              ) : (
                <RefreshCw className="w-3 h-3" />
              )}
            </button>
          </div>

          <div className="space-y-1.5">
            {devices.length === 0 && (
              <div className="px-3 py-4 text-xs text-[var(--fluent-text-muted)] text-center rounded-lg border border-dashed border-[var(--fluent-border)] flex items-center justify-center gap-2">
                {scanningDevices ? (
                  <>
                    <Win11ProgressRing size="xs" />
                    <span>正在扫描外设...</span>
                  </>
                ) : (
                  <span>未检测到已支持设备</span>
                )}
              </div>
            )}
            {devices.map((dev) => (
              <NavItem
                key={dev.id}
                page={dev.id as ActivePage}
                icon={dev.kind === 'mouse' ? Mouse : Keyboard}
                title={dev.name}
                subtitle={
                  dev.state === 'sleeping'
                    ? '无线休眠中'
                    : dev.availableModes.length > 1
                      ? '有线 + 2.4G'
                      : dev.activeMode === 'wired'
                        ? '有线模式'
                        : '2.4G 无线'
                }
                right={<BatteryRing battery={dev.battery} state={dev.state} variant="sidebar" />}
              />
            ))}
          </div>
        </div>
      </div>

      <div className="pt-3 border-t border-[var(--fluent-border)] space-y-1">
        <NavItem page="settings" icon={Settings} title="外观与设置" subtitle="主题材质 · 开发者调试" />
      </div>
    </aside>
  );
};
