import HID from 'node-hid';
import type { HidQueue } from '../../hid/HidQueue';

export const VIA_USAGE_PAGE = 0xff60;
export const VIA_USAGE_ID = 0x0061;

export const VIA_CMD_GET_PROTOCOL_VERSION = 0x01;
export const VIA_CMD_DYNAMIC_KEYMAP_GET_KEYCODE = 0x04;
export const VIA_CMD_DYNAMIC_KEYMAP_SET_KEYCODE = 0x05;
export const VIA_CMD_CUSTOM_SET_VALUE = 0x07;
export const VIA_CMD_CUSTOM_GET_VALUE = 0x08;
export const VIA_CMD_CUSTOM_SAVE = 0x09;
export const VIA_CMD_GET_LAYER_COUNT = 0x11;

export const VIA_CHANNEL_RGBLIGHT = 0x02;
export const VIA_CHANNEL_RGB_MATRIX = 0x03;

export const VIA_RGB_BRIGHTNESS = 1;
export const VIA_RGB_EFFECT = 2;
export const VIA_RGB_SPEED = 3;
export const VIA_RGB_COLOR = 4;

/** Builds a 33-byte Windows node-hid write packet (0x00 ReportID + 32-byte VIA payload). */
export function buildViaPacket(cmd: number, ...args: number[]): Uint8Array {
  const pkt = new Uint8Array(33).fill(0);
  pkt[0] = 0x00;
  pkt[1] = cmd & 0xff;
  for (let i = 0; i < args.length && 2 + i < 33; i++) {
    pkt[2 + i] = args[i] & 0xff;
  }
  return pkt;
}

export function parseViaVersion(payload: Uint8Array): string {
  const ver = ((payload[1] ?? 0) << 8) | (payload[2] ?? 0);
  return `v${ver}`;
}

export function buildViaKeycodeGet(layer: number, row: number, col: number): Uint8Array {
  return buildViaPacket(VIA_CMD_DYNAMIC_KEYMAP_GET_KEYCODE, layer, row, col);
}

export function buildViaKeycodeSet(layer: number, row: number, col: number, keycode: number): Uint8Array {
  return buildViaPacket(
    VIA_CMD_DYNAMIC_KEYMAP_SET_KEYCODE,
    layer,
    row,
    col,
    (keycode >> 8) & 0xff,
    keycode & 0xff
  );
}

export function buildViaRgbGet(channel: number, valueId: number): Uint8Array {
  return buildViaPacket(VIA_CMD_CUSTOM_GET_VALUE, channel, valueId);
}

export function buildViaRgbSet(channel: number, valueId: number, ...values: number[]): Uint8Array {
  return buildViaPacket(VIA_CMD_CUSTOM_SET_VALUE, channel, valueId, ...values);
}

export function hsvByteToHex(hByte: number, sByte: number): string {
  const h = ((hByte & 0xff) / 255) * 360;
  const s = (sByte & 0xff) / 255;
  const v = 1;
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  let r = 0;
  let g = 0;
  let b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const toHex = (n: number) => Math.round((n + m) * 255).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function hexToHsvByte(hex: string): { h: number; s: number } {
  const clean = hex.replace('#', '');
  const r = (parseInt(clean.slice(0, 2), 16) || 0) / 255;
  const g = (parseInt(clean.slice(2, 4), 16) || 0) / 255;
  const b = (parseInt(clean.slice(4, 6), 16) || 0) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  const s = max === 0 ? 0 : d / max;
  return {
    h: Math.max(0, Math.min(255, Math.round((h / 360) * 255))),
    s: Math.max(0, Math.min(255, Math.round(s * 255))),
  };
}

export class ViaProtocol {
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
        this.queue.emitRx(`${this.logTag}:via`, arr);
        this.rxQueue.push(arr);
        if (this.rxQueue.length > 32) this.rxQueue.shift();
      });
      this.dev.on('error', (err: Error) => {
        this.queue.emitError(`${this.logTag}:via`, err);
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

  private async transact(pkt33: Uint8Array, expectedCmd: number, waitMs = 200): Promise<Uint8Array | null> {
    return this.queue.enqueue(async () => {
      this.open();
      this.rxQueue.length = 0;
      this.queue.emitTx(`${this.logTag}:via`, pkt33);
      this.dev!.write(Array.from(pkt33));

      const deadline = Date.now() + waitMs;
      while (Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 12));
        const idx = this.rxQueue.findIndex((r) => r[0] === expectedCmd || r[0] === 0xff);
        if (idx >= 0) {
          const msg = this.rxQueue.splice(idx, 1)[0];
          if (msg[0] === 0xff) return null;
          return msg;
        }
      }
      return null;
    });
  }

  async getProtocolVersion(): Promise<string | null> {
    const res = await this.transact(buildViaPacket(VIA_CMD_GET_PROTOCOL_VERSION), VIA_CMD_GET_PROTOCOL_VERSION);
    return res ? parseViaVersion(res) : null;
  }

  async getLayerCount(): Promise<number> {
    const res = await this.transact(buildViaPacket(VIA_CMD_GET_LAYER_COUNT), VIA_CMD_GET_LAYER_COUNT);
    return res ? Math.max(1, res[1] ?? 4) : 4;
  }

  async getRgbValue(channel: number, valueId: number): Promise<Uint8Array | null> {
    const res = await this.transact(buildViaRgbGet(channel, valueId), VIA_CMD_CUSTOM_GET_VALUE);
    return res ? res.slice(3) : null;
  }

  async setRgbValue(channel: number, valueId: number, ...values: number[]): Promise<boolean> {
    const res = await this.transact(buildViaRgbSet(channel, valueId, ...values), VIA_CMD_CUSTOM_SET_VALUE);
    return res !== null;
  }

  async saveCustom(): Promise<boolean> {
    const res = await this.transact(buildViaPacket(VIA_CMD_CUSTOM_SAVE, VIA_CHANNEL_RGB_MATRIX), VIA_CMD_CUSTOM_SAVE);
    return res !== null;
  }
}
