import HID from 'node-hid';
import type { HidQueue } from '../../hid/HidQueue';
import { buildBytech20Battery, parseBytech20Battery } from '../mchose/protocol';

/** AULA SC580 Feature (ReportID 0x0F, 33B) */
export function buildAulaSc580Battery(wired: boolean): Uint8Array {
  const out = new Uint8Array(33).fill(0);
  out[0] = 0x0f;
  out[1] = wired ? 0x00 : 0x01;
  out[2] = 0x30; // CDevSprime::GetPower
  out[5] = 0x01;
  return out;
}

export function parseAulaSc580Battery(
  buf: Uint8Array
): { level: number; charging: boolean; offline?: boolean } | null {
  if (buf.length < 16 || buf[0] !== 0x0f) return null;
  if (buf[3] === 0x02) return { level: 0, charging: false, offline: true };
  if (buf[3] !== 0x00) return null;
  const pct = buf[14] ?? 0;
  if (pct === 0 || pct > 100) return null;
  return { level: pct, charging: (buf[15] ?? 0) !== 0 };
}

/** AULA SC900 Pro 8K & INCOTT G23/G24 Pro (PixArt 093A:522C/622C, Input Report 0x09) */
export function parsePixart09Battery(buf: Uint8Array): { level: number; charging: boolean } | null {
  if (buf.length < 3 || buf[0] !== 0x09) return null;
  if ((buf[2] >> 4) >= 6 || (buf[2] & 0x0f) > 6) return null;
  const charging = (buf[1] & 0x80) !== 0;
  const level = buf[1] & 0x7f;
  if (level > 100) return null;
  return { level, charging };
}

/** AULA Hub AA 10 Keyboard (F87 Pro V2 / F75, 33B or 65B) */
export function buildAulaKbdAaBattery(len = 33): Uint8Array {
  const out = new Uint8Array(Math.max(33, len)).fill(0);
  out[0] = 0x00;
  out[1] = 0xaa;
  out[2] = 0x10;
  out[3] = 0x18;
  return out;
}

export function parseAulaKbdAaBattery(buf: Uint8Array): { level: number; charging: boolean } | null {
  const d = buf[0] === 0x00 && buf.length >= 28 && buf[1] === 0x55 ? buf.slice(1) : buf;
  if (d.length < 27 || d[0] !== 0x55 || d[1] !== 0x10) return null;
  const p = d.slice(8);
  const level = p[17] ?? 255;
  if (level > 100) return null;
  return { level, charging: (p[18] ?? 0) !== 0 };
}

export class AulaProtocol {
  private dev: HID.HID | null = null;
  private rxQueue: Uint8Array[] = [];
  private passiveBattery: { level: number; charging: boolean } | null = null;

  constructor(
    private readonly logTag: string,
    private readonly path: string,
    private readonly queue: HidQueue,
    private readonly passiveMode = false
  ) {}

  open(): void {
    if (!this.dev) {
      this.dev = new HID.HID(this.path);
      this.dev.on('data', (buf: Buffer) => {
        const arr = Uint8Array.from(buf);
        this.queue.emitRx(`${this.logTag}:in`, arr);
        if (this.passiveMode) {
          const parsed = parsePixart09Battery(arr);
          if (parsed) this.passiveBattery = parsed;
        } else {
          this.rxQueue.push(arr);
          if (this.rxQueue.length > 32) this.rxQueue.shift();
        }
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

  getPassiveBattery(): { level: number; charging: boolean } | null {
    this.open();
    return this.passiveBattery;
  }

  async querySc580(wired: boolean): Promise<{ level: number; charging: boolean; offline?: boolean } | null> {
    return this.queue.enqueue(async () => {
      this.open();
      const pkt = buildAulaSc580Battery(wired);
      this.queue.emitTx(`${this.logTag}:sc580`, pkt);
      this.dev!.sendFeatureReport(Array.from(pkt));
      for (let i = 0; i < 3; i++) {
        await new Promise((r) => setTimeout(r, i === 0 ? 25 : 80));
        const raw = Uint8Array.from(this.dev!.getFeatureReport(0x0f, 33));
        this.queue.emitRx(`${this.logTag}:sc580`, raw);
        const parsed = parseAulaSc580Battery(raw);
        if (parsed) return parsed;
      }
      return null;
    });
  }

  async queryKbdAa(len = 33): Promise<{ level: number; charging: boolean } | null> {
    return this.queue.enqueue(async () => {
      this.open();
      const pkt = buildAulaKbdAaBattery(len);
      this.rxQueue.length = 0;
      this.queue.emitTx(`${this.logTag}:aa10`, pkt);
      this.dev!.write(Array.from(pkt));
      const deadline = Date.now() + 200;
      while (Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 15));
        for (const r of this.rxQueue) {
          const parsed = parseAulaKbdAaBattery(r);
          if (parsed) return parsed;
        }
      }
      return null;
    });
  }

  async queryBytech20(): Promise<{ level: number; charging: boolean } | null> {
    return this.queue.enqueue(async () => {
      this.open();
      const pkt = buildBytech20Battery();
      this.rxQueue.length = 0;
      this.queue.emitTx(`${this.logTag}:bytech20`, pkt);
      this.dev!.write(Array.from(pkt));
      const deadline = Date.now() + 200;
      while (Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 15));
        for (const r of this.rxQueue) {
          const parsed = parseBytech20Battery(r);
          if (parsed) return parsed;
        }
      }
      return null;
    });
  }
}
