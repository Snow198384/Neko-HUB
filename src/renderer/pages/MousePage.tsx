import React, { useEffect, useState } from 'react';
import { Activity, Moon, Mouse as MouseIcon, RefreshCw, Sliders, Zap } from 'lucide-react';
import type { MouseButtonActionType, MouseButtonBinding } from '../../shared/types';
import { useAppStore } from '../stores/useAppStore';
import {
  BatteryRing,
  ConnectionBadge,
  FluentButton,
  FluentDeviceLoading,
  FluentSegmented,
  FluentSwitch,
  GlassCard,
  Win11ProgressRing,
} from '../components/fluent/FluentUI';

type MouseTab = 'buttons' | 'dpi' | 'power';

const ACTION_OPTIONS: { type: MouseButtonActionType; param: number; label: string }[] = [
  { type: 'mouse_button', param: 1, label: '鼠标左键' },
  { type: 'mouse_button', param: 2, label: '鼠标右键' },
  { type: 'mouse_button', param: 3, label: '鼠标中键' },
  { type: 'mouse_button', param: 4, label: '后退' },
  { type: 'mouse_button', param: 5, label: '前进' },
  { type: 'dpi_cycle', param: 0, label: 'DPI 循环' },
  { type: 'dpi_up', param: 0, label: 'DPI +' },
  { type: 'dpi_down', param: 0, label: 'DPI -' },
  { type: 'double_click', param: 1, label: '火力双击' },
  { type: 'media', param: 205, label: '播放 / 暂停' },
  { type: 'media', param: 226, label: '静音' },
  { type: 'media', param: 233, label: '音量 +' },
  { type: 'media', param: 234, label: '音量 -' },
  { type: 'disabled', param: 0, label: '禁用按键' },
];

function describeBinding(b: MouseButtonBinding): string {
  const hit = ACTION_OPTIONS.find((o) => o.type === b.actionType && o.param === b.param);
  if (hit) return hit.label;
  if (b.actionType === 'keyboard_key') return `键盘码 0x${b.param.toString(16)}`;
  return b.actionType;
}

