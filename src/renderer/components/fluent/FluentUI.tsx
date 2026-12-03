import React, { useId, useLayoutEffect, useRef, useState } from 'react';
import { Battery, BatteryCharging, Cable, Moon, Radio, Zap } from 'lucide-react';
import type { BatteryInfo, ConnectionMode, DeviceOnlineState } from '../../../shared/types';

export const GlassCard: React.FC<{
  children: React.ReactNode;
  className?: string;
  subtle?: boolean;
  interactive?: boolean;
  style?: React.CSSProperties;
  onClick?: () => void;
}> = ({ children, className = '', subtle = false, interactive = false, style, onClick }) => {
  return (
    <div
      onClick={onClick}
      style={style}
      className={[
        'rounded-xl',
        subtle ? 'glass-card-subtle' : 'glass-card',
        interactive ? 'glass-card-interactive cursor-pointer' : '',
        className,
      ].join(' ')}
    >
      {children}
    </div>
  );
};

export const Win11ProgressRing: React.FC<{
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}> = ({ size = 'md', className = '' }) => {
  const px = size === 'xs' ? 14 : size === 'sm' ? 18 : size === 'lg' ? 40 : 26;
  const stroke = size === 'xs' || size === 'sm' ? 3 : 3.2;

  return (
    <svg
      width={px}
      height={px}
      viewBox="0 0 40 40"
      className={['win11-ring-svg shrink-0', className].join(' ')}
      aria-label="加载中"
    >
      <circle
        cx="20"
        cy="20"
        r="16"
        fill="none"
        stroke="currentColor"
        strokeOpacity="0.14"
        strokeWidth={stroke}
      />
      <circle
        cx="20"
        cy="20"
        r="16"
        fill="none"
        stroke="var(--fluent-accent)"
        strokeWidth={stroke}
        strokeLinecap="round"
        className="win11-ring-arc"
      />
    </svg>
  );
};

export const FluentDeviceLoading: React.FC<{
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
}> = ({ title, subtitle = '正在建立 HID 通信并同步板载参数...', icon }) => {
  return (
    <div className="min-h-[420px] flex items-center justify-center fluent-page-enter">
      <GlassCard className="px-10 py-9 flex flex-col items-center text-center gap-4 max-w-sm w-full">
        <div className="relative flex items-center justify-center w-16 h-16">
          <Win11ProgressRing size="lg" />
          {icon && (
            <div className="absolute inset-0 flex items-center justify-center text-[var(--fluent-accent)] opacity-85">
              {icon}
            </div>
          )}
        </div>
        <div className="space-y-1">
          <div className="text-sm font-semibold text-[var(--fluent-text)]">{title}</div>
          <div className="text-xs text-[var(--fluent-text-muted)]">{subtitle}</div>
        </div>
      </GlassCard>
    </div>
  );
};

export const FluentSwitch: React.FC<{
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
}> = ({ checked, onChange, disabled = false }) => {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={[
        'relative inline-flex h-5 w-10 shrink-0 items-center rounded-full border transition-all duration-200 active:scale-95',
        disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer',
        checked
          ? 'bg-[var(--fluent-accent)] border-transparent'
          : 'bg-black/10 dark:bg-white/10 border-black/20 dark:border-white/25',
      ].join(' ')}
    >
      <span
        className={[
          'inline-block h-3.5 w-3.5 rounded-full transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] shadow-sm',
          checked
            ? 'translate-x-5 bg-white dark:bg-[#1a1a1f]'
            : 'translate-x-0.5 bg-neutral-600 dark:bg-neutral-300',
        ].join(' ')}
      />
    </button>
  );
};

