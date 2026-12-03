import React, { memo, useEffect, useState } from 'react';
import { ExternalLink, RefreshCw } from 'lucide-react';
import type { BatteryHistoryPoint, HoverCardPayload } from '../../shared/types';
import {
  BatteryHubBolt,
  BatteryHubDeviceIcon,
  resolveBatteryHubColor,
} from '../components/BatteryHubGlyphs';

function formatHoursLeft(hours: number | null, charging: boolean, fullOnPower: boolean, sleeping: boolean): string {
  if (fullOnPower) return '已充满 · 接入电源';
  if (charging) return '正在充电中';
  if (sleeping) return '无线休眠 (缓存电量)';
  if (hours === null) return '正在统计续航斜率...';
  if (hours >= 24) {
    const days = Math.floor(hours / 24);
    const remH = Math.round(hours % 24);
    return `约剩余 ${days} 天 ${remH} 小时`;
  }
  const h = Math.floor(hours);
  const m = Math.round((hours - h) * 60);
  return h > 0 ? `约剩余 ${h} 小时 ${m} 分钟` : `约剩余 ${Math.max(1, m)} 分钟`;
}

const HistorySparkline = memo<{
  points: BatteryHistoryPoint[];
  currentLevel: number;
  lineColor: string;
  light: boolean;
}>(({ points, currentLevel, lineColor, light }) => {
  const w = 276;
  const h = 68;
  const padX = 4;
  const padY = 6;
  const plotW = w - padX * 2;
  const plotH = h - padY * 2;

  const displayPts: BatteryHistoryPoint[] =
    points.length >= 2
      ? points
      : [
          { ts: Date.now() - 3600_000, level: currentLevel, charging: false },
          { ts: Date.now(), level: currentLevel, charging: false },
        ];

  const minTs = displayPts[0].ts;
  const maxTs = Math.max(minTs + 1, displayPts[displayPts.length - 1].ts);

  const coords = displayPts.map((p) => {
    const x = padX + ((p.ts - minTs) / (maxTs - minTs)) * plotW;
    const y = padY + (1 - Math.max(0, Math.min(100, p.level)) / 100) * plotH;
    return [x, y] as const;
  });

  const polylineStr = coords.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const areaStr = `${padX},${padY + plotH} ${polylineStr} ${coords[coords.length - 1][0].toFixed(1)},${padY + plotH}`;
  const gridClr = light ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.08)';

  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="w-full overflow-visible">
      <defs>
        <linearGradient id="bh-spark-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={lineColor} stopOpacity="0.28" />
          <stop offset="100%" stopColor={lineColor} stopOpacity="0.02" />
        </linearGradient>
      </defs>
      {[0, 0.5, 1].map((t) => {
        const gy = padY + t * plotH;
        return <line key={t} x1={padX} y1={gy} x2={w - padX} y2={gy} stroke={gridClr} strokeWidth="1" />;
      })}
      <polygon points={areaStr} fill="url(#bh-spark-fill)" />
      <polyline
        points={polylineStr}
        fill="none"
        stroke={lineColor}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {coords.length > 0 && (
        <circle
          cx={coords[coords.length - 1][0]}
          cy={coords[coords.length - 1][1]}
          r="3.2"
          fill={lineColor}
        />
      )}
    </svg>
  );
});
HistorySparkline.displayName = 'HistorySparkline';

