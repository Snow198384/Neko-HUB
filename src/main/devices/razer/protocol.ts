import HID from 'node-hid';
import type { ConnectionMode } from '../../../shared/types';
import type { HidQueue } from '../../hid/HidQueue';

export const RAZER_VID = 0x1532;

export interface RazerModelMeta {
  mergeKey: string;
  name: string;
  mode: ConnectionMode;
  txId: number;
  usesPollRate2: boolean;
  supportedPollingRates: number[];
  maxDpi: number;
}

export const RAZER_MOUSE_CATALOG: Record<number, RazerModelMeta> = {
  0x007a: { mergeKey: 'razer-viper-ultimate', name: 'Razer Viper Ultimate', mode: 'wired', txId: 0x3f, usesPollRate2: false, supportedPollingRates: [125, 500, 1000], maxDpi: 20000 },
  0x007b: { mergeKey: 'razer-viper-ultimate', name: 'Razer Viper Ultimate', mode: 'dongle24g', txId: 0x3f, usesPollRate2: false, supportedPollingRates: [125, 500, 1000], maxDpi: 20000 },
  0x007c: { mergeKey: 'razer-da-v2-pro', name: 'Razer DeathAdder V2 Pro', mode: 'wired', txId: 0x3f, usesPollRate2: false, supportedPollingRates: [125, 500, 1000], maxDpi: 20000 },
  0x007d: { mergeKey: 'razer-da-v2-pro', name: 'Razer DeathAdder V2 Pro', mode: 'dongle24g', txId: 0x3f, usesPollRate2: false, supportedPollingRates: [125, 500, 1000], maxDpi: 20000 },
  0x0094: { mergeKey: 'razer-orochi-v2', name: 'Razer Orochi V2', mode: 'dongle24g', txId: 0x1f, usesPollRate2: false, supportedPollingRates: [125, 500, 1000], maxDpi: 18000 },
  0x00a5: { mergeKey: 'razer-viper-v2-pro', name: 'Razer Viper V2 Pro', mode: 'wired', txId: 0x1f, usesPollRate2: true, supportedPollingRates: [125, 250, 500, 1000], maxDpi: 30000 },
  0x00a6: { mergeKey: 'razer-viper-v2-pro', name: 'Razer Viper V2 Pro', mode: 'dongle24g', txId: 0x1f, usesPollRate2: true, supportedPollingRates: [125, 250, 500, 1000, 2000, 4000, 8000], maxDpi: 30000 },
  0x00aa: { mergeKey: 'razer-basilisk-v3-pro', name: 'Razer Basilisk V3 Pro', mode: 'wired', txId: 0x1f, usesPollRate2: true, supportedPollingRates: [125, 250, 500, 1000], maxDpi: 30000 },
  0x00ab: { mergeKey: 'razer-basilisk-v3-pro', name: 'Razer Basilisk V3 Pro', mode: 'dongle24g', txId: 0x1f, usesPollRate2: true, supportedPollingRates: [125, 250, 500, 1000, 2000, 4000], maxDpi: 30000 },
  0x00af: { mergeKey: 'razer-cobra-pro', name: 'Razer Cobra Pro', mode: 'wired', txId: 0x1f, usesPollRate2: true, supportedPollingRates: [125, 250, 500, 1000], maxDpi: 30000 },
  0x00b0: { mergeKey: 'razer-cobra-pro', name: 'Razer Cobra Pro', mode: 'dongle24g', txId: 0x1f, usesPollRate2: true, supportedPollingRates: [125, 250, 500, 1000, 2000, 4000], maxDpi: 30000 },
  0x00b3: { mergeKey: 'razer-hyperpolling', name: 'Razer HyperPolling 8K', mode: 'dongle24g', txId: 0x1f, usesPollRate2: true, supportedPollingRates: [125, 250, 500, 1000, 2000, 4000, 8000], maxDpi: 35000 },
  0x00b6: { mergeKey: 'razer-da-v3-pro', name: 'Razer DeathAdder V3 Pro', mode: 'wired', txId: 0x1f, usesPollRate2: true, supportedPollingRates: [125, 250, 500, 1000], maxDpi: 30000 },
  0x00b7: { mergeKey: 'razer-da-v3-pro', name: 'Razer DeathAdder V3 Pro', mode: 'dongle24g', txId: 0x1f, usesPollRate2: true, supportedPollingRates: [125, 250, 500, 1000, 2000, 4000, 8000], maxDpi: 30000 },
  0x00be: { mergeKey: 'razer-da-v4-pro', name: 'Razer DeathAdder V4 Pro', mode: 'wired', txId: 0x1f, usesPollRate2: true, supportedPollingRates: [125, 250, 500, 1000], maxDpi: 35000 },
  0x00bf: { mergeKey: 'razer-da-v4-pro', name: 'Razer DeathAdder V4 Pro', mode: 'dongle24g', txId: 0x1f, usesPollRate2: true, supportedPollingRates: [125, 250, 500, 1000, 2000, 4000, 8000], maxDpi: 35000 },
  0x00c0: { mergeKey: 'razer-viper-v3-pro', name: 'Razer Viper V3 Pro', mode: 'wired', txId: 0x1f, usesPollRate2: true, supportedPollingRates: [125, 250, 500, 1000], maxDpi: 35000 },
  0x00c1: { mergeKey: 'razer-viper-v3-pro', name: 'Razer Viper V3 Pro', mode: 'dongle24g', txId: 0x1f, usesPollRate2: true, supportedPollingRates: [125, 250, 500, 1000, 2000, 4000, 8000], maxDpi: 35000 },
  0x00c4: { mergeKey: 'razer-da-v3-hs', name: 'Razer DeathAdder V3 HyperSpeed', mode: 'wired', txId: 0x1f, usesPollRate2: true, supportedPollingRates: [125, 250, 500, 1000], maxDpi: 26000 },
  0x00c5: { mergeKey: 'razer-da-v3-hs', name: 'Razer DeathAdder V3 HyperSpeed', mode: 'dongle24g', txId: 0x1f, usesPollRate2: true, supportedPollingRates: [125, 250, 500, 1000, 2000, 4000, 8000], maxDpi: 26000 },
  0x00cc: { mergeKey: 'razer-basilisk-v3-pro-35k', name: 'Razer Basilisk V3 Pro 35K', mode: 'wired', txId: 0x1f, usesPollRate2: true, supportedPollingRates: [125, 250, 500, 1000], maxDpi: 35000 },
  0x00cd: { mergeKey: 'razer-basilisk-v3-pro-35k', name: 'Razer Basilisk V3 Pro 35K', mode: 'dongle24g', txId: 0x1f, usesPollRate2: true, supportedPollingRates: [125, 250, 500, 1000, 2000, 4000, 8000], maxDpi: 35000 },
  0x00e5: { mergeKey: 'razer-viper-v4-pro', name: 'Razer Viper V4 Pro', mode: 'wired', txId: 0x1f, usesPollRate2: true, supportedPollingRates: [125, 250, 500, 1000], maxDpi: 35000 },
  0x00e6: { mergeKey: 'razer-viper-v4-pro', name: 'Razer Viper V4 Pro', mode: 'dongle24g', txId: 0x1f, usesPollRate2: true, supportedPollingRates: [125, 250, 500, 1000, 2000, 4000, 8000], maxDpi: 35000 },
};