export const FluentSegmented = <T extends string | number>({
  options,
  value,
  onChange,
  disabled = false,
}: {
  options: { label: string; value: T }[];
  value: T;
  onChange: (val: T) => void;
  disabled?: boolean;
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const btnRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [pill, setPill] = useState<{ left: number; width: number }>({ left: 0, width: 0 });

  useLayoutEffect(() => {
    const idx = options.findIndex((o) => o.value === value);
    const el = idx >= 0 ? btnRefs.current[idx] : null;
    if (el) {
      setPill({ left: el.offsetLeft, width: el.offsetWidth });
    }
  }, [value, options]);

  return (
    <div
      ref={containerRef}
      className="relative inline-flex rounded-lg bg-black/[0.045] dark:bg-white/[0.055] p-1 border border-[var(--fluent-border)]"
    >
      {pill.width > 0 && (
        <span
          className="absolute top-1 bottom-1 rounded-md bg-white/90 dark:bg-white/16 shadow-xs transition-all duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] pointer-events-none"
          style={{ left: pill.left, width: pill.width }}
        />
      )}
      {options.map((opt, idx) => {
        const active = opt.value === value;
        return (
          <button
            key={String(opt.value)}
            ref={(el) => {
              btnRefs.current[idx] = el;
            }}
            type="button"
            disabled={disabled}
            onClick={() => onChange(opt.value)}
            className={[
              'relative z-10 px-3 py-1.5 text-xs font-medium rounded-md transition-colors duration-150 active:scale-[0.97]',
              disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer',
              active
                ? 'text-[var(--fluent-text)]'
                : 'text-[var(--fluent-text-muted)] hover:text-[var(--fluent-text)]',
            ].join(' ')}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
};

export const FluentButton: React.FC<{
  children: React.ReactNode;
  variant?: 'primary' | 'subtle';
  onClick?: () => void;
  disabled?: boolean;
  className?: string;
}> = ({ children, variant = 'subtle', onClick, disabled = false, className = '' }) => {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={[
        'inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium transition-all duration-150 active:scale-[0.97]',
        disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer',
        variant === 'primary'
          ? 'bg-[var(--fluent-accent)] text-white dark:text-[#111] hover:opacity-90 shadow-xs'
          : 'bg-white/60 dark:bg-white/8 border border-[var(--fluent-border)] hover:bg-white/85 dark:hover:bg-white/14 text-[var(--fluent-text)]',
        className,
      ].join(' ')}
    >
      {children}
    </button>
  );
};

export const BatteryBadge: React.FC<{ battery: BatteryInfo | null; state?: DeviceOnlineState }> = ({
  battery,
  state,
}) => {
  if (!battery) return null;
  const low = battery.level <= 20 && !battery.charging;
  return (
    <span
      className={[
        'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border',
        low
          ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-500/30'
          : 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/25',
      ].join(' ')}
      title={battery.cached ? '设备休眠中，显示接收器缓存电量' : '实时电量'}
    >
      {battery.charging ? <BatteryCharging className="w-3.5 h-3.5" /> : <Battery className="w-3.5 h-3.5" />}
      {battery.level}%
      {state === 'sleeping' && <span className="opacity-75">· 休眠</span>}
    </span>
  );
};

export type BatteryRingVariant = 'sidebar' | 'header' | 'card' | 'hero';

export const BatteryRing: React.FC<{
  battery: BatteryInfo | null;
  state?: DeviceOnlineState;
  variant?: BatteryRingVariant;
}> = ({ battery, state, variant = 'card' }) => {
  const gradId = useId().replace(/:/g, '');
  if (!battery) return null;

  const pct = Math.max(0, Math.min(100, battery.level));
  const isSleeping = state === 'sleeping' || Boolean(battery.cached && !battery.charging && state !== 'online');
  const isCharging = battery.charging;
  const isLow = pct <= 20 && !isCharging && !isSleeping;

  const palette = isSleeping
    ? { c1: '#94a3b8', c2: '#64748b', glow: 'rgba(148, 163, 184, 0.35)' }
    : isCharging
      ? { c1: '#10b981', c2: '#34d399', glow: 'rgba(16, 185, 129, 0.5)' }
      : isLow
        ? { c1: '#ef4444', c2: '#f97316', glow: 'rgba(239, 68, 68, 0.52)' }
        : pct <= 49
          ? { c1: '#f59e0b', c2: '#fbbf24', glow: 'rgba(245, 158, 11, 0.45)' }
          : { c1: '#38bdf8', c2: '#60a5fa', glow: 'rgba(56, 189, 248, 0.52)' };

  const dims =
    variant === 'sidebar'
      ? { size: 20, stroke: 2.5 }
      : variant === 'header'
        ? { size: 26, stroke: 3 }
        : variant === 'hero'
          ? { size: 108, stroke: 7 }
          : { size: 56, stroke: 4.5 };

  const r = (dims.size - dims.stroke) / 2;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - pct / 100);
  const titleText = isSleeping
    ? `休眠缓存电量 ${pct}%`
    : isCharging
      ? `正在充电 (${pct}%)`
      : `实时电量 ${pct}%`;

  const svgEl = (
    <div
      className="relative inline-flex items-center justify-center shrink-0"
      style={{ width: dims.size, height: dims.size }}
    >
      <svg
        width={dims.size}
        height={dims.size}
        viewBox={`0 0 ${dims.size} ${dims.size}`}
        className="-rotate-90 overflow-visible"
        style={{ filter: `drop-shadow(0 0 ${dims.size > 70 ? 8 : 4}px ${palette.glow})` }}
      >
        <defs>
          <linearGradient id={`bat-grad-${gradId}`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={palette.c1} />
            <stop offset="100%" stopColor={palette.c2} />
          </linearGradient>
        </defs>
        <circle
          cx={dims.size / 2}
          cy={dims.size / 2}
          r={r}
          fill="none"
          stroke="currentColor"
          strokeOpacity="0.11"
          strokeWidth={dims.stroke}
          strokeDasharray={isSleeping ? '3 3' : undefined}
        />
        <circle
          cx={dims.size / 2}
          cy={dims.size / 2}
          r={r}
          fill="none"
          stroke={`url(#bat-grad-${gradId})`}
          strokeWidth={dims.stroke}
          strokeLinecap="round"
          strokeDasharray={c.toFixed(2)}
          strokeDashoffset={offset.toFixed(2)}
          className="battery-ring-arc"
        />
      </svg>

      {variant === 'card' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
          <span className={['text-[13px] font-bold', isLow ? 'text-red-500 animate-pulse' : 'text-[var(--fluent-text)]'].join(' ')}>
            {pct}
            <span className="text-[9px] font-medium opacity-75">%</span>
          </span>
          {isCharging && <Zap className="w-2.5 h-2.5 text-emerald-500 mt-0.5 fill-emerald-500 animate-pulse" />}
          {!isCharging && isSleeping && (
            <span className="text-[8px] text-[var(--fluent-text-muted)] mt-0.5">缓存</span>
          )}
        </div>
      )}

      {variant === 'hero' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
          <span className="text-2xl font-bold text-[var(--fluent-text)]">
            {pct}
            <span className="text-xs font-medium opacity-75">%</span>
          </span>
          <span className="text-[10px] text-[var(--fluent-text-muted)] mt-1 inline-flex items-center gap-0.5">
            {isCharging ? (
              <>
                <Zap className="w-2.5 h-2.5 text-emerald-500 fill-emerald-500" />
                充电中
              </>
            ) : isSleeping ? (
              '休眠缓存'
            ) : (
              '剩余电量'
            )}
          </span>
        </div>
      )}
    </div>
  );

  if (variant === 'sidebar') {
    return (
      <span className="inline-flex items-center gap-1.5 shrink-0" title={titleText}>
        {svgEl}
        <span className="text-[11px] font-semibold text-[var(--fluent-text-muted)] tabular-nums">
          {pct}%
        </span>
      </span>
    );
  }

  if (variant === 'header') {
    return (
      <span
        className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-black/[0.035] dark:bg-white/[0.06] border border-[var(--fluent-border)] shrink-0"
        title={titleText}
      >
        {svgEl}
        <span className="text-xs font-semibold text-[var(--fluent-text)] tabular-nums inline-flex items-center gap-0.5">
          {pct}%
          {isCharging && <Zap className="w-3 h-3 text-emerald-500 fill-emerald-500" />}
          {!isCharging && isSleeping && (
            <span className="text-[10px] font-normal text-[var(--fluent-text-muted)] ml-0.5">· 休眠</span>
          )}
        </span>
      </span>
    );
  }

  return (
    <div className="inline-flex items-center justify-center shrink-0" title={titleText}>
      {svgEl}
    </div>
  );
};

export const ConnectionBadge: React.FC<{
  activeMode: ConnectionMode;
  availableModes: ConnectionMode[];
  state: DeviceOnlineState;
}> = ({ activeMode, availableModes, state }) => {
  const hasBoth = availableModes.includes('wired') && availableModes.includes('dongle24g');
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-black/[0.04] dark:bg-white/[0.07] border border-[var(--fluent-border)] text-[var(--fluent-text-muted)]">
      {state === 'sleeping' ? (
        <Moon className="w-3 h-3 text-amber-500" />
      ) : activeMode === 'wired' ? (
        <Cable className="w-3 h-3 text-[var(--fluent-accent)]" />
      ) : (
        <Radio className="w-3 h-3 text-[var(--fluent-accent)]" />
      )}
      {hasBoth
        ? '有线优先 (2.4G 就绪)'
        : activeMode === 'wired'
          ? '有线连接'
          : '2.4G 无线'}
    </span>
  );
};
