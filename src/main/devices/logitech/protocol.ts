import HID from 'node-hid';
import type { HidQueue } from '../../hid/HidQueue';

export const LOGITECH_VID = 0x046d;
export const HIDPP_SHORT_ID = 0x10;
export const HIDPP_LONG_ID = 0x11;
export const HIDPP_SW_ID = 0x0b;

export const FEAT_ROOT = 0x0000;
export const FEAT_FW_INFO = 0x0003;
export const FEAT_DEVICE_NAME = 0x0005;
export const FEAT_BATTERY_STATUS = 0x1000;
export const FEAT_UNIFIED_BATTERY = 0x1004;
export const FEAT_ADJUSTABLE_DPI = 0x2201;
export const FEAT_REPORT_RATE = 0x8060;

export const LOGITECH_RECEIVER_PIDS = new Set([
  0xc52b, 0xc532, // Unifying
  0xc548, // Bolt
  0xc539, 0xc53a, 0xc53d, 0xc53f, 0xc541, 0xc543, 0xc545, 0xc547, 0xc54b, 0xc54d, 0xc54e, 0xc54f, 0xc550, // Lightspeed
]);

export const LOGITECH_DIRECT_MODELS: Record<number, string> = {
  0xc088: 'Logitech G PRO Wireless',
  0xc08b: 'Logitech G502 HERO',
  0xc08d: 'Logitech G502 Lightspeed',
  0xc092: 'Logitech G203 / G102',
  0xc093: 'Logitech G502 X',
  0xc094: 'Logitech PRO X SUPERLIGHT',
  0xc095: 'Logitech G502 X PLUS',
  0xc099: 'Logitech PRO X SUPERLIGHT 2',
  0xc09b: 'Logitech PRO X 2 DEX',
};

export function buildHidpp20Packet(
  devIdx: number,
  featureIdx: number,
  funcId: number,
  params: number[] = [],
  longReport = true
): Uint8Array {
  const len = longReport ? 20 : 7;
  const pkt = new Uint8Array(len).fill(0);
  pkt[0] = longReport ? HIDPP_LONG_ID : HIDPP_SHORT_ID;
  pkt[1] = devIdx & 0xff;
  pkt[2] = featureIdx & 0xff;
  pkt[3] = ((funcId & 0x0f) << 4) | (HIDPP_SW_ID & 0x0f);
  for (let i = 0; i < params.length && 4 + i < len; i++) {
    pkt[4 + i] = params[i] & 0xff;
  }
  return pkt;
}

export function parseUnifiedBattery(params: Uint8Array): { level: number; charging: boolean } | null {
  if (params.length < 3) return null;
  const pct = params[0] ?? 0;
  const levelBitmap = params[1] ?? 0;
  const status = params[2] ?? 0;

  let level = pct;
  if (level === 0 || level > 100) {
    if (levelBitmap & 0x08) level = 100;
    else if (levelBitmap & 0x04) level = 60;
    else if (levelBitmap & 0x02) level = 20;
    else if (levelBitmap & 0x01) level = 5;
    else return null;
  }
  const charging = status === 1 || status === 2 || status === 4;
  return { level: Math.max(0, Math.min(100, level)), charging };
}

export function parseLegacyBattery(params: Uint8Array): { level: number; charging: boolean } | null {
  if (params.length < 3) return null;
  const pct = params[0] ?? 0;
  const status = params[2] ?? 0;
  if (pct === 0) {
    if (status === 3) return { level: 100, charging: false };
    return null;
  }
  if (pct > 100) return null;
  const charging = status === 1 || status === 2;
  return { level: pct, charging };
}

export function buildSetSensorDpiParams(sensorIdx: number, dpi: number): number[] {
  const clamped = Math.max(100, Math.min(32000, Math.round(dpi / 50) * 50));
  return [sensorIdx & 0xff, (clamped >> 8) & 0xff, clamped & 0xff];
}

export function parseGetSensorDpi(params: Uint8Array): { currentDpi: number; defaultDpi: number } | null {
  if (params.length < 5) return null;
  const currentDpi = ((params[1] ?? 0) << 8) | (params[2] ?? 0);
  const defaultDpi = ((params[3] ?? 0) << 8) | (params[4] ?? 0);
  if (currentDpi === 0) return null;
  return { currentDpi, defaultDpi };
}

export function parseReportRateList(bitmask: number): number[] {
  const rates: number[] = [];
  if (bitmask & 0x80) rates.push(125);
  if (bitmask & 0x08) rates.push(250);
  if (bitmask & 0x02) rates.push(500);
  if (bitmask & 0x01) rates.push(1000);
  return rates.length > 0 ? rates : [125, 250, 500, 1000];
}

export function rateMsToHz(ms: number): number {
  if (ms <= 1) return 1000;
  if (ms === 2) return 500;
  if (ms === 4) return 250;
  return 125;
}

export function hzToRateMs(hz: number): number {
  if (hz >= 1000) return 1;
  if (hz >= 500) return 2;
  if (hz >= 250) return 4;
  return 8;
}