export const HoverCardView: React.FC = () => {
  const [payload, setPayload] = useState<HoverCardPayload | null>(null);

  useEffect(() => {
    const unsub = window.unidrive.onHoverCardData((data) => setPayload(data));
    return () => unsub();
  }, []);

  if (!payload || !payload.device.battery) {
    return <div className="h-screen w-screen bg-transparent" />;
  }

  const { device, telemetry, settings, lightTaskbar } = payload;
  const pct = Math.max(0, Math.min(100, Math.round(device.battery!.level)));
  const sleeping = device.state === 'sleeping';
  const fullOnPower = pct >= 100 && (device.battery!.charging || device.activeMode === 'wired');

  const colors = resolveBatteryHubColor({
    level: pct,
    charging: device.battery!.charging,
    fullOnPower,
    sleeping,
    lightTaskbar,
    colorByLevel: settings.colorByLevel,
    lowThreshold: settings.lowBatteryThreshold,
  });

  const subtitle = formatHoursLeft(
    telemetry.estimatedHoursLeft,
    device.battery!.charging,
    fullOnPower,
    sleeping
  );

  return (
    <div
      className="h-screen w-screen p-1.5 bg-transparent select-none"
      onMouseEnter={() => window.unidrive.reportHoverCardMouse(true)}
      onMouseLeave={() => window.unidrive.reportHoverCardMouse(false)}
    >
      <div
        className={[
          'h-full w-full rounded-2xl border p-4 flex flex-col justify-between shadow-xl transition-colors',
          lightTaskbar
            ? 'bg-[#f6f8fc]/[0.97] border-black/12 text-[#181a20]'
            : 'bg-[#1d212b]/[0.97] border-white/12 text-[#f5f8fc]',
        ].join(' ')}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={[
                'w-8 h-8 rounded-xl flex items-center justify-center shrink-0 border',
                lightTaskbar ? 'bg-black/[0.04] border-black/10' : 'bg-white/[0.06] border-white/10',
              ].join(' ')}
            >
              <BatteryHubDeviceIcon kind={device.kind} color={colors.primary} size={17} />
            </div>
            <div className="min-w-0">
              <div className="text-[13px] font-semibold truncate">{device.name}</div>
              <div className="text-[10.5px] opacity-60 truncate">
                {device.brand} · {device.activeMode === 'wired' ? '有线模式' : '2.4G 无线'}
              </div>
            </div>
          </div>

          <span
            className="px-2 py-0.5 rounded-full text-[10px] font-medium shrink-0"
            style={{
              backgroundColor: lightTaskbar ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.08)',
              color: colors.muted,
            }}
          >
            {device.protocolName}
          </span>
        </div>

        {/* Hero Battery & Bar */}
        <div className="space-y-2">
          <div className="flex items-baseline justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <span className="text-2xl font-bold tabular-nums tracking-tight" style={{ color: colors.primary }}>
                {pct}%
              </span>
              {colors.bolt && !sleeping && <BatteryHubBolt color={colors.bolt} size={14} />}
            </div>
            <span className="text-[11px] opacity-75">{subtitle}</span>
          </div>

          <div
            className="h-2 w-full rounded-full overflow-hidden"
            style={{ backgroundColor: colors.track }}
          >
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{ width: `${pct}%`, backgroundColor: colors.primary }}
            />
          </div>
        </div>

        {/* 12h Battery History Chart */}
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[10px] opacity-55">
            <span>近 12 小时电量趋势</span>
            <span>{telemetry.points.length} 个采样点</span>
          </div>
          <HistorySparkline
            points={telemetry.points}
            currentLevel={pct}
            lineColor={colors.primary}
            light={lightTaskbar}
          />
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-current/10">
          <button
            type="button"
            onClick={() => window.unidrive.stripOpenDevice(device.id)}
            className={[
              'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer',
              lightTaskbar ? 'hover:bg-black/[0.06]' : 'hover:bg-white/[0.08]',
            ].join(' ')}
          >
            <ExternalLink className="w-3 h-3" />
            打开设备配置
          </button>

          <button
            type="button"
            onClick={() => void window.unidrive.refreshDevices()}
            className={[
              'inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer opacity-80 hover:opacity-100',
              lightTaskbar ? 'hover:bg-black/[0.06]' : 'hover:bg-white/[0.08]',
            ].join(' ')}
          >
            <RefreshCw className="w-3 h-3" />
            刷新
          </button>
        </div>
      </div>
    </div>
  );
};
