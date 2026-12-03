import HID from 'node-hid';
import type { HidQueue } from '../../hid/HidQueue';

export function compxChecksum(bytes: Uint8Array, len = bytes.length): number {
  let sum = 0;
  for (let i = 0; i < len - 1; i++) sum += bytes[i];
  return (85 - (sum & 0xff)) & 0xff;
}

export function buildCompxPacket(cmd: number, fill?: (pkt: Uint8Array) => void): Uint8Array {
  const pkt = new Uint8Array(17).fill(0);
  pkt[0] = 0x08;
  pkt[1] = cmd;
  if (fill) fill(pkt);
  pkt[16] = compxChecksum(pkt);
  return pkt;
}

export function parseCompxBattery(payload: Uint8Array): { level: number; charging: boolean; voltageMv?: number } | null {
  if (payload.length < 7) return null;
  const level = Math.max(0, Math.min(100, payload[5] ?? 0));
  const charging = payload[6] === 1;
  const rawMv = ((payload[7] ?? 0) << 8) | (payload[8] ?? 0);
  const voltageMv = rawMv >= 2500 && rawMv <= 5000 ? rawMv : undefined;
  return { level, charging, voltageMv };
}

export function encodePaw3395Dpi(dpi: number): { lo: number; hi: number } {
  const clamped = Math.max(50, Math.min(26000, Math.round(dpi / 50) * 50));
  const step = Math.max(0, Math.min(519, Math.round(clamped / 50) - 1));
  return { lo: step & 0xff, hi: (step >> 8) & 0xff };
}

export function decodePaw3395Dpi(lo: number, hi: number): number {
  const step = ((hi & 0xff) << 8) | (lo & 0xff);
  return Math.max(50, Math.min(26000, (step + 1) * 50));
}

export function compxRateIdToHz(id: number): number {
  switch (id) {
    case 0x08:
      return 125;
    case 0x04:
      return 250;
    case 0x02:
      return 500;
    case 0x01:
      return 1000;
    case 0x10:
      return 2000;
    case 0x20:
      return 4000;
    case 0x40:
      return 8000;
    default:
      return 1000;
  }
}

export function compxHzToRateId(hz: number): number {
  switch (hz) {
    case 125:
      return 0x08;
    case 250:
      return 0x04;
    case 500:
      return 0x02;
    case 1000:
      return 0x01;
    case 2000:
      return 0x10;
    case 4000:
      return 0x20;
    case 8000:
      return 0x40;
    default:
      return 0x01;
  }
}

export class CompxProtocol {
  private featDev: HID.HID | null = null;
  private inDev: HID.HID | null = null;
  private rxQueue: Uint8Array[] = [];

  constructor(
    private readonly logTag: string,
    private readonly featPath: string,
    private readonly inPath: string | null,
    private readonly queue: HidQueue
  ) {}

  open(): void {
    if (!this.featDev) {
      this.featDev = new HID.HID(this.featPath);
    }
    if (this.inPath && !this.inDev) {
      this.inDev = new HID.HID(this.inPath);
      this.inDev.on('data', (buf: Buffer) => {
        const arr = Uint8Array.from(buf);
        this.queue.emitRx(`${this.logTag}:in`, arr);
        this.rxQueue.push(arr);
        if (this.rxQueue.length > 32) this.rxQueue.shift();
      });
      this.inDev.on('error', (err: Error) => {
        this.queue.emitError(`${this.logTag}:in`, err);
      });
    }
  }

  close(): void {
    try {
      this.featDev?.close();
    } catch {
      /* ignore */
    }
    try {
      this.inDev?.close();
    } catch {
      /* ignore */
    }
    this.featDev = null;
    this.inDev = null;
    this.rxQueue = [];
  }

  private async sendCmd(cmd: number, fill?: (pkt: Uint8Array) => void, waitMs = 240): Promise<Uint8Array | null> {
    return this.queue.enqueue(async () => {
      this.open();
      const pkt = buildCompxPacket(cmd, fill);

      this.rxQueue.length = 0;
      this.queue.emitTx(`${this.logTag}:feat`, pkt);
      this.featDev!.sendFeatureReport(Array.from(pkt));

      const deadline = Date.now() + waitMs;
      while (Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 15));
        const idx = this.rxQueue.findIndex(
          (r) => ((r[0] === 0x08 || r[0] === 0x09) && r[1] === cmd) || r[0] === cmd
        );
        if (idx >= 0) {
          const raw = this.rxQueue.splice(idx, 1)[0];
          return raw[0] === 0x08 || raw[0] === 0x09 ? raw.slice(1) : raw;
        }
      }
      return null;
    });
  }

  async checkActive(): Promise<boolean> {
    const res = await this.sendCmd(0x03, undefined, 140);
    if (!res) return false;
    return res[5] === 1;
  }

  async getBattery(): Promise<{ level: number; charging: boolean; voltageMv?: number } | null> {
    const res = await this.sendCmd(0x04, undefined, 160);
    if (!res) return null;
    return parseCompxBattery(res);
  }

  async getFirmwareVersion(): Promise<string> {
    const res = await this.sendCmd(0x12, undefined, 180);
    if (!res || res[1] !== 0) return '01.00';
    const ver = ((res[5] ?? 0) << 8) | (res[6] ?? 0);
    if (ver === 0) return '01.00';
    return `${((ver >> 8) & 0xff).toString(16).padStart(2, '0')}.${(ver & 0xff).toString(16).padStart(2, '0')}`;
  }

  async getActiveProfile(): Promise<number> {
    const res = await this.sendCmd(0x0e, undefined, 160);
    return res ? (res[5] ?? 0) + 1 : 1;
  }

  async getBuffer(start: number, end: number): Promise<Uint8Array | null> {
    const out: number[] = [];
    for (let addr = start; addr <= end; addr += 10) {
      const len = Math.min(10, end - addr + 1);
      const res = await this.sendCmd(
        0x08,
        (p) => {
          p[3] = (addr >> 8) & 0xff;
          p[4] = addr & 0xff;
          p[5] = len;
        },
        240
      );
      if (!res || res[1] !== 0) return null;
      for (let i = 0; i < len; i++) out.push(res[5 + i] ?? 0);
    }
    return Uint8Array.from(out);
  }

  async setBuffer(start: number, data: Uint8Array | number[]): Promise<boolean> {
    const bytes = data instanceof Uint8Array ? data : Uint8Array.from(data);
    for (let offset = 0; offset < bytes.length; offset += 10) {
      const addr = start + offset;
      const len = Math.min(10, bytes.length - offset);
      const res = await this.sendCmd(
        0x07,
        (p) => {
          p[3] = (addr >> 8) & 0xff;
          p[4] = addr & 0xff;
          p[5] = len;
          for (let i = 0; i < len; i++) p[6 + i] = bytes[offset + i];
        },
        260
      );
      if (!res) return false;
    }
    return true;
  }
}
