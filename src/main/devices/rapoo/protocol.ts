import HID from 'node-hid';
import type { ConnectionMode } from '../../../shared/types';
import type { HidQueue } from '../../hid/HidQueue';

export const RAPOO_VID = 0x24ae;

export interface RapooModelMeta {
  mergeKey: string;
  name: string;
  mode: ConnectionMode;
}

export const RAPOO_KNOWN_MODELS: Record<number, RapooModelMeta> = {
  0x1200: { mergeKey: 'rapoo-vt9-air', name: '雷柏 VT9 Air', mode: 'dongle24g' },
  0x4400: { mergeKey: 'rapoo-vt9-air', name: '雷柏 VT9 Air', mode: 'wired' },
  0x1601: { mergeKey: 'rapoo-vt9-pro', name: '雷柏 VT9 Pro (4K V2M)', mode: 'dongle24g' },
  0x185a: { mergeKey: 'rapoo-vt9-pro', name: '雷柏 VT9 Pro', mode: 'dongle24g' },
  0x1b05: { mergeKey: 'rapoo-vt7-max-v2', name: '雷柏 VT7 MAX V2', mode: 'dongle24g' },
  0x4b05: { mergeKey: 'rapoo-vt7-max-v2', name: '雷柏 VT7 MAX V2', mode: 'wired' },
  0x1416: { mergeKey: 'rapoo-vt7-max', name: '雷柏 VT7 MAX', mode: 'dongle24g' },
  0x4616: { mergeKey: 'rapoo-vt7-max', name: '雷柏 VT7 MAX', mode: 'wired' },
  0x1470: { mergeKey: 'rapoo-vt7-max-master', name: '雷柏 VT7 MAX 大师版 V2', mode: 'dongle24g' },
  0x4670: { mergeKey: 'rapoo-vt7-max-master', name: '雷柏 VT7 MAX 大师版 V2', mode: 'wired' },
  0x14a1: { mergeKey: 'rapoo-vt0-air-max', name: '雷柏 VT0 Air MAX', mode: 'dongle24g' },
  0x46a1: { mergeKey: 'rapoo-vt0-air-max', name: '雷柏 VT0 Air MAX', mode: 'wired' },
  0x144a: { mergeKey: 'rapoo-vt0-max', name: '雷柏 VT0 MAX 大师版', mode: 'dongle24g' },
  0x464a: { mergeKey: 'rapoo-vt0-max', name: '雷柏 VT0 MAX 大师版', mode: 'wired' },
  0x186a: { mergeKey: 'rapoo-mt760-nl', name: '雷柏 MT760 NL 星闪版', mode: 'dongle24g' },
  0x4510: { mergeKey: 'rapoo-mt760-nl', name: '雷柏 MT760 NL 星闪版', mode: 'wired' },
};

export function lookupRapooModel(pid: number, productName?: string): RapooModelMeta {
  const known = RAPOO_KNOWN_MODELS[pid];
  if (known) return known;
  const isWired = (pid & 0xff00) >= 0x4000;
  return {
    mergeKey: `rapoo-${pid.toString(16)}`,
    name: productName?.trim() || `雷柏 Rapoo (${pid.toString(16).toUpperCase()})`,
    mode: isWired ? 'wired' : 'dongle24g',
  };
}

export function parseRapooR7Battery(
  buf: Uint8Array
): { level: number; charging: boolean; mode: ConnectionMode } | null {
  if (buf.length < 8) return null;
  let d = buf;
  if (buf[0] === 0x07 && buf.length >= 9) {
    d = buf.slice(1);
    if (d[0] === 0xb0 && d.length >= 9) {
      d = d.slice(1);
    }
  }
  if (d.length < 8) return null;
  const state = d[6] ?? 0;
  const pct = d[7] ?? 255;
  if ((state !== 1 && state !== 2 && state !== 3) || pct > 100) return null;
  if (state === 1 && pct === 0 && d[2] === 0 && d[3] === 0 && d[4] === 0 && d[5] === 0) return null;

  const link = d[0] & 0x0f;
  const mode: ConnectionMode = link === 2 ? 'wired' : 'dongle24g';
  return {
    level: pct,
    charging: state === 2,
    mode,
  };
}

export class RapooProtocol {
  private dev: HID.HID | null = null;
  private latest: { level: number; charging: boolean; mode: ConnectionMode } | null = null;

  constructor(
    private readonly logTag: string,
    private readonly path: string,
    private readonly queue: HidQueue
  ) {}

  open(): void {
    if (!this.dev) {
      this.dev = new HID.HID(this.path);
      this.dev.on('data', (buf: Buffer) => {
        const arr = Uint8Array.from(buf);
        this.queue.emitRx(`${this.logTag}:r7`, arr);
        const parsed = parseRapooR7Battery(arr);
        if (parsed) this.latest = parsed;
      });
      this.dev.on('error', (err: Error) => {
        this.queue.emitError(`${this.logTag}:r7`, err);
      });
    }
  }

  close(): void {
    try {
      this.dev?.close();
    } catch {
      /* ignore */
    }
    this.dev = null;
  }

  readBattery(): { level: number; charging: boolean; mode: ConnectionMode } | null {
    this.open();
    return this.latest;
  }
}
