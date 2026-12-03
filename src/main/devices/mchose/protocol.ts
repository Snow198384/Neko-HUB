import HID from 'node-hid';
import type { HidQueue } from '../../hid/HidQueue';

export function xorRange(buf: Uint8Array, start: number, endInclusive: number): number {
  let x = 0;
  for (let i = start; i <= endInclusive && i < buf.length; i++) {
    x ^= buf[i] ?? 0;
  }
  return x & 0xff;
}

export function sumRange(buf: Uint8Array, start: number, endInclusive: number): number {
  let s = 0;
  for (let i = start; i <= endInclusive && i < buf.length; i++) {
    s = (s + (buf[i] ?? 0)) & 0xff;
  }
  return s;
}

/** MCHOSE HID4D (ReportID 0x4D, 64B) for A7/A5 V3/K5/K7/R7 mice & CZ magnetic keyboards */
export function buildMchoseHid4d(cmd: number, len = 64): Uint8Array {
  const out = new Uint8Array(Math.max(9, len)).fill(0);
  out[0] = 0x4d;
  out[1] = 0x01; // version
  out[2] = 0x01; // flags: with XOR checksum
  out[3] = 0x00; // data len
  out[4] = cmd & 0xff;
  out[5] = (cmd >> 8) & 0xff;
  out[6] = 0x00; // bizCode
  out[7] = 0x00; // seq
  out[8] = xorRange(out, 2, 7);
  return out;
}

export function parseMchoseHid4d(
  buf: Uint8Array,
  expectedVid = 0
): { level: number; charging: boolean } | null {
  if (buf.length < 14) return null;
  if (buf[0] === 0xff || (buf[0] === 0x4d && buf[1] === 0xff)) return null;

  let p = -1;
  if (expectedVid !== 0) {
    const lo = expectedVid & 0xff;
    const hi = (expectedVid >> 8) & 0xff;
    for (let i = 0; i + 13 <= buf.length; i++) {
      if (buf[i] === lo && buf[i + 1] === hi) {
        p = i;
        break;
      }
    }
  }
  if (p < 0) {
    for (let i = 0; i + 17 <= buf.length; i++) {
      if (buf[i] === 0x00 && buf[i + 1] === 0x09) {
        p = i + 4;
        break;
      }
    }
  }
  if (p < 0 || p + 13 > buf.length) return null;

  const lvl = buf[p + 12] ?? 0;
  const chg = buf[p + 11] ?? 0;
  if (lvl === 0 || lvl > 100) return null;
  return { level: lvl, charging: chg === 1 };
}

/** MCHOSE MC Feature (ReportID 0x11, 21B bitwise-inverted ^ 0xFF) for M7 / L7 / A7 V2 */
export function buildMchoseM7(cmd = 0x06, len = 21): Uint8Array {
  const out = new Uint8Array(Math.max(2, len)).fill(0xff);
  out[0] = 0x11;
  out[1] = (cmd ^ 0xff) & 0xff;
  return out;
}

export function parseMchoseM7(
  buf: Uint8Array,
  expectedCmd = 0x06
): { level: number; charging: boolean; sleeping?: boolean } | null {
  if (buf.length < 13) return null;
  const invCmd = (expectedCmd ^ 0xff) & 0xff;
  let cmdIdx = -1;
  if ((buf[0] === 0x11 || buf[0] === 0x12) && buf[1] === invCmd) {
    cmdIdx = 1;
  } else if (buf[0] === invCmd) {
    cmdIdx = 0;
  } else {
    return null;
  }

  const base = cmdIdx + 1;
  if (base + 11 > buf.length) return null;
  const dec = new Uint8Array(buf.length - base);
  let allZero = true;
  for (let i = 0; i < dec.length; i++) {
    dec[i] = (buf[base + i] ^ 0xff) & 0xff;
    if (dec[i] !== 0) allZero = false;
  }
  if (allZero) return { level: 0, charging: false, sleeping: true };

  let lvl = dec[9] ?? 0;
  if (lvl === 0 || lvl > 100) {
    if (dec.length < 13 || dec[12] === 0 || dec[12] > 100) return null;
    lvl = dec[12];
  }
  return { level: lvl, charging: dec[10] === 1 };
}

/** MCHOSE QHW V3 (ReportID 0x4D, 32B, flags=0x03) for G87 V3 / K87 V3 / G98 V3 */
export function buildMchoseQhw(cmd: number, seq: number, len = 32): Uint8Array {
  const out = new Uint8Array(Math.max(9, len)).fill(0);
  out[0] = 0x4d;
  out[1] = 0x01;
  out[2] = 0x03; // QhwCmdQueueItem
  out[3] = 0x00;
  out[4] = cmd & 0xff;
  out[5] = (cmd >> 8) & 0xff;
  out[6] = 0x00;
  out[7] = seq & 0xff;
  out[8] = xorRange(out, 2, 7);
  return out;
}