export function razerChecksum(report90: Uint8Array): number {
  let crc = 0;
  for (let i = 2; i < 88; i++) {
    crc ^= report90[i] ?? 0;
  }
  return crc & 0xff;
}

/** Builds a 91-byte Windows node-hid Feature Report (leading 0x00 ReportID + 90B Razer packet). */
export function buildRazerReport(
  cmdClass: number,
  cmdId: number,
  dataSize: number,
  args: number[] = [],
  txId = 0x1f
): Uint8Array {
  const report90 = new Uint8Array(90).fill(0);
  report90[0] = 0x00; // Status: New Command
  report90[1] = txId & 0xff;
  report90[5] = dataSize & 0xff;
  report90[6] = cmdClass & 0xff;
  report90[7] = cmdId & 0xff;
  for (let i = 0; i < args.length && 8 + i < 88; i++) {
    report90[8 + i] = args[i] & 0xff;
  }
  report90[88] = razerChecksum(report90);

  const out91 = new Uint8Array(91).fill(0);
  out91[0] = 0x00;
  out91.set(report90, 1);
  return out91;
}

export function parseRazerResponse(raw: Uint8Array | number[]): { status: number; args: Uint8Array } | null {
  const arr = raw instanceof Uint8Array ? raw : Uint8Array.from(raw);
  const report90 = arr.length >= 91 ? arr.slice(1, 91) : arr.length === 90 ? arr : null;
  if (!report90) return null;
  return {
    status: report90[0] ?? 0,
    args: report90.slice(8, 88),
  };
}

export function razerPollV1CodeToHz(code: number): number {
  if (code === 0x01) return 1000;
  if (code === 0x02) return 500;
  if (code === 0x08) return 125;
  return 1000;
}

export function razerHzToPollV1Code(hz: number): number {
  if (hz >= 1000) return 0x01;
  if (hz >= 500) return 0x02;
  return 0x08;
}

