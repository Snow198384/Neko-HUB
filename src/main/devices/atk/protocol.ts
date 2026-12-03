import HID from 'node-hid';
import type { HidQueue } from '../../hid/HidQueue';

/** ATK nRF54L15 64B (UP=0xFF05 / 0xFF04) */
export function buildAtk54L15Battery(): Uint8Array {
  const out = new Uint8Array(64).fill(0);
  out[0] = 0x08;
  out[1] = 0x7d;
  out[2] = 0x72;
  out[3] = 0x02;
  out[4] = 0x00;
  out[5] = 0x01;
  out[6] = 0x07;
  out[7] = 0x01;
  return out;
}

export function parseAtk54L15Battery(buf: Uint8Array): { level: number; charging: boolean } | null {
  if (buf.length < 8) return null;
  const d = buf[0] === 0x00 && buf.length >= 9 && buf[2] === 0x72 ? buf.slice(1) : buf;
  if (d.length < 8 || d[1] !== 0x72 || d[5] !== 0x07) return null;
  const pct = d[7] ?? 255;
  if (pct > 100) return null;
  return { level: pct, charging: false };
}

/** ATK MouseInfo 64B (UP=0xFFA0 / 0xFF88, cmd 0x13) */
export function buildAtkMouseInfo(reportId = 0x08): Uint8Array {
  const out = new Uint8Array(64).fill(0);
  out[0] = reportId & 0xff;
  out[1] = 0x13;
  return out;
}

export function parseAtkMouseInfo(buf: Uint8Array): { level: number; charging: boolean } | null {
  if (buf.length < 20) return null;
  const r = buf[0] !== 0x13 && buf.length >= 21 && buf[1] === 0x13 ? buf.slice(1) : buf;
  if (r.length < 20 || r[0] !== 0x13 || r[2] !== 0x00) return null;
  const pct = r[17] ?? 255;
  if (pct > 100) return null;
  const charging = r[16] === 1 && r[18] !== 1;
  return { level: pct, charging };
}

export class AtkProtocol {
  private dev: HID.HID | null = null;
  private rxQueue: Uint8Array[] = [];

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
        this.queue.emitRx(`${this.logTag}:in`, arr);
        this.rxQueue.push(arr);
        if (this.rxQueue.length > 32) this.rxQueue.shift();
      });
      this.dev.on('error', (err: Error) => {
        this.queue.emitError(`${this.logTag}:in`, err);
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
    this.rxQueue = [];
  }

  async query54L15(): Promise<{ level: number; charging: boolean } | null> {
    return this.queue.enqueue(async () => {
      this.open();
      const pkt = buildAtk54L15Battery();
      this.rxQueue.length = 0;
      this.queue.emitTx(`${this.logTag}:54l15`, pkt);
      this.dev!.write(Array.from(pkt));
      const deadline = Date.now() + 200;
      while (Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 15));
        for (const r of this.rxQueue) {
          const parsed = parseAtk54L15Battery(r);
          if (parsed) return parsed;
        }
      }
      return null;
    });
  }

  async queryMouseInfo(): Promise<{ level: number; charging: boolean } | null> {
    return this.queue.enqueue(async () => {
      this.open();
      for (const rid of [11, 8, 6]) {
        const pkt = buildAtkMouseInfo(rid);
        this.rxQueue.length = 0;
        this.queue.emitTx(`${this.logTag}:mouseinfo`, pkt);
        this.dev!.write(Array.from(pkt));
        const deadline = Date.now() + 160;
        while (Date.now() < deadline) {
          await new Promise((r) => setTimeout(r, 15));
          for (const r of this.rxQueue) {
            const parsed = parseAtkMouseInfo(r);
            if (parsed) return parsed;
          }
        }
      }
      return null;
    });
  }
}
