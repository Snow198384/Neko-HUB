import React, { memo, useEffect, useRef, useState } from 'react';
import type { LogicalDeviceSummary, TaskbarStripState, TraySettings } from '../../shared/types';
import {
  BatteryHubBolt,
  BatteryHubDeviceIcon,
  BatteryHubRingGlyph,
  resolveBatteryHubColor,
} from '../components/BatteryHubGlyphs';

const StripDeviceItem = memo<{
  dev: LogicalDeviceSummary;
  settings: TraySettings;
  lightTaskbar: boolean;
}>(({ dev, settings, lightTaskbar }) => {
  if (!dev.battery) return null;
  const pct = Math.max(0, Math.min(100, Math.round(dev.battery.level)));
  const sleeping = dev.state === 'sleeping';
  const fullOnPower = pct >= 100 && (dev.battery.charging || dev.activeMode === 'wired');
  const colors = resolveBatteryHubColor({
    level: pct,
    charging: dev.battery.charging,
    fullOnPower,
    sleeping,
    lightTaskbar,
    colorByLevel: settings.colorByLevel,
    lowThreshold: settings.lowBatteryThreshold,
  });

  return (
    <button
      type="button"
      onMouseEnter={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        window.unidrive.stripHoverEnter(dev.id, r.left, r.width);
      }}
      onClick={() => window.unidrive.stripOpenDevice(dev.id)}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        window.unidrive.stripContextMenu(dev.id);
      }}
      className={[
        'inline-flex items-center gap-1.5 px-2 py-1 rounded-md transition-colors duration-150 cursor-pointer',
        lightTaskbar ? 'hover:bg-black/[0.06]' : 'hover:bg-white/[0.08]',
      ].join(' ')}
    >
      {settings.stripStyle === 'rings' ? (
        <BatteryHubRingGlyph
          kind={dev.kind}
          level={pct}
          colors={colors}
          sleeping={sleeping}
          size={26}
        />
      ) : (
        <>
          <BatteryHubDeviceIcon kind={dev.kind} color={colors.muted} size={15} />
          <span
            className="text-[12.5px] font-semibold tabular-nums leading-none tracking-tight"
            style={{
              color:
                colors.bolt || pct <= settings.lowBatteryThreshold || settings.colorByLevel
                  ? colors.primary
                  : colors.text,
            }}
          >
            {pct}%
          </span>
          {colors.bolt && !sleeping && <BatteryHubBolt color={colors.bolt} size={10} />}
        </>
      )}
    </button>
  );
});
StripDeviceItem.displayName = 'StripDeviceItem';

export const TaskbarStripView: React.FC = () => {
  const [stripState, setStripState] = useState<TaskbarStripState | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const lastReportedWidthRef = useRef<number>(0);

  useEffect(() => {
    void window.unidrive.getStripState().then((s) => setStripState(s));
    const unsub = window.unidrive.onStripStateUpdated((next) => setStripState(next));
    return () => unsub();
  }, []);

  // Attach ResizeObserver once on mount instead of recreating it on every state push
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const report = () => {
      const w = Math.ceil(el.getBoundingClientRect().width);
      if (w > 0) {
        const padded = w + 8;
        if (Math.abs(padded - lastReportedWidthRef.current) >= 2) {
          lastReportedWidthRef.current = padded;
          window.unidrive.reportStripWidth(padded);
        }
      }
    };
    report();
    const ro = new ResizeObserver(report);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const devices = stripState?.devices ?? [];
  const settings = stripState?.settings;
  const lightTaskbar = stripState?.lightTaskbar ?? false;

  return (
    <div className="h-screen w-full flex items-center justify-end bg-transparent select-none">
      <div
        ref={containerRef}
        className="inline-flex items-center gap-1 px-1"
        onMouseLeave={() => window.unidrive.stripHoverLeave()}
        onContextMenu={(e) => {
          e.preventDefault();
          window.unidrive.stripContextMenu();
        }}
      >
        {settings &&
          devices.map((dev) => (
            <StripDeviceItem
              key={dev.id}
              dev={dev}
              settings={settings}
              lightTaskbar={lightTaskbar}
            />
          ))}
      </div>
    </div>
  );
};
