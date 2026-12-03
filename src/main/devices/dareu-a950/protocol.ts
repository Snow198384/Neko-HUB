import HID from 'node-hid';
import type { HidQueue } from '../../hid/HidQueue';
import type { MouseButtonBinding } from '../../../shared/types';

export const DAREU_VID = 0x260d;
export const A950_24G_PID = 0x1074;
export const A950_WIRED_PID = 0x1084;

export function compxChecksum(bytes: Uint8Array, len = bytes.length): number {
  let sum = 0;
  for (let i = 0; i < len - 1; i++) sum += bytes[i];
  return (85 - (sum & 0xff)) & 0xff;
}

export class A950Protocol {
  private featDev: HID.HID | null = null;
  private inDev: HID.HID | null = null;
  private rxQueue: Uint8Array[] = [];

  constructor(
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
        this.queue.emitRx('a950:in', arr);
        this.rxQueue.push(arr);
        if (this.rxQueue.length > 32) this.rxQueue.shift();
      });
      this.inDev.on('error', (err: Error) => {
        this.queue.emitError('a950:in', err);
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

  private async sendCmd(cmd: number, fill?: (pkt: Uint8Array) => void, waitMs = 260): Promise<Uint8Array | null> {
    return this.queue.enqueue(async () => {
      this.open();
      const pkt = new Uint8Array(17).fill(0);
      pkt[0] = 0x08;
      pkt[1] = cmd;
      if (fill) fill(pkt);
      pkt[16] = compxChecksum(pkt);

      this.rxQueue.length = 0;
      this.queue.emitTx('a950:feat', pkt);
      this.featDev!.sendFeatureReport(Array.from(pkt));

      const deadline = Date.now() + waitMs;
      while (Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 15));
        const idx = this.rxQueue.findIndex(
          (r) => ((r[0] === 0x08 || r[0] === 0x09) && r[1] === cmd) || r[0] === cmd
        );
        if (idx >= 0) {
          const raw = this.rxQueue.splice(idx, 1)[0];
          // Normalize to 16-byte payload (without reportId)
          return raw[0] === 0x08 || raw[0] === 0x09 ? raw.slice(1) : raw;
        }
      }
      return null;
    });
  }

  async checkActive(): Promise<boolean> {
    const res = await this.sendCmd(0x03, undefined, 140);
    if (!res) return false;
    // Online when payload[5] === 1 (some firmwares echo 1 at [4] when awake? check both [5]===1)
    return res[5] === 1;
  }

  async getBattery(): Promise<{ level: number; charging: boolean } | null> {
    const res = await this.sendCmd(0x04, undefined, 160);
    if (!res) return null;
    const level = Math.max(0, Math.min(100, res[5] ?? 0));
    const charging = res[6] === 1;
    return { level, charging };
  }

  async getFirmwareVersion(): Promise<string> {
    const res = await this.sendCmd(0x12, undefined, 180);
    if (!res || res[1] !== 0) return '01.02';
    const ver = ((res[5] ?? 0) << 8) | (res[6] ?? 0);
    if (ver === 0) return '01.02';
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

  async setButtonAssign(binding: MouseButtonBinding): Promise<boolean> {
    const four = new Uint8Array(4).fill(0);
    let extKey: Uint8Array | null = null;

    switch (binding.actionType) {
      case 'disabled':
        four[0] = 0;
        break;
      case 'mouse_button': {
        four[0] = 1;
        const bit = Math.max(0, Math.min(4, (binding.param || 1) - 1));
        four[1] = 1 << bit;
        break;
      }
      case 'dpi_cycle':
        four[0] = 2;
        four[1] = 1;
        break;
      case 'dpi_up':
        four[0] = 2;
        four[1] = 2;
        break;
      case 'dpi_down':
        four[0] = 2;
        four[1] = 3;
        break;
      case 'double_click':
        four[0] = 4;
        four[1] = 1;
        four[2] = 2;
        break;
      case 'keyboard_key': {
        four[0] = 5;
        const mod = binding.modifiers ?? 0;
        const key = binding.param & 0xff;
        if (mod > 0) {
          extKey = new Uint8Array(14).fill(0);
          extKey[0] = 4;
          extKey[1] = 128;
          extKey[2] = mod;
          extKey[4] = 129;
          extKey[5] = key;
          extKey[7] = 64;
          extKey[8] = mod;
          extKey[10] = 65;
          extKey[11] = key;
          extKey[13] = compxChecksum(extKey);
        } else {
          extKey = new Uint8Array(8).fill(0);
          extKey[0] = 2;
          extKey[1] = 129;
          extKey[2] = key;
          extKey[4] = 65;
          extKey[5] = key;
          extKey[7] = compxChecksum(extKey);
        }
        break;
      }
      case 'media': {
        four[0] = 5;
        const lo = binding.param & 0xff;
        const hi = (binding.param >> 8) & 0xff;
        extKey = new Uint8Array([2, 130, lo, hi, 66, lo, hi, 0]);
        extKey[7] = compxChecksum(extKey);
        break;
      }
    }
    four[3] = compxChecksum(four);

    const addr = 96 + 4 * (binding.keyId - 1);
    const ok = await this.setBuffer(addr, four);
    if (!ok) return false;
    if (extKey) {
      const extAddr = 256 + 32 * (binding.keyId - 1);
      return await this.setBuffer(extAddr, extKey);
    }
    return true;
  }
}