export function razerPollV2CodeToHz(code: number): number {
  switch (code) {
    case 0x01:
      return 8000;
    case 0x02:
      return 4000;
    case 0x04:
      return 2000;
    case 0x08:
      return 1000;
    case 0x10:
      return 500;
    case 0x20:
      return 250;
    case 0x40:
      return 125;
    default:
      return 1000;
  }
}

export function razerHzToPollV2Code(hz: number): number {
  switch (hz) {
    case 8000:
      return 0x01;
    case 4000:
      return 0x02;
    case 2000:
      return 0x04;
    case 1000:
      return 0x08;
    case 500:
      return 0x10;
    case 250:
      return 0x20;
    case 125:
      return 0x40;
    default:
      return 0x08;
  }
}

export class RazerProtocol {
  private dev: HID.HID | null = null;

  constructor(
    private readonly logTag: string,
    private readonly path: string,
    private readonly txId: number,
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

  private async transact(cmdClass: number, cmdId: number, dataSize: number, args: number[] = []): Promise<Uint8Array | null> {
    return this.queue.enqueue(async () => {
      this.open();
      const pkt = buildRazerReport(cmdClass, cmdId, dataSize, args, this.txId);
      this.queue.emitTx(`${this.logTag}:feat`, pkt);
      this.dev!.sendFeatureReport(Array.from(pkt));

      for (let attempt = 0; attempt < 3; attempt++) {
        await new Promise((r) => setTimeout(r, attempt === 0 ? 35 : 50));
        const raw = this.dev!.getFeatureReport(0x00, 91);
        const arr = Uint8Array.from(raw);
        this.queue.emitRx(`${this.logTag}:feat`, arr);
        const parsed = parseRazerResponse(arr);
        if (!parsed) return null;
        if (parsed.status === 0x02) return parsed.args;
        if (parsed.status !== 0x01) return null; // Not busy -> failed
      }
      return null;
    });
  }

  async getFirmwareVersion(): Promise<string> {
    const args = await this.transact(0x00, 0x81, 0x02);
    if (!args) return 'v1.0';
    return `v${args[0] ?? 1}.${(args[1] ?? 0).toString().padStart(2, '0')}`;
  }

  async getBattery(): Promise<{ level: number; charging: boolean } | null> {
    const batArgs = await this.transact(0x07, 0x80, 0x02);
    if (!batArgs) return null;
    const rawLevel = batArgs[1] ?? 0;
    const level = Math.max(0, Math.min(100, Math.round((rawLevel / 255) * 100)));
    const chgArgs = await this.transact(0x07, 0x84, 0x02);
    const charging = chgArgs ? chgArgs[1] === 1 : false;
    return { level, charging };
  }

  async getDpi(): Promise<number | null> {
    const args = await this.transact(0x04, 0x85, 0x07, [0x01]);
    if (!args) return null;
    const x = ((args[1] ?? 0) << 8) | (args[2] ?? 0);
    return x > 0 ? x : null;
  }

  async setDpi(dpi: number): Promise<boolean> {
    const c = Math.max(100, Math.min(50000, Math.round(dpi / 50) * 50));
    const hi = (c >> 8) & 0xff;
    const lo = c & 0xff;
    const args = await this.transact(0x04, 0x05, 0x07, [0x01, hi, lo, hi, lo, 0x00, 0x00]);
    return args !== null;
  }

  async getPollingRate(v2: boolean): Promise<number | null> {
    if (v2) {
      const args = await this.transact(0x00, 0xc0, 0x01);
      return args ? razerPollV2CodeToHz(args[0] ?? 0x08) : null;
    }
    const args = await this.transact(0x00, 0x85, 0x01);
    return args ? razerPollV1CodeToHz(args[0] ?? 0x01) : null;
  }

  async setPollingRate(hz: number, v2: boolean): Promise<boolean> {
    if (v2) {
      const code = razerHzToPollV2Code(hz);
      const a1 = await this.transact(0x00, 0x40, 0x02, [0x01, code]);
      return a1 !== null;
    }
    const args = await this.transact(0x00, 0x05, 0x01, [razerHzToPollV1Code(hz)]);
    return args !== null;
  }

  async getIdleTime(): Promise<number | null> {
    const args = await this.transact(0x07, 0x83, 0x02);
    if (!args) return null;
    return ((args[0] ?? 0) << 8) | (args[1] ?? 0);
  }

  async setIdleTime(seconds: number): Promise<boolean> {
    const clamped = Math.max(60, Math.min(900, Math.round(seconds)));
    const args = await this.transact(0x07, 0x03, 0x02, [(clamped >> 8) & 0xff, clamped & 0xff]);
    return args !== null;
  }
}