export class LogitechHidppProtocol {
  private dev: HID.HID | null = null;
  private rxQueue: Uint8Array[] = [];
  private featureCache = new Map<string, number>();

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
        this.queue.emitRx(`${this.logTag}:hidpp`, arr);
        this.rxQueue.push(arr);
        if (this.rxQueue.length > 48) this.rxQueue.shift();
      });
      this.dev.on('error', (err: Error) => {
        this.queue.emitError(`${this.logTag}:hidpp`, err);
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
    this.featureCache.clear();
  }

  private async request(
    devIdx: number,
    featureIdx: number,
    funcId: number,
    params: number[] = [],
    waitMs = 220
  ): Promise<Uint8Array | null> {
    return this.queue.enqueue(async () => {
      this.open();
      const pkt = buildHidpp20Packet(devIdx, featureIdx, funcId, params, true);
      this.rxQueue.length = 0;
      this.queue.emitTx(`${this.logTag}:hidpp`, pkt);
      this.dev!.write(Array.from(pkt));

      const expectedByte3 = ((funcId & 0x0f) << 4) | HIDPP_SW_ID;
      const deadline = Date.now() + waitMs;
      while (Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 12));
        const idx = this.rxQueue.findIndex(
          (r) =>
            (r[0] === HIDPP_SHORT_ID || r[0] === HIDPP_LONG_ID) &&
            r[1] === (devIdx & 0xff) &&
            ((r[2] === featureIdx && r[3] === expectedByte3) || r[2] === 0xff || r[2] === 0x8f)
        );
        if (idx >= 0) {
          const msg = this.rxQueue.splice(idx, 1)[0];
          if (msg[2] === 0xff || msg[2] === 0x8f) return null; // HID++ error
          return msg.slice(4);
        }
      }
      return null;
    });
  }

  async resolveFeature(devIdx: number, featureId: number): Promise<number> {
    const key = `${devIdx}:${featureId}`;
    const cached = this.featureCache.get(key);
    if (cached !== undefined) return cached;
    const res = await this.request(devIdx, 0x00, 0, [(featureId >> 8) & 0xff, featureId & 0xff, 0x00], 200);
    const idx = res ? res[0] ?? 0 : 0;
    if (idx > 0) this.featureCache.set(key, idx);
    return idx;
  }

  async probeActiveDeviceIndex(isReceiver: boolean): Promise<number | null> {
    const candidates = isReceiver ? [0x01, 0x02, 0x03, 0xff] : [0xff, 0x01];
    for (const devIdx of candidates) {
      const res = await this.request(devIdx, 0x00, 0, [0x00, 0x01, 0x00], 140);
      if (res) return devIdx;
    }
    return null;
  }

  async getDeviceName(devIdx: number): Promise<string | null> {
    const featIdx = await this.resolveFeature(devIdx, FEAT_DEVICE_NAME);
    if (!featIdx) return null;
    const lenRes = await this.request(devIdx, featIdx, 0);
    const len = lenRes ? Math.min(48, lenRes[0] ?? 0) : 0;
    if (len <= 0) return null;
    const bytes: number[] = [];
    for (let offset = 0; offset < len; offset += 16) {
      const chunk = await this.request(devIdx, featIdx, 1, [offset]);
      if (!chunk) break;
      for (let i = 0; i < chunk.length && bytes.length < len; i++) {
        if (chunk[i] === 0) break;
        bytes.push(chunk[i]);
      }
    }
    return bytes.length > 0 ? Buffer.from(bytes).toString('utf8').trim() : null;
  }

  async getFirmwareVersion(devIdx: number): Promise<string> {
    const featIdx = await this.resolveFeature(devIdx, FEAT_FW_INFO);
    if (!featIdx) return 'HID++ 2.0';
    const res = await this.request(devIdx, featIdx, 1, [0x00]);
    if (!res || res.length < 7) return 'HID++ 2.0';
    return `${res[4]}.${res[5]}.${res[6]}`;
  }

  async getBattery(devIdx: number): Promise<{ level: number; charging: boolean } | null> {
    const unifiedIdx = await this.resolveFeature(devIdx, FEAT_UNIFIED_BATTERY);
    if (unifiedIdx) {
      const res = await this.request(devIdx, unifiedIdx, 1);
      if (res) {
        const parsed = parseUnifiedBattery(res);
        if (parsed) return parsed;
      }
    }
    const legacyIdx = await this.resolveFeature(devIdx, FEAT_BATTERY_STATUS);
    if (legacyIdx) {
      const res = await this.request(devIdx, legacyIdx, 0);
      if (res) return parseLegacyBattery(res);
    }
    return null;
  }

  async getDpi(devIdx: number): Promise<number | null> {
    const featIdx = await this.resolveFeature(devIdx, FEAT_ADJUSTABLE_DPI);
    if (!featIdx) return null;
    const res = await this.request(devIdx, featIdx, 2, [0x00]);
    return res ? (parseGetSensorDpi(res)?.currentDpi ?? null) : null;
  }

  async setDpi(devIdx: number, dpi: number): Promise<boolean> {
    const featIdx = await this.resolveFeature(devIdx, FEAT_ADJUSTABLE_DPI);
    if (!featIdx) return false;
    const res = await this.request(devIdx, featIdx, 3, buildSetSensorDpiParams(0, dpi));
    return res !== null;
  }

  async getReportRateInfo(devIdx: number): Promise<{ currentHz: number; supportedHz: number[] } | null> {
    const featIdx = await this.resolveFeature(devIdx, FEAT_REPORT_RATE);
    if (!featIdx) return null;
    const listRes = await this.request(devIdx, featIdx, 0);
    const curRes = await this.request(devIdx, featIdx, 1);
    const supportedHz = listRes ? parseReportRateList(listRes[0] ?? 0x8b) : [125, 250, 500, 1000];
    const currentHz = curRes ? rateMsToHz(curRes[0] ?? 1) : 1000;
    return { currentHz, supportedHz };
  }

  async setReportRate(devIdx: number, hz: number): Promise<boolean> {
    const featIdx = await this.resolveFeature(devIdx, FEAT_REPORT_RATE);
    if (!featIdx) return false;
    const res = await this.request(devIdx, featIdx, 2, [hzToRateMs(hz)]);
    return res !== null;
  }
}
