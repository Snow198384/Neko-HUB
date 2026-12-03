import HID from 'node-hid';
import type { HidQueue } from '../../hid/HidQueue';

export const VXE_VID = 0x320f;
export const V87_WIRED_PID = 0x5055;
export const V87_24G_PID = 0x5088;

export const V87_CMD = {
  QuickStart: 1,
  QuickEnd: 2,
  GetVersion: 3,
  GetFunctionInfo: 5,
  SetFunctionInfo: 6,
  ReadKey: 8,
  ChangeKeys: 9,
  GetBattery: 26,
  FnReadKey: 38,
  FnChangeKeys: 39,
} as const;

export class V87Protocol {
  private dev: HID.HID | null = null;
  private rxQueue: Uint8Array[] = [];

  constructor(
    private readonly path: string,
    public readonly isDongle: boolean,
    private readonly queue: HidQueue
  ) {}

  open(): void {
    if (!this.dev) {
      this.dev = new HID.HID(this.path);
      this.dev.on('data', (buf: Buffer) => {
        const arr = Uint8Array.from(buf);
        this.queue.emitRx(this.isDongle ? 'v87:24g' : 'v87:wired', arr);
        this.rxQueue.push(arr);
        if (this.rxQueue.length > 48) this.rxQueue.shift();
      });
      this.dev.on('error', (err: Error) => {
        this.queue.emitError(this.isDongle ? 'v87:24g' : 'v87:wired', err);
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

  async sendAndRecv(cmdBytes: number[] | Uint8Array, waitMs = 260): Promise<Uint8Array | null> {
    return this.queue.enqueue(async () => {
      this.open();
      const out = new Uint8Array(64).fill(0);
      out[0] = 0x04;
      out.set(cmdBytes, 1);

      this.rxQueue.length = 0;
      this.queue.emitTx(this.isDongle ? 'v87:24g' : 'v87:wired', out);
      this.dev!.write(Array.from(out));

      const deadline = Date.now() + waitMs;
      while (Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 8));
        const idx = this.rxQueue.findIndex(
          (r) => r[0] === 0x04 && r[1] === cmdBytes[0] && r[2] === cmdBytes[1] && r[3] === cmdBytes[2]
        );
        if (idx >= 0) {
          return this.rxQueue.splice(idx, 1)[0];
        }
      }
      return null;
    });
  }

  async getBattery(): Promise<number | null> {
    const res = await this.sendAndRecv([0, 0, V87_CMD.GetBattery, 6, 0, 0, 0], 180);
    if (!res) return null;
    return Math.max(0, Math.min(100, res[8] ?? 0));
  }

  async getVersion(): Promise<string | null> {
    const res = await this.sendAndRecv([0, 0, V87_CMD.GetVersion, 24, 0, 0, 0], 200);
    if (!res) return null;
    const major = (res[8 + 5] ?? 0).toString(16);
    const minor = (res[8 + 4] ?? 0).toString(16).padStart(2, '0');
    return `v${major}${minor}`;
  }

  async getFunctionBuffer(): Promise<Uint8Array | null> {
    const p1 = await this.sendAndRecv([0, 0, V87_CMD.GetFunctionInfo, 24, 0, 0, 0]);
    if (!p1) return null;
    const p2 = await this.sendAndRecv([0, 0, V87_CMD.GetFunctionInfo, 24, 24, 0, 0]);
    if (!p2) return null;
    return Uint8Array.from([...p1.slice(8, 32), ...p2.slice(8, 32)]);
  }

  async setFunctionBuffer(buf48: Uint8Array): Promise<boolean> {
    const p1 = [0, 0, V87_CMD.SetFunctionInfo, 24, 0, 0, 0, ...buf48.slice(0, 24)];
    const p2 = [0, 0, V87_CMD.SetFunctionInfo, 24, 24, 0, 0, ...buf48.slice(24, 48)];
    const r1 = await this.sendAndRecv(p1);
    if (!r1) return false;
    const r2 = await this.sendAndRecv(p2);
    return Boolean(r2);
  }

  private buildKeyFrameHeaders(cmd: number): number[][] {
    if (this.isDongle) {
      const headers: number[][] = [];
      for (let offset = 0; offset < 360; offset += 24) {
        headers.push([0, 0, cmd, 24, offset & 0xff, (offset >> 8) & 0xff, 0]);
      }
      return headers;
    }
    return [
      [0, 0, V87_CMD.QuickStart, 0, 0, 0, 0],
      [0, 0, cmd, 56, 0, 0, 0],
      [0, 0, cmd, 56, 56, 0, 0],
      [0, 0, cmd, 56, 112, 0, 0],
      [0, 0, cmd, 56, 168, 0, 0],
      [0, 0, cmd, 56, 224, 0, 0],
      [0, 0, cmd, 56, 24, 1, 0],
      [0, 0, cmd, 48, 80, 1, 0],
      [0, 0, V87_CMD.QuickEnd, 0, 0, 0, 0],
    ];
  }

  async readKeyMatrix(layer: 'default' | 'fn'): Promise<Uint8Array | null> {
    const cmd = layer === 'fn' ? V87_CMD.FnReadKey : V87_CMD.ReadKey;
    const headers = this.buildKeyFrameHeaders(cmd);
    const out: number[] = [];
    for (const h of headers) {
      const res = await this.sendAndRecv(h);
      if (!res) return null;
      if (h[2] === cmd) {
        out.push(...res.slice(8, 8 + h[3]));
      }
    }
    return Uint8Array.from(out);
  }

  async writeKeyMatrix(layer: 'default' | 'fn', rawBytes: Uint8Array): Promise<boolean> {
    const cmd = layer === 'fn' ? V87_CMD.FnChangeKeys : V87_CMD.ChangeKeys;
    const headers = this.buildKeyFrameHeaders(cmd);
    let dataIdx = 0;
    for (const h of headers) {
      if (h[2] === cmd) {
        const chunkLen = h[3];
        const slice = rawBytes.slice(dataIdx, dataIdx + chunkLen);
        dataIdx += chunkLen;
        const pkt = [...h, ...slice];
        const res = await this.sendAndRecv(pkt);
        if (!res) return false;
      } else {
        const res = await this.sendAndRecv(h);
        if (!res) return false;
      }
    }
    return true;
  }
}