export const MousePage: React.FC<{ deviceId: string }> = ({ deviceId }) => {
  const { devices, mouseConfigs, loadingConfig, savingConfig, loadMouseConfig, patchMouse } =
    useAppStore();
  const mouseConfig = mouseConfigs[deviceId];
  const summary = devices.find((d) => d.id === deviceId);

  const hasButtonRemap = Boolean(
    mouseConfig && mouseConfig.capabilities.hasButtonRemap !== false && mouseConfig.buttons.length > 0
  );
  const hasDpiOrPolling = Boolean(
    mouseConfig && (mouseConfig.capabilities.hasDpiStages || mouseConfig.capabilities.hasPollingRate)
  );
  const hasPowerTab = Boolean(
    mouseConfig && (mouseConfig.capabilities.hasBattery || mouseConfig.capabilities.hasSleepTimer)
  );

  const [tab, setTab] = useState<MouseTab>('buttons');
  const [selectedKeyId, setSelectedKeyId] = useState<number>(1);
  const [localDpi, setLocalDpi] = useState<Record<number, number>>({});

  useEffect(() => {
    if (mouseConfig) {
      const next: Record<number, number> = {};
      for (const s of mouseConfig.dpiStages) next[s.index] = s.value;
      setLocalDpi(next);
      if (!hasButtonRemap && tab === 'buttons') {
        setTab(hasDpiOrPolling ? 'dpi' : 'power');
      } else if (!hasDpiOrPolling && tab === 'dpi') {
        setTab('power');
      }
    }
  }, [mouseConfig, hasButtonRemap, hasDpiOrPolling, tab]);

  if (!mouseConfig) {
    return (
      <FluentDeviceLoading
        title={`正在读取 ${summary?.name ?? deviceId}`}
        subtitle="正在检测 HID 通道并读取 DPI 与设备配置..."
        icon={<MouseIcon className="w-5 h-5" />}
      />
    );
  }

  const isSleeping = mouseConfig.state === 'sleeping';
  const selectedButton =
    mouseConfig.buttons.find((b) => b.keyId === selectedKeyId) ?? mouseConfig.buttons[0];
  const tabOptions: { label: string; value: MouseTab }[] = [
    ...(hasButtonRemap ? [{ label: '按键映射', value: 'buttons' as const }] : []),
    ...(hasDpiOrPolling ? [{ label: 'DPI 与性能', value: 'dpi' as const }] : []),
    ...(hasPowerTab ? [{ label: '电量与休眠', value: 'power' as const }] : []),
  ];

  return (
    <div className="space-y-5 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[var(--fluent-accent)]/14 text-[var(--fluent-accent)] flex items-center justify-center">
            <MouseIcon className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-semibold">{summary?.name ?? deviceId}</h1>
              <BatteryRing battery={mouseConfig.battery} state={mouseConfig.state} variant="header" />
              {summary && (
                <ConnectionBadge
                  activeMode={summary.activeMode}
                  availableModes={summary.availableModes}
                  state={mouseConfig.state}
                />
              )}
            </div>
            <div className="text-xs text-[var(--fluent-text-muted)] mt-0.5">
              {summary?.model ?? '光学鼠标'} · {mouseConfig.protocolName} · 固件 {mouseConfig.firmwareVersion}
              {savingConfig && ' · 正在写入板载...'}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <FluentSegmented<MouseTab>
            value={tab}
            onChange={setTab}
            options={tabOptions}
          />
          <FluentButton
            disabled={loadingConfig}
            onClick={() => void loadMouseConfig(deviceId)}
          >
            {loadingConfig ? (
              <Win11ProgressRing size="xs" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            同步
          </FluentButton>
        </div>
      </div>

      {/* Sleeping Banner */}
      {isSleeping && (
        <GlassCard className="p-3.5 border-amber-500/35 bg-amber-500/10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs">
            <Moon className="w-4 h-4 text-amber-500 shrink-0" />
            <span>
              鼠标当前处于无线省电休眠状态（已展示缓存配置与电量）。轻移或点击鼠标后，点击右侧「同步」即可写入修改。
            </span>
          </div>
          <FluentButton onClick={() => void loadMouseConfig(deviceId)}>立即检测</FluentButton>
        </GlassCard>
      )}

      <div key={tab} className="fluent-tab-enter">
      {/* Tab 1: Buttons */}
      {tab === 'buttons' && hasButtonRemap && selectedButton && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <GlassCard className="lg:col-span-7 p-6 flex flex-col items-center justify-center relative min-h-[380px]">
            <div className="text-xs text-[var(--fluent-text-muted)] mb-3">
              点击鼠标示意图上的按键编号进行自定义
            </div>
            {/* Sleek vector silhouette of A950 */}
            <svg viewBox="0 0 260 340" className="w-60 h-80 drop-shadow-md">
              <defs>
                <linearGradient id="mouseBody" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="currentColor" stopOpacity="0.14" />
                  <stop offset="100%" stopColor="currentColor" stopOpacity="0.06" />
                </linearGradient>
              </defs>
              {/* Main shell */}
              <path
                d="M130,22 C76,22 52,65 50,126 C48,186 52,258 68,292 C82,318 106,326 130,326 C154,326 178,318 192,292 C208,258 212,186 210,126 C208,65 184,22 130,22 Z"
                fill="url(#mouseBody)"
                stroke="currentColor"
                strokeOpacity="0.24"
                strokeWidth="1.5"
              />
              {/* Center split line */}
              <line
                x1="130"
                y1="24"
                x2="130"
                y2="128"
                stroke="currentColor"
                strokeOpacity="0.2"
                strokeWidth="1.2"
              />
              <path
                d="M52,126 Q130,136 208,126"
                fill="none"
                stroke="currentColor"
                strokeOpacity="0.16"
                strokeWidth="1.2"
              />

              {/* Key 1: Left */}
              <g onClick={() => setSelectedKeyId(1)} className="cursor-pointer">
                <path
                  d="M128,24 C84,26 60,62 56,122 L128,124 Z"
                  fill={selectedKeyId === 1 ? 'var(--fluent-accent)' : 'transparent'}
                  fillOpacity={selectedKeyId === 1 ? 0.25 : 0}
                  className="hover:fill-[var(--fluent-accent)]/15 transition-all"
                />
                <circle
                  cx="92"
                  cy="74"
                  r="13"
                  fill={selectedKeyId === 1 ? 'var(--fluent-accent)' : 'rgba(128,128,140,0.35)'}
                />
                <text x="92" y="78" textAnchor="middle" fill="#fff" fontSize="11" fontWeight="600">
                  1
                </text>
              </g>

              {/* Key 2: Right */}
              <g onClick={() => setSelectedKeyId(2)} className="cursor-pointer">
                <path
                  d="M132,24 C176,26 200,62 204,122 L132,124 Z"
                  fill={selectedKeyId === 2 ? 'var(--fluent-accent)' : 'transparent'}
                  fillOpacity={selectedKeyId === 2 ? 0.25 : 0}
                  className="hover:fill-[var(--fluent-accent)]/15 transition-all"
                />
                <circle
                  cx="168"
                  cy="74"
                  r="13"
                  fill={selectedKeyId === 2 ? 'var(--fluent-accent)' : 'rgba(128,128,140,0.35)'}
                />
                <text x="168" y="78" textAnchor="middle" fill="#fff" fontSize="11" fontWeight="600">
                  2
                </text>
              </g>

              {/* Key 3: Wheel */}
              <g onClick={() => setSelectedKeyId(3)} className="cursor-pointer">
                <rect
                  x="120"
                  y="56"
                  width="20"
                  height="42"
                  rx="9"
                  fill={selectedKeyId === 3 ? 'var(--fluent-accent)' : 'rgba(128,128,140,0.45)'}
                />
                <text x="130" y="81" textAnchor="middle" fill="#fff" fontSize="11" fontWeight="600">
                  3
                </text>
              </g>

              {/* Key 6: DPI */}
              <g onClick={() => setSelectedKeyId(6)} className="cursor-pointer">
                <rect
                  x="122"
                  y="108"
                  width="16"
                  height="22"
                  rx="6"
                  fill={selectedKeyId === 6 ? 'var(--fluent-accent)' : 'rgba(128,128,140,0.45)'}
                />
                <text x="130" y="123" textAnchor="middle" fill="#fff" fontSize="10" fontWeight="600">
                  6
                </text>
              </g>

              {/* Key 5: Forward (upper side) */}
              <g onClick={() => setSelectedKeyId(5)} className="cursor-pointer">
                <rect
                  x="36"
                  y="138"
                  width="16"
                  height="34"
                  rx="6"
                  fill={selectedKeyId === 5 ? 'var(--fluent-accent)' : 'rgba(128,128,140,0.45)'}
                />
                <text x="44" y="159" textAnchor="middle" fill="#fff" fontSize="10" fontWeight="600">
                  5
                </text>
              </g>

              {/* Key 4: Back (lower side) */}
              <g onClick={() => setSelectedKeyId(4)} className="cursor-pointer">
                <rect
                  x="36"
                  y="180"
                  width="16"
                  height="34"
                  rx="6"
                  fill={selectedKeyId === 4 ? 'var(--fluent-accent)' : 'rgba(128,128,140,0.45)'}
                />
                <text x="44" y="201" textAnchor="middle" fill="#fff" fontSize="10" fontWeight="600">
                  4
                </text>
              </g>
            </svg>
          </GlassCard>

          <GlassCard className="lg:col-span-5 p-5 flex flex-col justify-between gap-4">
            <div className="space-y-4">
              <div>
                <div className="text-xs text-[var(--fluent-text-muted)]">当前选中按键</div>
                <div className="text-base font-semibold mt-0.5">
                  #{selectedButton.keyId} · {selectedButton.label}
                </div>
                <div className="text-xs text-[var(--fluent-accent)] mt-1">
                  当前功能：{describeBinding(selectedButton)}
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-medium text-[var(--fluent-text-muted)]">按键列表</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {mouseConfig.buttons.map((b) => (
                    <button
                      key={b.keyId}
                      type="button"
                      onClick={() => setSelectedKeyId(b.keyId)}
                      className={[
                        'px-2.5 py-2 rounded-lg text-left text-xs border transition-all cursor-pointer',
                        selectedKeyId === b.keyId
                          ? 'border-[var(--fluent-accent)] bg-[var(--fluent-accent)]/12'
                          : 'border-[var(--fluent-border)] bg-black/[0.02] dark:bg-white/[0.03] hover:bg-black/[0.05]',
                      ].join(' ')}
                    >
                      <div className="font-medium">
                        {b.keyId}. {b.label}
                      </div>
                      <div className="text-[11px] text-[var(--fluent-text-muted)] truncate">
                        {describeBinding(b)}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-medium text-[var(--fluent-text-muted)]">
                  分配新功能
                </div>
                <div className="grid grid-cols-2 gap-1.5 max-h-48 overflow-y-auto pr-1">
                  {ACTION_OPTIONS.map((opt) => {
                    const active =
                      selectedButton.actionType === opt.type && selectedButton.param === opt.param;
                    return (
                      <button
                        key={`${opt.type}-${opt.param}`}
                        type="button"
                        disabled={isSleeping || savingConfig}
                        onClick={() =>
                          void patchMouse(deviceId, {
                            type: 'button',
                            binding: {
                              ...selectedButton,
                              actionType: opt.type,
                              param: opt.param,
                            },
                          })
                        }
                        className={[
                          'px-2.5 py-1.5 rounded-md text-xs text-left border transition-all',
                          isSleeping ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer',
                          active
                            ? 'bg-[var(--fluent-accent)] text-white dark:text-[#111] border-transparent font-medium'
                            : 'border-[var(--fluent-border)] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]',
                        ].join(' ')}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </GlassCard>
        </div>
      )}

      {/* Tab 2: DPI & Sensor */}
      {tab === 'dpi' && hasDpiOrPolling && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <GlassCard className="lg:col-span-7 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Sliders className="w-4 h-4 text-[var(--fluent-accent)]" />
                <span>
                  DPI 档位调节 ({mouseConfig.dpiRange.min} – {mouseConfig.dpiRange.max})
                </span>
              </div>
              <span className="text-xs text-[var(--fluent-text-muted)]">
                当前激活：档位 {mouseConfig.activeStage}
              </span>
            </div>

            <div className="space-y-3">
              {mouseConfig.dpiStages.map((stage) => {
                const isActive = mouseConfig.activeStage === stage.index;
                const val = localDpi[stage.index] ?? stage.value;
                return (
                  <div
                    key={stage.index}
                    className={[
                      'p-3 rounded-xl border transition-all',
                      isActive
                        ? 'border-[var(--fluent-accent)] bg-[var(--fluent-accent)]/8'
                        : 'border-[var(--fluent-border)] bg-black/[0.02] dark:bg-white/[0.02]',
                    ].join(' ')}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <button
                        type="button"
                        disabled={isSleeping}
                        onClick={() =>
                          void patchMouse(deviceId, {
                            type: 'activeStage',
                            value: stage.index,
                          })
                        }
                        className="flex items-center gap-2 text-xs font-medium cursor-pointer"
                      >
                        <span
                          className="w-3 h-3 rounded-full"
                          style={{ backgroundColor: stage.color }}
                        />
                        <span>档位 {stage.index}</span>
                        {isActive && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] bg-[var(--fluent-accent)] text-white dark:text-[#111]">
                            使用中
                          </span>
                        )}
                      </button>
                      <span className="text-xs font-mono font-semibold">{val} DPI</span>
                    </div>
                    <input
                      type="range"
                      min={mouseConfig.dpiRange.min}
                      max={mouseConfig.dpiRange.max}
                      step={mouseConfig.dpiRange.step}
                      disabled={isSleeping}
                      value={val}
                      onChange={(e) =>
                        setLocalDpi((prev) => ({
                          ...prev,
                          [stage.index]: Number(e.target.value),
                        }))
                      }
                      onMouseUp={() =>
                        void patchMouse(deviceId, {
                          type: 'dpiStage',
                          stageIndex: stage.index,
                          value: localDpi[stage.index] ?? stage.value,
                        })
                      }
                      className="w-full fluent-range"
                    />
                  </div>
                );
              })}
            </div>
          </GlassCard>

          <GlassCard className="lg:col-span-5 p-5 space-y-5">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Activity className="w-4 h-4 text-[var(--fluent-accent)]" />
              <span>传感器与性能</span>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-medium">USB 回报率</div>
              <FluentSegmented<number>
                disabled={isSleeping}
                value={mouseConfig.pollingRate}
                onChange={(value) => void patchMouse(deviceId, { type: 'pollingRate', value })}
                options={mouseConfig.supportedPollingRates.map((hz) => ({
                  label: hz >= 1000 ? `${hz / 1000}K (${hz} Hz)` : `${hz} Hz`,
                  value: hz,
                }))}
              />
            </div>

            {mouseConfig.capabilities.hasSensorTuning && (
              <>
                <div className="space-y-2">
                  <div className="text-xs font-medium">静默高度 (LOD)</div>
                  <FluentSegmented<1 | 2>
                    disabled={isSleeping}
                    value={mouseConfig.sensor.lodMm}
                    onChange={(value) =>
                      void patchMouse(deviceId, { type: 'sensor', key: 'lodMm', value })
                    }
                    options={[
                      { label: '1 mm (低)', value: 1 },
                      { label: '2 mm (高)', value: 2 },
                    ]}
                  />
                </div>

                <div className="space-y-3 pt-1 border-t border-[var(--fluent-border)]">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-xs font-medium">MotionSync 同步</div>
                      <div className="text-[11px] text-[var(--fluent-text-muted)]">
                        对齐传感器采样与 USB 轮询帧
                      </div>
                    </div>
                    <FluentSwitch
                      disabled={isSleeping}
                      checked={mouseConfig.sensor.motionSync}
                      onChange={(v) =>
                        void patchMouse(deviceId, {
                          type: 'sensor',
                          key: 'motionSync',
                          value: v,
                        })
                      }
                    />
                  </div>

                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-xs font-medium">直线修正</div>
                      <div className="text-[11px] text-[var(--fluent-text-muted)]">
                        平滑水平/垂直微小抖动
                      </div>
                    </div>
                    <FluentSwitch
                      disabled={isSleeping}
                      checked={mouseConfig.sensor.angleSnapping}
                      onChange={(v) =>
                        void patchMouse(deviceId, {
                          type: 'sensor',
                          key: 'angleSnapping',
                          value: v,
                        })
                      }
                    />
                  </div>

                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-xs font-medium">波纹控制</div>
                      <div className="text-[11px] text-[var(--fluent-text-muted)]">
                        高 DPI 移动时减少轨迹锯齿
                      </div>
                    </div>
                    <FluentSwitch
                      disabled={isSleeping}
                      checked={mouseConfig.sensor.rippleControl}
                      onChange={(v) =>
                        void patchMouse(deviceId, {
                          type: 'sensor',
                          key: 'rippleControl',
                          value: v,
                        })
                      }
                    />
                  </div>
                </div>
              </>
            )}
          </GlassCard>
        </div>
      )}

      {/* Tab 3: Power */}
      {tab === 'power' && hasPowerTab && (
        <GlassCard className="p-6 space-y-5 max-w-2xl">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Zap className="w-4 h-4 text-[var(--fluent-accent)]" />
            <span>无线省电与休眠策略</span>
          </div>

          <div className="flex items-center justify-between p-5 rounded-xl bg-black/[0.03] dark:bg-white/[0.04] border border-[var(--fluent-border)]">
            <div className="space-y-1">
              <div className="text-xs text-[var(--fluent-text-muted)]">当前电池状态</div>
              <div className="text-base font-semibold">
                {mouseConfig.battery.charging
                  ? '正在充电中'
                  : mouseConfig.state === 'sleeping'
                    ? '无线休眠 (缓存电量)'
                    : '实时电量正常'}
              </div>
              <div className="text-xs text-[var(--fluent-text-muted)]">
                {mouseConfig.battery.charging
                  ? '已接入 USB 电源，电量持续充入'
                  : mouseConfig.state === 'sleeping'
                    ? '轻移或点击鼠标即可唤醒同步'
                    : `${mouseConfig.protocolName} 无线低功耗运行中`}
              </div>
            </div>
            <BatteryRing battery={mouseConfig.battery} state={mouseConfig.state} variant="hero" />
          </div>

          {mouseConfig.capabilities.hasSleepTimer !== false && (
            <div className="space-y-2">
              <div className="text-xs font-medium">闲置进入无线休眠时间</div>
              <FluentSegmented<number>
                disabled={isSleeping}
                value={mouseConfig.sleepSeconds}
                onChange={(value) => void patchMouse(deviceId, { type: 'sleepSeconds', value })}
                options={[
                  { label: '1 分钟', value: 60 },
                  { label: '3 分钟', value: 180 },
                  { label: '5 分钟', value: 300 },
                  { label: '10 分钟', value: 600 },
                  { label: '15 分钟', value: 900 },
                ]}
              />
            </div>
          )}
        </GlassCard>
      )}
      </div>
    </div>
  );
};
