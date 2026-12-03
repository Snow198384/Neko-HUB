import React from 'react';
import type { DeviceKind } from '../../shared/types';

export interface BatteryHubColors {
  primary: string;
  text: string;
  muted: string;
  track: string;
  bolt: string | null;
}

export function resolveBatteryHubColor(opts: {
  level: number;
  charging: boolean;
  fullOnPower: boolean;
  sleeping: boolean;
  lightTaskbar: boolean;
  colorByLevel: boolean;
  lowThreshold: number;
}): BatteryHubColors {
  const light = opts.lightTaskbar;
  const pct = Math.max(0, Math.min(100, Math.round(opts.level)));
  const threshold = Math.max(5, Math.min(50, opts.lowThreshold));

  const text = light ? '#181a20' : '#f5f8fc';
  const muted = light ? 'rgba(24,26,32,0.62)' : 'rgba(245,248,252,0.65)';
  const track = light ? 'rgba(40,45,56,0.22)' : 'rgba(210,220,235,0.26)';
  const green = light ? '#107c10' : '#6ccb5f';
  const blue = light ? '#0078d4' : '#60cdff';
  const red = light ? '#c41e28' : '#ff5a5a';
  const yellow = light ? '#9d5d00' : '#fce100';
  const sleep = light ? '#8c8c8c' : '#828282';

  if (opts.sleeping) {
    return { primary: sleep, text: sleep, muted, track, bolt: null };
  }
  if (opts.fullOnPower) {
    return { primary: blue, text, muted, track, bolt: blue };
  }
  if (opts.charging) {
    return { primary: green, text, muted, track, bolt: green };
  }
  if (pct <= threshold) {
    return { primary: red, text: red, muted, track, bolt: null };
  }
  if (opts.colorByLevel) {
    const band = pct <= threshold * 2 ? yellow : green;
    return { primary: band, text, muted, track, bolt: null };
  }
  return { primary: blue, text, muted, track, bolt: null };
}

export const BatteryHubBolt: React.FC<{ color: string; size?: number }> = ({ color, size = 11 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" className="shrink-0">
    <polygon
      points="13.9,0 1.9,13.4 10.6,13.4 5.3,24 23,9.6 13.9,9.6 19.7,0"
      fill={color}
    />
  </svg>
);

export const BatteryHubDeviceIcon: React.FC<{
  kind: DeviceKind;
  color: string;
  size?: number;
}> = ({ kind, color, size = 15 }) => {
  if (kind === 'keyboard') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className="shrink-0">
        <rect x="2" y="5.5" width="20" height="13" rx="2.8" stroke={color} strokeWidth="1.8" />
        <rect x="5" y="9" width="2.2" height="2" rx="0.5" fill={color} />
        <rect x="8.8" y="9" width="2.2" height="2" rx="0.5" fill={color} />
        <rect x="12.6" y="9" width="2.2" height="2" rx="0.5" fill={color} />
        <rect x="16.4" y="9" width="2.2" height="2" rx="0.5" fill={color} />
        <rect x="7" y="13.5" width="10" height="2" rx="0.9" fill={color} />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className="shrink-0">
      <rect x="6.5" y="2.5" width="11" height="19" rx="5.5" stroke={color} strokeWidth="1.8" />
      <line x1="12" y1="6.2" x2="12" y2="9.8" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
      <line x1="6.8" y1="11.5" x2="17.2" y2="11.5" stroke={color} strokeWidth="1.3" strokeOpacity="0.65" />
    </svg>
  );
};

export const BatteryHubRingGlyph: React.FC<{
  kind: DeviceKind;
  level: number;
  colors: BatteryHubColors;
  sleeping: boolean;
  size?: number;
}> = ({ kind, level, colors, sleeping, size = 26 }) => {
  const pct = Math.max(0, Math.min(100, Math.round(level)));
  const r = 10.5;
  const c = 2 * Math.PI * r;
  const showBolt = Boolean(colors.bolt && !sleeping);
  // Leave a top gap when bolt is shown
  const visibleArc = showBolt ? c * 0.78 : c;
  const fillLen = (pct / 100) * visibleArc;
  const rotDeg = showBolt ? -50 : -90;

  return (
    <div className="relative inline-flex items-center justify-center shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox="0 0 28 28" className="overflow-visible">
        <circle
          cx="14"
          cy="14"
          r={r}
          fill="none"
          stroke={colors.track}
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeDasharray={sleeping ? '2.5 2.5' : showBolt ? `${visibleArc.toFixed(2)} ${c.toFixed(2)}` : undefined}
          transform={`rotate(${rotDeg} 14 14)`}
        />
        {pct > 0 && (
          <circle
            cx="14"
            cy="14"
            r={r}
            fill="none"
            stroke={colors.primary}
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeDasharray={`${fillLen.toFixed(2)} ${c.toFixed(2)}`}
            transform={`rotate(${rotDeg} 14 14)`}
          />
        )}
      </svg>
      <div className="absolute inset-0 flex items-center justify-center">
        <BatteryHubDeviceIcon kind={kind} color={colors.text} size={12} />
      </div>
      {showBolt && colors.bolt && (
        <div className="absolute -top-0.5 left-1/2 -translate-x-1/2">
          <BatteryHubBolt color={colors.bolt} size={9} />
        </div>
      )}
    </div>
  );
};