export function parseMchoseQhw(
  buf: Uint8Array,
  expectedCmd: number,
  expectedSeq = 0
): { level: number; charging: boolean } | null {
  if (buf.length < 10) return null;
  const p = buf[0] === 0x4d && buf.length >= 11 ? buf.slice(1) : buf;
  if (p.length < 10) return null;
  if (p[0] !== 0x01 || (p[1] !== 0x03 && p[1] !== 0x01)) return null;
  const dlen = p[2] ?? 0;
  if (dlen === 0 || dlen + 8 > p.length) return null;
  const cmd = (p[3] ?? 0) | ((p[4] ?? 0) << 8);
  if (cmd !== expectedCmd || p[5] !== 0x00) return null;
  if (expectedSeq !== 0 && p[6] !== (expectedSeq & 0xff)) return null;
  const crc = xorRange(p, 1, 6 + dlen);
  if (crc !== p[7 + dlen]) return null;

  if (cmd === 0x0904 && dlen >= 2) {
    const chg = p[7] ?? 0;
    const lvl = p[8] ?? 0;
    if (chg > 2 || lvl === 0 || lvl > 100) return null;
    return { level: lvl, charging: chg === 1 };
  }
  return null;
}

/** Shared Bytech 20B 2.4G Keyboard Battery (ReportID 0x13, cmd 0x4A) */
export function buildBytech20Battery(): Uint8Array {
  const out = new Uint8Array(20).fill(0);
  out[0] = 0x13;
  out[1] = 0x4a;
  out[2] = 0x01;
  out[19] = sumRange(out, 0, 18); // 0x5E
  return out;
}

export function parseBytech20Battery(buf: Uint8Array): { level: number; charging: boolean } | null {
  if (buf.length < 6) return null;
  const d = buf[0] === 0x13 && buf.length >= 7 ? buf.slice(1) : buf;
  if (d.length < 6) return null;
  if (d[0] !== 0x4a || d[1] !== 0x01 || d[2] !== 0x00) return null;
  if (d[3] < 2 || d[3] > 14) return null;
  const lvl = d[4] ?? 0;
  if (lvl === 0 || lvl > 100) return null;
  const flags = d[5] ?? 0;
  return { level: lvl, charging: (flags & 0x01) !== 0 };
}

export class MchoseProtocol {
  private dev: HID.HID | null = null;
  private rxQueue: Uint8Array[] = [];
  private seq = 1;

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

  async queryHid4d(vid: number): Promise<{ level: number; charging: boolean } | null> {
    return this.queue.enqueue(async () => {
      this.open();
      for (const cmd of [0x0900, 0x0904]) {
        const pkt = buildMchoseHid4d(cmd, 64);
        this.rxQueue.length = 0;
        this.queue.emitTx(`${this.logTag}:hid4d`, pkt);
        this.dev!.write(Array.from(pkt));
        const deadline = Date.now() + 200;
        while (Date.now() < deadline) {
          await new Promise((r) => setTimeout(r, 15));
          for (let i = 0; i < this.rxQueue.length; i++) {
            const parsed = parseMchoseHid4d(this.rxQueue[i], vid);
            if (parsed) return parsed;
          }
        }
      }
      return null;
    });
  }

  async queryM7Feature(): Promise<{ level: number; charging: boolean; sleeping?: boolean } | null> {
    return this.queue.enqueue(async () => {
      this.open();
      const pkt = buildMchoseM7(0x06, 21);
      this.queue.emitTx(`${this.logTag}:m7feat`, pkt);
      this.dev!.sendFeatureReport(Array.from(pkt));
      await new Promise((r) => setTimeout(r, 35));
      const raw = Uint8Array.from(this.dev!.getFeatureReport(0x11, 21));
      this.queue.emitRx(`${this.logTag}:m7feat`, raw);
      return parseMchoseM7(raw, 0x06);
    });
  }

  async queryQhw(): Promise<{ level: number; charging: boolean } | null> {
    return this.queue.enqueue(async () => {
      this.open();
      const seq = (this.seq++ % 250) + 1;
      const pkt = buildMchoseQhw(0x0904, seq, 32);
      this.rxQueue.length = 0;
      this.queue.emitTx(`${this.logTag}:qhw`, pkt);
      this.dev!.write(Array.from(pkt));
      const deadline = Date.now() + 200;
      while (Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 15));
        for (const r of this.rxQueue) {
          const parsed = parseMchoseQhw(r, 0x0904, seq);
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
