import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Cpu,
  Keyboard,
  Mouse,
  Radar,
  RefreshCw,
  Search,
} from 'lucide-react';
import { useAppStore } from '../stores/useAppStore';
import { FluentButton, GlassCard, Win11ProgressRing } from '../components/fluent/FluentUI';

type FilterKind = 'all' | 'mouse' | 'keyboard' | 'mchose' | 'aula' | 'atk';

export const ProtocolsPage: React.FC = () => {
  const {
    protocolCatalog,
    supportedDevices,
    rawHidDevices,
    scanningRawHid,
    loadProtocolCatalog,
    scanRawHid,
  } = useAppStore();

  const [showRawScanner, setShowRawScanner] = useState(false);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterKind>('all');

  useEffect(() => {
    if (protocolCatalog.length === 0 || supportedDevices.length === 0) {
      void loadProtocolCatalog();
    }
  }, [protocolCatalog.length, supportedDevices.length, loadProtocolCatalog]);

  const filteredModels = useMemo(() => {
    const q = search.trim().toLowerCase();
    return supportedDevices.filter((item) => {
      if (filter === 'mouse' && item.kind !== 'mouse') return false;
      if (filter === 'keyboard' && item.kind !== 'keyboard') return false;
      if (filter === 'mchose' && !item.brand.includes('迈从')) return false;
      if (filter === 'aula' && !item.brand.includes('狼蛛')) return false;
      if (filter === 'atk' && !/ATK|VXE|VGN/i.test(item.brand)) return false;
      if (!q) return true;
      return (
        item.brand.toLowerCase().includes(q) ||
        item.model.toLowerCase().includes(q) ||
        item.protocolName.toLowerCase().includes(q) ||
        item.vidPid.toLowerCase().includes(q)
      );
    });
  }, [supportedDevices, search, filter]);

  const toggleScanner = () => {
    const next = !showRawScanner;
    setShowRawScanner(next);
    if (next && rawHidDevices.length === 0) {
      void scanRawHid();
    }
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-[var(--fluent-text)] tracking-tight">
            协议与支持库
          </h1>
          <p className="text-xs text-[var(--fluent-text-muted)] mt-1">
            内置 {protocolCatalog.length} 大主流 HID 驱动协议引擎，覆盖迈从、狼蛛、ATK、VXE、VGN、雷柏、罗技、雷蛇、达尔优及 QMK/VIA 等外设。
          </p>
        </div>
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-full text-xs border border-[var(--fluent-border)] bg-black/[0.03] dark:bg-white/[0.04]">
          <Cpu className="w-3.5 h-3.5 text-[var(--fluent-accent)]" />
          <span>
            {protocolCatalog.length} 套协议引擎 · {supportedDevices.length} 款已适配型号
          </span>
        </div>
      </div>

      {/* Protocol Engine Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {protocolCatalog.map((entry) => (
          <GlassCard key={entry.id} className="p-5 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-[var(--fluent-accent)]/14 text-[var(--fluent-accent)] flex items-center justify-center shrink-0">
                    {entry.kind === 'mouse' ? (
                      <Mouse className="w-4 h-4" />
                    ) : (
                      <Keyboard className="w-4 h-4" />
                    )}
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-[var(--fluent-text)]">{entry.name}</div>
                    <div className="text-[11px] text-[var(--fluent-text-muted)]">{entry.transport}</div>
                  </div>
                </div>
                <span
                  className={[
                    'px-2 py-0.5 rounded-full text-[10px] font-medium shrink-0 inline-flex items-center gap-1',
                    entry.status === 'verified-hw'
                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border border-emerald-500/25'
                      : 'bg-[var(--fluent-accent)]/12 text-[var(--fluent-accent)] border border-[var(--fluent-accent)]/25',
                  ].join(' ')}
                >
                  <CheckCircle2 className="w-3 h-3" />
                  {entry.status === 'verified-hw' ? '实机已验证' : '协议已内置'}
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {entry.brands.map((b) => (
                  <span
                    key={b}
                    className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-black/[0.04] dark:bg-white/[0.06] border border-[var(--fluent-border)]"
                  >
                    {b}
                  </span>
                ))}
              </div>

              <div className="space-y-1">
                <div className="text-[11px] font-medium text-[var(--fluent-text-muted)]">代表型号</div>
                <ul className="text-xs text-[var(--fluent-text)] space-y-0.5">
                  {entry.sampleModels.map((m) => (
                    <li key={m} className="truncate">• {m}</li>
                  ))}
                </ul>
              </div>

              <div className="flex flex-wrap gap-1.5 pt-1">
                {entry.features.map((f) => (
                  <span
                    key={f}
                    className="px-2 py-0.5 rounded-full text-[10px] text-[var(--fluent-text-muted)] bg-black/[0.03] dark:bg-white/[0.04] border border-[var(--fluent-border)]"
                  >
                    {f}
                  </span>
                ))}
              </div>
            </div>

            <div className="pt-2.5 border-t border-[var(--fluent-border)] flex items-center justify-between text-[11px] text-[var(--fluent-text-muted)] gap-2">
              <span className="truncate font-mono">{entry.matchSummary}</span>
              <span className="shrink-0 opacity-75">{entry.sourceRef}</span>
            </div>
          </GlassCard>
        ))}
      </div>

      {/* Supported Models Searchable Directory */}
      <GlassCard className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-sm font-semibold text-[var(--fluent-text)]">
              已适配型号清单 ({filteredModels.length} / {supportedDevices.length})
            </div>
            <div className="text-[11px] text-[var(--fluent-text-muted)]">
              支持按品牌、型号、协议或 VID:PID 筛选检索
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[var(--fluent-text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="搜索迈从 / 狼蛛 / ATK / 型号..."
                className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-[var(--fluent-border)] bg-black/[0.03] dark:bg-white/[0.05] text-[var(--fluent-text)] focus:outline-none focus:border-[var(--fluent-accent)] w-52"
              />
            </div>

            <div className="flex flex-wrap gap-1">
              {(
                [
                  { id: 'all', label: '全部' },
                  { id: 'mchose', label: '迈从' },
                  { id: 'aula', label: '狼蛛' },
                  { id: 'atk', label: 'ATK·VXE·VGN' },
                  { id: 'mouse', label: '鼠标' },
                  { id: 'keyboard', label: '键盘' },
                ] as const
              ).map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setFilter(pill.id)}
                  className={[
                    'px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer border',
                    filter === pill.id
                      ? 'bg-[var(--fluent-accent)] text-white dark:text-[#111] border-transparent'
                      : 'border-[var(--fluent-border)] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]',
                  ].join(' ')}
                >
                  {pill.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto border border-[var(--fluent-border)] rounded-xl max-h-96 overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-black/[0.04] dark:bg-white/[0.05] text-[var(--fluent-text-muted)] sticky top-0 backdrop-blur-sm">
              <tr>
                <th className="px-3 py-2 font-medium">品牌</th>
                <th className="px-3 py-2 font-medium">型号 / 系列</th>
                <th className="px-3 py-2 font-medium">类型</th>
                <th className="px-3 py-2 font-medium">协议引擎</th>
                <th className="px-3 py-2 font-medium">VID:PID</th>
                <th className="px-3 py-2 font-medium">能力等级</th>
                <th className="px-3 py-2 font-medium">验证状态</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--fluent-border)]">
              {filteredModels.map((item) => (
                <tr key={item.id} className="hover:bg-black/[0.02] dark:hover:bg-white/[0.02]">
                  <td className="px-3 py-2 font-medium whitespace-nowrap">{item.brand}</td>
                  <td className="px-3 py-2">{item.model}</td>
                  <td className="px-3 py-2 text-[var(--fluent-text-muted)] whitespace-nowrap">
                    {item.kind === 'mouse' ? '鼠标' : '键盘'}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">{item.protocolName}</td>
                  <td className="px-3 py-2 font-mono text-[11px] text-[var(--fluent-text-muted)] whitespace-nowrap">
                    {item.vidPid}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    <span
                      className={[
                        'px-2 py-0.5 rounded-full text-[10px]',
                        item.capabilityTier === 'full-rw'
                          ? 'bg-[var(--fluent-accent)]/12 text-[var(--fluent-accent)]'
                          : 'bg-black/[0.05] dark:bg-white/[0.08] text-[var(--fluent-text-muted)]',
                      ].join(' ')}
                    >
                      {item.capabilityTier === 'full-rw' ? '完整读写' : '电量监控'}
                    </span>
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    <span
                      className={[
                        'px-2 py-0.5 rounded-full text-[10px]',
                        item.verificationStatus === 'verified-hw'
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                          : 'bg-sky-500/12 text-sky-600 dark:text-sky-300',
                      ].join(' ')}
                    >
                      {item.verificationStatus === 'verified-hw' ? '实机已测通' : '单测已通过'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </GlassCard>

      {/* Collapsible Raw HID Interface Diagnostics */}
      <GlassCard className="p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={toggleScanner}
            className="flex items-center gap-2 text-sm font-semibold text-[var(--fluent-text)] cursor-pointer"
          >
            {showRawScanner ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
            <Radar className="w-4 h-4 text-[var(--fluent-accent)]" />
            <span>本机 HID 接口探测（调试新外设 VID / PID）</span>
          </button>

          {showRawScanner && (
            <FluentButton disabled={scanningRawHid} onClick={() => void scanRawHid()}>
              {scanningRawHid ? <Win11ProgressRing size="xs" /> : <RefreshCw className="w-3.5 h-3.5" />}
              重新探测
            </FluentButton>
          )}
        </div>

        {showRawScanner && (
          <div className="overflow-x-auto border border-[var(--fluent-border)] rounded-xl">
            <table className="w-full text-left text-xs">
              <thead className="bg-black/[0.03] dark:bg-white/[0.04] text-[var(--fluent-text-muted)]">
                <tr>
                  <th className="px-3 py-2 font-medium">VID:PID</th>
                  <th className="px-3 py-2 font-medium">UsagePage:Usage</th>
                  <th className="px-3 py-2 font-medium">设备名称</th>
                  <th className="px-3 py-2 font-medium">厂商</th>
                  <th className="px-3 py-2 font-medium">Neko HUB 匹配</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--fluent-border)]">
                {rawHidDevices.map((d, idx) => (
                  <tr key={`${d.vendorId}-${d.productId}-${d.usagePage}-${d.usage}-${idx}`} className="hover:bg-black/[0.02] dark:hover:bg-white/[0.02]">
                    <td className="px-3 py-2 font-mono">
                      {d.vendorId.toString(16).padStart(4, '0').toUpperCase()}:
                      {d.productId.toString(16).padStart(4, '0').toUpperCase()}
                    </td>
                    <td className="px-3 py-2 font-mono text-[var(--fluent-text-muted)]">
                      0x{d.usagePage.toString(16).padStart(4, '0').toUpperCase()}:0x
                      {d.usage.toString(16).padStart(4, '0').toUpperCase()}
                    </td>
                    <td className="px-3 py-2 max-w-[200px] truncate">{d.product}</td>
                    <td className="px-3 py-2 max-w-[140px] truncate text-[var(--fluent-text-muted)]">{d.manufacturer}</td>
                    <td className="px-3 py-2">
                      {d.matchedProtocolId ? (
                        <span className="px-2 py-0.5 rounded-full text-[10px] bg-emerald-500/15 text-emerald-600 dark:text-emerald-300">
                          {d.matchedDeviceName} ({d.matchedProtocolId})
                        </span>
                      ) : (
                        <span className="text-[11px] text-[var(--fluent-text-muted)]">未匹配</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </GlassCard>
    </div>
  );
};
