import React, { useState } from 'react';
import { ChevronDown, Code2, Layers, Palette, Play, Puzzle } from 'lucide-react';
import type { GlassMaterial, ThemeMode } from '../../shared/types';
import { useAppStore } from '../stores/useAppStore';
import { FluentButton, FluentSegmented, FluentSwitch, GlassCard } from '../components/fluent/FluentUI';

export const SettingsPage: React.FC = () => {
  const {
    appearance,
    updateAppearance,
    extensions,
    introEnabled,
    setIntroEnabled,
    replayIntro,
  } = useAppStore();

  const [devExpanded, setDevExpanded] = useState(false);

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div>
        <h1 className="text-xl font-semibold text-[var(--fluent-text)] tracking-tight">
          外观与系统设置
        </h1>
        <p className="text-xs text-[var(--fluent-text-muted)] mt-1">
          自定义 Windows 11 磨砂玻璃质感、主题配色与开发者调试选项。
        </p>
      </div>

      {/* Appearance Card */}
      <GlassCard className="p-5 space-y-5">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <Palette className="w-4 h-4 text-[var(--fluent-accent)]" />
          <span>主题与毛玻璃材质</span>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-2 border-b border-[var(--fluent-border)]">
          <div>
            <div className="text-[13px] font-medium">颜色模式</div>
            <div className="text-xs text-[var(--fluent-text-muted)]">
              选择浅色、深色或自动跟随 Windows 11 系统主题
            </div>
          </div>
          <FluentSegmented<ThemeMode>
            value={appearance.theme}
            onChange={(theme) => void updateAppearance({ ...appearance, theme })}
            options={[
              { label: '跟随系统', value: 'system' },
              { label: '浅色', value: 'light' },
              { label: '深色', value: 'dark' },
            ]}
          />
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-1">
          <div>
            <div className="text-[13px] font-medium">窗口背景材质</div>
            <div className="text-xs text-[var(--fluent-text-muted)]">
              推荐使用 Mica 云母（硬件预缓存、拖动零卡顿）；Acrylic 为实时背景模糊
            </div>
          </div>
          <FluentSegmented<GlassMaterial>
            value={appearance.material}
            onChange={(material) => void updateAppearance({ ...appearance, material })}
            options={[
              { label: 'Mica 云母', value: 'mica' },
              { label: 'Mica Alt', value: 'tabbed' },
              { label: 'Acrylic 磨砂', value: 'acrylic' },
              { label: '纯色', value: 'none' },
            ]}
          />
        </div>
      </GlassCard>

      {/* Collapsible Developer Debug Card (Collapsed by default) */}
      <GlassCard className="overflow-hidden">
        <button
          type="button"
          onClick={() => setDevExpanded((v) => !v)}
          className="w-full p-5 flex items-center justify-between gap-3 text-left hover:bg-black/[0.025] dark:hover:bg-white/[0.03] transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-[var(--fluent-accent)]/12 text-[var(--fluent-accent)] flex items-center justify-center shrink-0">
              <Code2 className="w-4 h-4" />
            </div>
            <div>
              <div className="text-sm font-semibold text-[var(--fluent-text)]">开发者调试</div>
              <div className="text-xs text-[var(--fluent-text-muted)] mt-0.5">
                启动动画开关与重播预览、预留拓展模块插槽
              </div>
            </div>
          </div>
          <ChevronDown
            className={[
              'w-4 h-4 text-[var(--fluent-text-muted)] transition-transform duration-250 ease-[cubic-bezier(0.16,1,0.3,1)] shrink-0',
              devExpanded ? 'rotate-180' : 'rotate-0',
            ].join(' ')}
          />
        </button>

        <div
          className={[
            'grid transition-all duration-250 ease-[cubic-bezier(0.16,1,0.3,1)]',
            devExpanded ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0',
          ].join(' ')}
        >
          <div className="overflow-hidden">
            <div className="px-5 pb-5 pt-2 space-y-5 border-t border-[var(--fluent-border)]">
              {/* Intro Splash Toggle & Replay */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 pb-4 border-b border-[var(--fluent-border)]">
                <div>
                  <div className="text-[13px] font-medium">启动开场动画</div>
                  <div className="text-xs text-[var(--fluent-text-muted)]">
                    启动时播放 2s「极光星光」开场过渡，关闭后可秒开进入工作台
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <FluentButton onClick={replayIntro}>
                    <Play className="w-3 h-3" />
                    重播预览
                  </FluentButton>
                  <FluentSwitch checked={introEnabled} onChange={setIntroEnabled} />
                </div>
              </div>

              {/* Reserved Extension Slots */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-[13px] font-semibold">
                    <Puzzle className="w-4 h-4 text-[var(--fluent-accent)]" />
                    <span>预留拓展模块插槽</span>
                  </div>
                  <span className="text-[11px] text-[var(--fluent-text-muted)] inline-flex items-center gap-1">
                    <Layers className="w-3.5 h-3.5" />
                    契约已就绪 · 后续按需接入
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {extensions.map((ext) => (
                    <GlassCard key={ext.id} subtle className="p-4 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[13px] font-medium">{ext.name}</span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-black/[0.05] dark:bg-white/[0.08] text-[var(--fluent-text-muted)] border border-[var(--fluent-border)]">
                          {ext.status === 'active' ? '已启用' : '接口预留'}
                        </span>
                      </div>
                      <p className="text-xs text-[var(--fluent-text-muted)] leading-relaxed">
                        {ext.description}
                      </p>
                      <div className="text-[11px] font-mono text-[var(--fluent-accent)] opacity-85 pt-0.5">
                        {ext.contractName}
                      </div>
                    </GlassCard>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </GlassCard>
    </div>
  );
};
