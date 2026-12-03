import React from 'react';
import { ArrowRight, BellRing, Wrench } from 'lucide-react';
import { useAppStore } from '../stores/useAppStore';
import { FluentButton, FluentSwitch, GlassCard } from '../components/fluent/FluentUI';

export const BatteryPage: React.FC = () => {
  const { traySettings, updateTraySettings, setActivePage } = useAppStore();

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div>
        <h1 className="text-xl font-semibold text-[var(--fluent-text)] tracking-tight">
          电量显示与任务栏电量条
        </h1>
        <p className="text-xs text-[var(--fluent-text-muted)] mt-1">
          任务栏悬浮电量显示模块正在重构优化中，当前版本已暂时关闭以保证系统稳定与零卡顿。
        </p>
      </div>

      {/* WIP Hero Card */}
      <GlassCard className="p-8 flex flex-col items-center text-center gap-4">
        <div className="w-14 h-14 rounded-2xl bg-amber-500/12 border border-amber-500/25 text-amber-500 flex items-center justify-center">
          <Wrench className="w-7 h-7" />
        </div>

        <div className="space-y-2 max-w-md">
          <div className="inline-flex items-center gap-2">
            <h2 className="text-base font-semibold text-[var(--fluent-text)]">
              任务栏电量显示 · 开发中...
            </h2>
            <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-500/12 text-amber-600 dark:text-amber-300 border border-amber-500/25">
              开发中
            </span>
          </div>
          <p className="text-xs text-[var(--fluent-text-muted)] leading-relaxed">
            为避免透明悬浮窗口在部分 Windows 11 桌面环境下偶发卡死或无法消失，任务栏电量条与悬停卡片已暂时停用并进入重构阶段，后续版本将重新上线。
          </p>
          <p className="text-xs text-[var(--fluent-text-muted)] leading-relaxed">
            您仍可在左侧边栏、「我的设备」总览以及系统托盘菜单中实时查看所有外设电量。
          </p>
        </div>

        <FluentButton variant="primary" onClick={() => setActivePage('home')}>
          查看我的设备
          <ArrowRight className="w-3.5 h-3.5" />
        </FluentButton>
      </GlassCard>

      {/* General Background & Notification Settings */}
      <GlassCard className="p-5 space-y-5">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <BellRing className="w-4 h-4 text-[var(--fluent-accent)]" />
          <span>后台驻留与低电量提醒</span>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-2 border-b border-[var(--fluent-border)]">
          <div>
            <div className="text-[13px] font-medium">关闭窗口时驻留后台并释放内存</div>
            <div className="text-xs text-[var(--fluent-text-muted)]">
              关闭主界面后保留系统托盘锚点，点击即可恢复主界面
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
              无线外设电量降至阈值（{traySettings.lowBatteryThreshold}%）及以下时发送一次 Windows 提示通知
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
