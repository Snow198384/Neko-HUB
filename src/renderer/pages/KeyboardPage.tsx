import React, { useEffect, useRef, useState } from 'react';
import { Keyboard as KeyboardIcon, RefreshCw, Sliders, Sparkles } from 'lucide-react';
import type { KeyCapLayoutItem } from '../../shared/types';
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

type KbTab = 'keys' | 'lighting' | 'performance' | 'status';

const LIGHT_MODES = [
  { value: 6, name: '常亮' },
  { value: 1, name: '随波逐流' },
  { value: 2, name: '彩云纷飞' },
  { value: 3, name: '繁花落尽' },
  { value: 4, name: '光之审判' },
  { value: 5, name: '呼吸' },
  { value: 7, name: '踏雪无痕' },
  { value: 8, name: '峰起涟漪' },
  { value: 9, name: '步移景迁' },
  { value: 10, name: '按亮一点' },
  { value: 11, name: '百花齐放' },
  { value: 12, name: '流光溢彩' },
  { value: 13, name: '点点星辰' },
  { value: 14, name: '川流不息' },
  { value: 15, name: '雨落纷纷' },
  { value: 16, name: '左右逢源' },
  { value: 17, name: '重重叠叠' },
  { value: 18, name: '闪电惊情' },
];

const PRESET_COLORS = ['#67ccfb', '#ff4d4f', '#ff9f1c', '#fadb14', '#52c41a', '#a855f7', '#ec4899', '#ffffff'];

const SLEEP_LABELS = [
  { index: 0, label: '关闭' },
  { index: 1, label: '1 分钟' },
  { index: 2, label: '3 分钟' },
  { index: 3, label: '5 分钟' },
  { index: 4, label: '10 分钟' },
  { index: 5, label: '30 分钟' },
];

const QUICK_REMAPS: { label: string; value: [number, number, number] }[] = [
  { label: '禁用按键', value: [0, 0, 0] },
  { label: '静音', value: [48, 226, 0] },
  { label: '音量 +', value: [48, 233, 0] },
  { label: '音量 -', value: [48, 234, 0] },
  { label: '播放/暂停', value: [48, 205, 0] },
  { label: '上一曲', value: [48, 182, 0] },
  { label: '下一曲', value: [48, 181, 0] },
  { label: '计算器', value: [48, 146, 1] },
  { label: '我的电脑', value: [48, 148, 1] },
  { label: '主页', value: [48, 35, 2] },
  { label: 'Win 锁', value: [32, 0, 227] },
];

function formatKeyValue(val: [number, number, number], item: KeyCapLayoutItem): string {
  const hit = QUICK_REMAPS.find(
    (q) => q.value[0] === val[0] && q.value[1] === val[1] && q.value[2] === val[2]
  );
  if (hit) return hit.label;
  if (val[0] === 0 && val[1] === 0 && val[2] === 0) return '未分配';
  if (val[0] === item.defaultValue[0] && val[1] === item.defaultValue[1] && val[2] === item.defaultValue[2]) {
    return `${item.name} (默认)`;
  }
  return `HID [${val.join(', ')}]`;
}

