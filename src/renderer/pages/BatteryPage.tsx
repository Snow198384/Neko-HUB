import React from 'react';
import { BatteryCharging, BellRing, Keyboard, Mouse, Pin, RefreshCw } from 'lucide-react';
import type { TrayIconStyle } from '../../shared/types';
import { useAppStore } from '../stores/useAppStore';
import {
  BatteryRing,
  ConnectionBadge,
  FluentButton,
  FluentSegmented,
  FluentSwitch,
  GlassCard,
  Win11ProgressRing,
} from '../components/fluent/FluentUI';

export const BatteryPage: React.FC = () => {
  const {
    devices,
    scanningDevices,
    traySettings,
    updateTraySettings,
    togglePinDevice,
    refreshDevices,
  } = useAppStore();

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-[var(--fluent-text)] tracking-tight">
            电量显示
          </h1>
          <p className="text-xs text-[var(--fluent-text-muted)] mt-1">
            查看各外设实时电量，并将独立电量图标固定至 Windows 任务栏右下角。
          </p>
        </div>
        <FluentButton disabled={scanningDevices} onClick={() => void refreshDevices()}>
          {scanningDevices ? (
            <Win11ProgressRing size="xs" />
          ) : (
            <RefreshCw className="w-3.5 h-3.5" />
          )}
          {scanningDevices ? '刷新中' : '刷新电量'}
        </FluentButton>
      </div>

      {/* Device Battery & Pin to Taskbar List */}
      <GlassCard className="p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <BatteryCharging className="w-4 h-4 text-[var(--fluent-accent)]" />
            <span>外设实时电量与任务栏固定</span>
          </div>
          <span className="text-[11px] text-[var(--fluent-text-muted)] inline-flex items-center gap-1">
            <Pin className="w-3 h-3" />
            支持同时固定多台设备
          </span>
        </div>

        {devices.length === 0 ? (
          <div className="py-8 text-center text-xs text-[var(--fluent-text-muted)] border border-dashed border-[var(--fluent-border)] rounded-xl">
            暂未检测到已连接的无线外设，请连接后点击右上角「刷新电量」。
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {devices.map((dev) => {
              const isPinned = traySettings.pinnedDeviceIds.includes(dev.id);
              return (
                <GlassCard key={dev.id} subtle className="p-4 flex flex-col justify-between gap-4">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-[var(--fluent-accent)]/12 border border-[var(--fluent-accent)]/20 text-[var(--fluent-accent)] flex items-center justify-center shrink-0">
                        {dev.kind === 'mouse' ? (
                          <Mouse className="w-5 h-5" />
                        ) : (
                          <Keyboard className="w-5 h-5" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[var(--fluent-text)] truncate">
                          {dev.name}
                        </div>
                        <div className="mt-1">
                          <ConnectionBadge
                            activeMode={dev.activeMode}
                            availableModes={dev.availableModes}
                            state={dev.state}
                          />
                        </div>
                      </div>
                    </div>

                    <BatteryRing battery={dev.battery} state={dev.state} variant="card" />
                  </div>

                  <div className="pt-3 border-t border-[var(--fluent-border)] flex items-center justify-between">
                    <span className="text-xs text-[var(--fluent-text-muted)]">
                      {isPinned ? '已固定独立电量图标到任务栏' : '固定独立电量图标到任务栏'}
                    </span>
                    <FluentSwitch
                      checked={isPinned}
                      onChange={() => void togglePinDevice(dev.id)}
                    />
                  </div>
                </GlassCard>
              );
            })}
          </div>
        )}
      </GlassCard>

      {/* Tray Style & Background Power Saving Settings */}
      <GlassCard className="p-5 space-y-5">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <BellRing className="w-4 h-4 text-[var(--fluent-accent)]" />
          <span>任务栏图标样式与后台节能</span>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-2 border-b border-[var(--fluent-border)]">
          <div>
            <div className="text-[13px] font-medium">任务栏固定图标样式</div>
            <div className="text-xs text-[var(--fluent-text-muted)]">
              切换任务栏右下角已固定设备的电量显示风格（托盘右键菜单也可同步切换）
            </div>
          </div>
          <FluentSegmented<TrayIconStyle>
            value={traySettings.iconStyle}
            onChange={(iconStyle) => void updateTraySettings({ iconStyle })}
            options={[
              { label: '极简高清数字', value: 'number' },
              { label: 'Neko 迷你圆环', value: 'ring' },
            ]}
          />
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-2 border-b border-[var(--fluent-border)]">
          <div>
            <div className="text-[13px] font-medium">关闭窗口时驻留托盘并释放内存</div>
            <div className="text-xs text-[var(--fluent-text-muted)]">
              关闭窗口后销毁界面进程并降频轮询（0% CPU），点击托盘图标可瞬间恢复
            </div>
          </div>
          <FluentSwitch
            checked={traySettings.closeToTray}
            onChange={(closeToTray) => void updateTraySettings({ closeToTray })}
          />
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-1">
          <div>
            <div className="text-[13px] font-medium">低电量系统通知提醒</div>
            <div className="text-xs text-[var(--fluent-text-muted)]">
              无线外设电量降至 15% 及以下时发送一次 Windows 提示通知
            </div>
          </div>
          <FluentSwitch
            checked={traySettings.lowBatteryNotify}
            onChange={(lowBatteryNotify) => void updateTraySettings({ lowBatteryNotify })}
          />
        </div>
      </GlassCard>
    </div>
  );
};
