import HID from 'node-hid';
import type { HidQueue } from '../../hid/HidQueue';

export const RONGYUAN_VIDS = new Set([0x3151, 0x38ee]);

export function buildRongYuanF7(): Uint8Array {
  const out = new Uint8Array(65).fill(0);
  out[0] = 0x00;
  out[1] = 0xf7;
  return out;
}

export function parseRongYuanF7(buf: Uint8Array): { level: number; charging: boolean } | null {
  if (buf.length < 7) return null;
  let d = buf;
  if (
    buf.length >= 8 &&
    (buf[0] === 0x00 || buf[0] === 0x03) &&
    ((buf[5] === 0x01 && buf[7] === 0x01) ||
      (buf[1] <= 0x01 && buf[6] === 0x01 && buf[7] >= 1 && buf[7] <= 3))
  ) {
    d = buf.slice(1);
  }
  if (d.length < 7) return null;

  // Legacy format: d[4]==1 && d[6]==1 -> d[1]=pct, d[3]=charging
  if (d[4] === 0x01 && d[6] === 0x01) {
    const pct = d[1] ?? 255;
    if (pct === 0 || pct > 100 || (d[3] ?? 2) > 1) return null;
    return { level: pct, charging: d[3] === 1 };
  }

  // V2 format: d[0]<=1 && d[5]==1 && d[6] in 1..3 -> d[2]=pct
  if (d[0] <= 0x01 && d[5] === 0x01 && d[6] >= 1 && d[6] <= 3) {
    const pct = d[2] ?? 255;
    if (pct === 0 || pct > 100) return null;
    return { level: pct, charging: d[6] === 2 };
  }

  return null;
}

export class RongYuanProtocol {
  private dev: HID.HID | null = null;

  constructor(
    private readonly logTag: string,
    private readonly path: string,
    private readonly queue: HidQueue
  ) {}

  open(): void {
    if (!this.dev) {
      this.dev = new HID.HID(this.path);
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

  async getBattery(): Promise<{ level: number; charging: boolean } | null> {
    return this.queue.enqueue(async () => {
      this.open();
      const pkt = buildRongYuanF7();
      this.queue.emitTx(`${this.logTag}:f7`, pkt);
      this.dev!.sendFeatureReport(Array.from(pkt));
      await new Promise((r) => setTimeout(r, 30));
      const raw = Uint8Array.from(this.dev!.getFeatureReport(0x00, 65));
      this.queue.emitRx(`${this.logTag}:f7`, raw);
      return parseRongYuanF7(raw);
    });
  }
}