export const KeyboardPage: React.FC<{ deviceId: string }> = ({ deviceId }) => {
  const { devices, keyboardConfigs, loadingConfig, savingConfig, loadKeyboardConfig, patchKeyboard } =
    useAppStore();
  const keyboardConfig = keyboardConfigs[deviceId];
  const summary = devices.find((d) => d.id === deviceId);

  const hasKeyRemap = Boolean(
    keyboardConfig && keyboardConfig.capabilities.hasKeyRemap !== false && keyboardConfig.layout.length > 0
  );
  const hasRgb = Boolean(keyboardConfig && keyboardConfig.capabilities.hasRgb);
  const hasPerformance = Boolean(
    keyboardConfig && keyboardConfig.capabilities.hasPerformanceTuning !== false
  );

  const [tab, setTab] = useState<KbTab>('keys');
  const [layer, setLayer] = useState<'default' | 'fn'>('default');
  const [selectedKeyIndex, setSelectedKeyIndex] = useState<number>(0);

  const [localColor, setLocalColor] = useState('#67ccfb');
  const [localLum, setLocalLum] = useState(4);
  const [localSpeed, setLocalSpeed] = useState(2);
  const throttleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingLightRef = useRef<Partial<{ color: string; chroma: boolean; luminance: number; speed: number }> | null>(null);

  useEffect(() => {
    if (keyboardConfig) {
      setLocalColor(keyboardConfig.lighting.color);
      setLocalLum(keyboardConfig.lighting.luminance);
      setLocalSpeed(keyboardConfig.lighting.speed);
      if (!hasKeyRemap && tab === 'keys') {
        setTab(hasRgb ? 'lighting' : 'status');
      } else if (!hasRgb && tab === 'lighting') {
        setTab('status');
      }
    }
  }, [keyboardConfig, hasKeyRemap, hasRgb, tab]);

  useEffect(() => {
    return () => {
      if (throttleTimerRef.current) clearTimeout(throttleTimerRef.current);
    };
  }, []);

  const scheduleLightPatch = (patch: Partial<{ color: string; chroma: boolean; luminance: number; speed: number }>) => {
    pendingLightRef.current = { ...(pendingLightRef.current ?? {}), ...patch };
    if (throttleTimerRef.current) return;
    throttleTimerRef.current = setTimeout(() => {
      throttleTimerRef.current = null;
      const toSend = pendingLightRef.current;
      pendingLightRef.current = null;
      if (toSend) {
        void patchKeyboard(deviceId, { type: 'lighting', value: toSend });
      }
    }, 100);
  };

  if (!keyboardConfig) {
    return (
      <FluentDeviceLoading
        title={`正在读取 ${summary?.name ?? deviceId}`}
        subtitle="正在同步键位矩阵与 RGB 灯效配置..."
        icon={<KeyboardIcon className="w-5 h-5" />}
      />
    );
  }

  const lightModes = keyboardConfig.lightModes.length > 0 ? keyboardConfig.lightModes : LIGHT_MODES;
  const lumMax = keyboardConfig.luminanceMax || 4;
  const spdMax = keyboardConfig.speedMax || 4;
  const isVia = Boolean(keyboardConfig.viaMeta);

  const tabOptions: { label: string; value: KbTab }[] = [
    ...(hasKeyRemap ? [{ label: '按键映射', value: 'keys' as const }] : []),
    ...(hasRgb ? [{ label: 'RGB 灯效', value: 'lighting' as const }] : []),
    ...(hasPerformance ? [{ label: '性能与偏好', value: 'performance' as const }] : []),
    ...(!hasKeyRemap && !hasRgb && !hasPerformance ? [{ label: '电量与状态', value: 'status' as const }] : []),
  ];

  const selectedKey =
    keyboardConfig.layout.find((k) => k.index === selectedKeyIndex) ?? keyboardConfig.layout[0];
  const currentKeyArray = layer === 'fn' ? keyboardConfig.fnKeys : keyboardConfig.defaultKeys;
  const selectedVal = selectedKey ? (currentKeyArray[selectedKey.index] ?? [0, 0, 0]) : ([0, 0, 0] as [number, number, number]);

  // Calculate bounding box of layout for responsive scaling
  const maxRight =
    keyboardConfig.layout.length > 0
      ? Math.max(...keyboardConfig.layout.map((k) => k.left + k.width)) + 20
      : 0;
  const maxBottom =
    keyboardConfig.layout.length > 0
      ? Math.max(...keyboardConfig.layout.map((k) => k.top + k.height)) + 18
      : 0;

  return (
    <div className="space-y-5 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[var(--fluent-accent)]/14 text-[var(--fluent-accent)] flex items-center justify-center">
            <KeyboardIcon className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-semibold">{summary?.name ?? deviceId}</h1>
              {keyboardConfig.capabilities.hasBattery && (
                <BatteryRing battery={keyboardConfig.battery} state={summary?.state} variant="header" />
              )}
              {summary && (
                <ConnectionBadge
                  activeMode={summary.activeMode}
                  availableModes={summary.availableModes}
                  state={summary.state}
                />
              )}
            </div>
            <div className="text-xs text-[var(--fluent-text-muted)] mt-0.5">
              {summary?.model ?? '机械键盘'} · {keyboardConfig.protocolName} · 固件 {keyboardConfig.firmwareVersion}
              {keyboardConfig.viaMeta && ` · ${keyboardConfig.viaMeta.layerCount} 层 (${keyboardConfig.viaMeta.rgbChannel})`}
              {savingConfig && ' · 正在同步至键盘...'}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <FluentSegmented<KbTab>
            value={tab}
            onChange={setTab}
            options={tabOptions}
          />
          <FluentButton
            disabled={loadingConfig}
            onClick={() => void loadKeyboardConfig(deviceId)}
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

      <div key={tab} className="fluent-tab-enter space-y-5">
      {/* Interactive Layout Preview (Shown when layout exists) */}
      {(tab === 'keys' || tab === 'lighting') && keyboardConfig.layout.length > 0 && (
        <GlassCard className="p-4 space-y-3 overflow-x-auto">
          <div className="flex items-center justify-between">
            <span className="text-xs text-[var(--fluent-text-muted)]">
              {tab === 'keys'
                ? '点击任意键帽修改映射（支持 默认层 / FN 层）'
                : '实时灯光色彩预览'}
            </span>
            {tab === 'keys' && (
              <FluentSegmented<'default' | 'fn'>
                value={layer}
                onChange={setLayer}
                options={[
                  { label: '默认层', value: 'default' },
                  { label: 'FN 组合层', value: 'fn' },
                ]}
              />
            )}
          </div>

          <div
            className="relative mx-auto rounded-xl border border-[var(--fluent-border)] bg-black/[0.04] dark:bg-black/30"
            style={{
              width: maxRight,
              height: maxBottom,
              minWidth: maxRight,
              boxShadow: keyboardConfig.lighting.enabled
                ? `inset 0 0 36px ${keyboardConfig.lighting.color}22`
                : undefined,
            }}
          >
            {keyboardConfig.layout.map((k) => {
              const isSelected = tab === 'keys' && selectedKeyIndex === k.index;
              const disabledFn = tab === 'keys' && layer === 'fn' && k.isFnDisable;
              const val = currentKeyArray[k.index] ?? [0, 0, 0];
              const isCustom =
                layer === 'default'
                  ? val[0] !== k.defaultValue[0] ||
                    val[1] !== k.defaultValue[1] ||
                    val[2] !== k.defaultValue[2]
                  : val[0] !== 0 || val[1] !== 0 || val[2] !== 0;

              return (
                <button
                  key={k.index}
                  type="button"
                  disabled={disabledFn}
                  onClick={() => tab === 'keys' && setSelectedKeyIndex(k.index)}
                  style={{
                    left: k.left,
                    top: k.top,
                    width: k.width,
                    height: k.height,
                    borderColor:
                      tab === 'lighting' && keyboardConfig.lighting.enabled
                        ? `${keyboardConfig.lighting.color}66`
                        : undefined,
                  }}
                  className={[
                    'absolute rounded-md border text-[10px] font-medium flex flex-col items-center justify-center leading-tight px-0.5 transition-all select-none',
                    disabledFn
                      ? 'opacity-35 cursor-not-allowed bg-black/[0.03] dark:bg-white/[0.02] border-transparent'
                      : 'cursor-pointer',
                    isSelected
                      ? 'bg-[var(--fluent-accent)] text-white dark:text-[#111] border-transparent shadow-sm scale-[1.03] z-10'
                      : 'bg-white/70 dark:bg-white/10 border-[var(--fluent-border)] hover:bg-white/95 dark:hover:bg-white/20 text-[var(--fluent-text)]',
                  ].join(' ')}
                >
                  <span className="truncate max-w-full">{k.name}</span>
                  {isCustom && !isSelected && (
                    <span className="w-1.5 h-1.5 rounded-full bg-[var(--fluent-accent)] mt-0.5" />
                  )}
                </button>
              );
            })}
          </div>
        </GlassCard>
      )}

      {/* Tab 1: Key Remap Panel */}
      {tab === 'keys' && hasKeyRemap && selectedKey && (
        <GlassCard className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs text-[var(--fluent-text-muted)]">
              当前编辑：{layer === 'fn' ? 'FN 组合层' : '默认层'} · 矩阵 #{selectedKey.index}
            </div>
            <div className="text-base font-semibold">
              键位「{selectedKey.name}」
            </div>
            <div className="text-xs text-[var(--fluent-accent)]">
              当前映射：{formatKeyValue(selectedVal, selectedKey)}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 max-w-2xl">
            <FluentButton
              variant="primary"
              disabled={savingConfig}
              onClick={() =>
                void patchKeyboard(deviceId, {
                  type: 'key',
                  layer,
                  keyIndex: selectedKey.index,
                  value: layer === 'fn' ? selectedKey.defaultFnValue : selectedKey.defaultValue,
                })
              }
            >
              恢复此键默认
            </FluentButton>
            {QUICK_REMAPS.map((r) => (
              <FluentButton
                key={r.label}
                disabled={savingConfig}
                onClick={() =>
                  void patchKeyboard(deviceId, {
                    type: 'key',
                    layer,
                    keyIndex: selectedKey.index,
                    value: r.value,
                  })
                }
              >
                {r.label}
              </FluentButton>
            ))}
          </div>
        </GlassCard>
      )}

      {/* Tab 2: RGB Lighting */}
      {tab === 'lighting' && hasRgb && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <GlassCard className="lg:col-span-7 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Sparkles className="w-4 h-4 text-[var(--fluent-accent)]" />
                <span>内置动态灯效</span>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <span>灯光总开关</span>
                <FluentSwitch
                  checked={keyboardConfig.lighting.enabled}
                  onChange={(enabled) =>
                    void patchKeyboard(deviceId, { type: 'lighting', value: { enabled } })
                  }
                />
              </div>
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
              {lightModes.map((m) => {
                const active = keyboardConfig.lighting.enabled && keyboardConfig.lighting.mode === m.value;
                return (
                  <button
                    key={m.value}
                    type="button"
                    onClick={() =>
                      void patchKeyboard(deviceId, {
                        type: 'lighting',
                        value: { enabled: true, mode: m.value },
                      })
                    }
                    className={[
                      'px-3 py-2 rounded-lg text-xs font-medium border text-left transition-all cursor-pointer',
                      active
                        ? 'bg-[var(--fluent-accent)] text-white dark:text-[#111] border-transparent shadow-xs'
                        : 'border-[var(--fluent-border)] bg-black/[0.02] dark:bg-white/[0.03] hover:bg-black/[0.05] dark:hover:bg-white/[0.07]',
                    ].join(' ')}
                  >
                    {m.name}
                  </button>
                );
              })}
            </div>
          </GlassCard>

          <GlassCard className="lg:col-span-5 p-5 space-y-4">
            <div className="text-sm font-semibold">灯光参数调节</div>

            {!isVia && (
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-xs font-medium">幻彩混色模式</div>
                  <div className="text-[11px] text-[var(--fluent-text-muted)]">
                    开启后自动流转多色渐变
                  </div>
                </div>
                <FluentSwitch
                  checked={keyboardConfig.lighting.chroma}
                  onChange={(chroma) =>
                    void patchKeyboard(deviceId, { type: 'lighting', value: { chroma } })
                  }
                />
              </div>
            )}

            <div className="space-y-2">
              <div className="text-xs font-medium">单色颜色</div>
              <div className="flex items-center gap-2 flex-wrap">
                {PRESET_COLORS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() =>
                      void patchKeyboard(deviceId, {
                        type: 'lighting',
                        value: { chroma: false, color: hex },
                      })
                    }
                    style={{ backgroundColor: hex }}
                    className={[
                      'w-6 h-6 rounded-full border cursor-pointer transition-transform hover:scale-110',
                      keyboardConfig.lighting.color.toLowerCase() === hex.toLowerCase() &&
                      !keyboardConfig.lighting.chroma
                        ? 'ring-2 ring-[var(--fluent-accent)] ring-offset-2 border-white'
                        : 'border-black/20',
                    ].join(' ')}
                  />
                ))}
                <input
                  type="color"
                  value={localColor}
                  onChange={(e) => {
                    const color = e.target.value;
                    setLocalColor(color);
                    scheduleLightPatch({ chroma: false, color });
                  }}
                  className="w-7 h-7 rounded cursor-pointer border-0 bg-transparent"
                  title="自定义 RGB 颜色"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span>亮度</span>
                <span className="font-mono">{localLum} / {lumMax}</span>
              </div>
              <input
                type="range"
                min={0}
                max={lumMax}
                step={1}
                value={localLum}
                onChange={(e) => {
                  const luminance = Number(e.target.value);
                  setLocalLum(luminance);
                  scheduleLightPatch({ luminance });
                }}
                className="w-full fluent-range"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <span>动态速度</span>
                <span className="font-mono">{localSpeed} / {spdMax}</span>
              </div>
              <input
                type="range"
                min={0}
                max={spdMax}
                step={1}
                value={localSpeed}
                onChange={(e) => {
                  const speed = Number(e.target.value);
                  setLocalSpeed(speed);
                  scheduleLightPatch({ speed });
                }}
                className="w-full fluent-range"
              />
            </div>

            {!isVia && (
              <div className="flex items-center justify-between pt-1">
                <span className="text-xs font-medium">灯效方向</span>
                <FluentSegmented<boolean>
                  value={keyboardConfig.lighting.direction}
                  onChange={(direction) =>
                    void patchKeyboard(deviceId, { type: 'lighting', value: { direction } })
                  }
                  options={[
                    { label: '正向', value: true },
                    { label: '反向', value: false },
                  ]}
                />
              </div>
            )}
          </GlassCard>
        </div>
      )}

      {/* Tab 3: Performance & Preferences */}
      {tab === 'performance' && hasPerformance && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <GlassCard className="p-5 space-y-5">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Sliders className="w-4 h-4 text-[var(--fluent-accent)]" />
              <span>性能与系统模式</span>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-medium">键盘回报率</div>
              <FluentSegmented<1000 | 500 | 250 | 125>
                value={keyboardConfig.performance.pollingRate}
                onChange={(pollingRate) =>
                  void patchKeyboard(deviceId, { type: 'performance', value: { pollingRate } })
                }
                options={[
                  { label: '125 Hz', value: 125 },
                  { label: '250 Hz', value: 250 },
                  { label: '500 Hz', value: 500 },
                  { label: '1000 Hz', value: 1000 },
                ]}
              />
            </div>

            <div className="space-y-2">
              <div className="text-xs font-medium">操作系统布局</div>
              <FluentSegmented<'win' | 'mac'>
                value={keyboardConfig.performance.osMode}
                onChange={(osMode) =>
                  void patchKeyboard(deviceId, { type: 'performance', value: { osMode } })
                }
                options={[
                  { label: 'Windows', value: 'win' },
                  { label: 'macOS', value: 'mac' },
                ]}
              />
            </div>

            <div className="space-y-2">
              <div className="text-xs font-medium">无线休眠时间</div>
              <div className="flex flex-wrap gap-1.5">
                {SLEEP_LABELS.map((opt) => (
                  <FluentButton
                    key={opt.index}
                    variant={
                      keyboardConfig.performance.sleepIndex === opt.index ? 'primary' : 'subtle'
                    }
                    onClick={() =>
                      void patchKeyboard(deviceId, {
                        type: 'performance',
                        value: { sleepIndex: opt.index },
                      })
                    }
                  >
                    {opt.label}
                  </FluentButton>
                ))}
              </div>
            </div>
          </GlassCard>

          <GlassCard className="p-5 space-y-4">
            <div className="text-sm font-semibold">快捷开关</div>

            <div className="flex items-center justify-between py-1">
              <div>
                <div className="text-xs font-medium">锁定 Win 键</div>
                <div className="text-[11px] text-[var(--fluent-text-muted)]">
                  游戏时防止误触弹出开始菜单
                </div>
              </div>
              <FluentSwitch
                checked={keyboardConfig.performance.lockWin}
                onChange={(lockWin) =>
                  void patchKeyboard(deviceId, { type: 'performance', value: { lockWin } })
                }
              />
            </div>

            <div className="flex items-center justify-between py-1">
              <div>
                <div className="text-xs font-medium">WASD 与方向键互换</div>
                <div className="text-[11px] text-[var(--fluent-text-muted)]">
                  将左手 WASD 映射为方向键
                </div>
              </div>
              <FluentSwitch
                checked={keyboardConfig.performance.wasdSwap}
                onChange={(wasdSwap) =>
                  void patchKeyboard(deviceId, { type: 'performance', value: { wasdSwap } })
                }
              />
            </div>

            <div className="flex items-center justify-between py-1">
              <div>
                <div className="text-xs font-medium">超低延迟扫描</div>
                <div className="text-[11px] text-[var(--fluent-text-muted)]">
                  缩短按键消抖延迟，提升触发响应
                </div>
              </div>
              <FluentSwitch
                checked={keyboardConfig.performance.lowLatency}
                onChange={(lowLatency) =>
                  void patchKeyboard(deviceId, { type: 'performance', value: { lowLatency } })
                }
              />
            </div>

            <div className="flex items-center justify-between py-1">
              <div>
                <div className="text-xs font-medium">6 键无冲模式</div>
                <div className="text-[11px] text-[var(--fluent-text-muted)]">
                  关闭时默认全键无冲 (NKRO)
                </div>
              </div>
              <FluentSwitch
                checked={keyboardConfig.performance.sixKeyRollover}
                onChange={(sixKeyRollover) =>
                  void patchKeyboard(deviceId, {
                    type: 'performance',
                    value: { sixKeyRollover },
                  })
                }
              />
            </div>
          </GlassCard>
        </div>
      )}
      {/* Tab 4: Telemetry Status (for battery-monitored wireless keyboards) */}
      {tab === 'status' && (
        <GlassCard className="p-6 space-y-4 max-w-2xl">
          <div className="text-sm font-semibold">设备电量与协议状态</div>
          <div className="flex items-center justify-between p-5 rounded-xl bg-black/[0.03] dark:bg-white/[0.04] border border-[var(--fluent-border)]">
            <div className="space-y-1">
              <div className="text-xs text-[var(--fluent-text-muted)]">当前电池状态</div>
              <div className="text-base font-semibold">
                {keyboardConfig.battery.charging
                  ? '正在充电中'
                  : summary?.state === 'sleeping'
                    ? '无线休眠 (缓存电量)'
                    : '实时电量正常'}
              </div>
              <div className="text-xs text-[var(--fluent-text-muted)]">
                协议引擎：{keyboardConfig.protocolName} · 仅启用只读安全电量遥测，不写入固件配置
              </div>
            </div>
            <BatteryRing battery={keyboardConfig.battery} state={summary?.state} variant="hero" />
          </div>
        </GlassCard>
      )}
      </div>
    </div>
  );
};
