import React from 'react';
import { ArrowRight, Keyboard, Mouse, Radio, RefreshCw } from 'lucide-react';
import { useAppStore, type ActivePage } from '../stores/useAppStore';
import { BatteryRing, ConnectionBadge, FluentButton, GlassCard, Win11ProgressRing } from '../components/fluent/FluentUI';

export const HomePage: React.FC = () => {
  const {
    devices,
    loadingDeviceId,
    scanningDevices,
    setActivePage,
    refreshDevices,
  } = useAppStore();

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-[var(--fluent-text)] tracking-tight">
            我的外设工作台
          </h1>
          <p className="text-xs text-[var(--fluent-text-muted)] mt-1">
            自动识别有线与 2.4G 接收器并智能合并通道，所有更改直接写入板载存储。
          </p>
        </div>
        <FluentButton disabled={scanningDevices} onClick={() => void refreshDevices()}>
          {scanningDevices ? (
            <Win11ProgressRing size="xs" />
          ) : (
            <RefreshCw className="w-3.5 h-3.5" />
          )}
          {scanningDevices ? '扫描中' : '刷新设备'}
        </FluentButton>
      </div>

      {devices.length === 0 ? (
        <GlassCard className="p-12 text-center flex flex-col items-center justify-center gap-5 fluent-page-enter">
          <div className="relative w-20 h-20 flex items-center justify-center">
            <span className="absolute inset-0 rounded-full border border-[var(--fluent-accent)]/35 fluent-radar-ripple" />
            <span
              className="absolute inset-0 rounded-full border border-[var(--fluent-accent)]/25 fluent-radar-ripple"
              style={{ animationDelay: '1.1s' }}
            />
            <div className="relative w-14 h-14 rounded-2xl bg-[var(--fluent-accent)]/12 border border-[var(--fluent-accent)]/25 text-[var(--fluent-accent)] flex items-center justify-center">
              {scanningDevices ? (
                <>
                  <Win11ProgressRing size="lg" />
                  <Radio className="w-4 h-4 absolute" />
                </>
              ) : (
                <Radio className="w-6 h-6 animate-pulse" />
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-sm font-semibold inline-flex items-center gap-1 text-[var(--fluent-text)]">
              <span>{scanningDevices ? '正在扫描已连接的外设' : '正在等待设备连接'}</span>
              <span className="inline-flex items-end gap-0.5 ml-0.5 h-3">
                <span className="w-1 h-1 rounded-full bg-[var(--fluent-accent)] fluent-dot-bounce" />
                <span
                  className="w-1 h-1 rounded-full bg-[var(--fluent-accent)] fluent-dot-bounce"
                  style={{ animationDelay: '0.18s' }}
                />
                <span
                  className="w-1 h-1 rounded-full bg-[var(--fluent-accent)] fluent-dot-bounce"
                  style={{ animationDelay: '0.36s' }}
                />
              </span>
            </div>
            <p className="text-xs text-[var(--fluent-text-muted)] max-w-md mx-auto">
              {scanningDevices
                ? '正在检索 USB 有线与 2.4G HID 通道，请稍候...'
                : '请通过有线 USB 或 2.4G 接收器连接 罗技 / 雷蛇 / ATK / VXE / VGN / 达尔优 / Scyrox / QMK-VIA 等外设（蓝牙模式暂不支持驱动通信）。'}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-[11px] bg-black/[0.04] dark:bg-white/[0.06] border border-[var(--fluent-border)] text-[var(--fluent-text-muted)]">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              <span>{scanningDevices ? 'HID 设备枚举中' : '实时监听 USB / 2.4G 接口中'}</span>
            </div>
            <FluentButton onClick={() => setActivePage('protocols')}>查看协议与支持库</FluentButton>
          </div>
        </GlassCard>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {devices.map((dev, idx) => {
            const isLoadingThis = loadingDeviceId === dev.id;
            return (
            <GlassCard
              key={dev.id}
              interactive
              style={{ animationDelay: `${idx * 55}ms` }}
              onClick={() => setActivePage(dev.id as ActivePage)}
              className="p-5 flex flex-col justify-between gap-5 fluent-stagger group"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3.5">
                  <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-[var(--fluent-accent)]/20 to-[var(--fluent-accent)]/5 border border-[var(--fluent-accent)]/20 flex items-center justify-center text-[var(--fluent-accent)] transition-transform duration-200 group-hover:scale-105">
                    {dev.kind === 'mouse' ? (
                      <Mouse className="w-6 h-6" />
                    ) : (
                      <Keyboard className="w-6 h-6" />
                    )}
                  </div>
                  <div>
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--fluent-text-muted)]">
                      <span>{dev.brand}</span>
                      <span className="px-1.5 py-0.2 rounded bg-[var(--fluent-accent)]/10 text-[var(--fluent-accent)] text-[10px]">
                        {dev.protocolName}
                      </span>
                    </div>
                    <h2 className="text-base font-semibold text-[var(--fluent-text)]">{dev.name}</h2>
                    <div className="text-[11px] text-[var(--fluent-text-muted)] mt-0.5">
                      {dev.model} · 固件 {dev.firmwareVersion}
                    </div>
                  </div>
                </div>
                <BatteryRing battery={dev.battery} state={dev.state} variant="card" />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <ConnectionBadge
                  activeMode={dev.activeMode}
                  availableModes={dev.availableModes}
                  state={dev.state}
                />
                {dev.highlights.map((h) => (
                  <span
                    key={h}
                    className="px-2.5 py-0.5 rounded-full text-[11px] bg-black/[0.04] dark:bg-white/[0.06] text-[var(--fluent-text-muted)] border border-[var(--fluent-border)]"
                  >
                    {h}
                  </span>
                ))}
              </div>

              <div className="pt-3 border-t border-[var(--fluent-border)] flex items-center justify-between text-xs">
                <span className="text-[var(--fluent-text-muted)]">
                  {dev.state === 'sleeping'
                    ? '轻移或点击设备唤醒以同步参数'
                    : '设备已就绪，点击进入配置'}
                </span>
                <span className="inline-flex items-center gap-1.5 font-medium text-[var(--fluent-accent)]">
                  {isLoadingThis ? (
                    <>
                      <Win11ProgressRing size="xs" />
                      加载中
                    </>
                  ) : (
                    <>
                      配置设备 <ArrowRight className="w-3.5 h-3.5 transition-transform duration-150 group-hover:translate-x-0.5" />
                    </>
                  )}
                </span>
              </div>
            </GlassCard>
            );
          })}
        </div>
      )}
    </div>
  );
};
