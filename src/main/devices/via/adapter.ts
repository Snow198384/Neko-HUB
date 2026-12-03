import HID from 'node-hid';
import type { IDeviceAdapter } from '../../../shared/extensions';
import type {
  ConnectionMode,
  DeviceCapabilities,
  DeviceOnlineState,
  KeyboardConfig,
  KeyboardConfigPatch,
  KeyboardLightModeInfo,
  LogicalDeviceSummary,
} from '../../../shared/types';
import type { HidQueue } from '../../hid/HidQueue';
import {
  VIA_CHANNEL_RGBLIGHT,
  VIA_CHANNEL_RGB_MATRIX,
  VIA_RGB_BRIGHTNESS,
  VIA_RGB_COLOR,
  VIA_RGB_EFFECT,
  VIA_RGB_SPEED,
  VIA_USAGE_ID,
  VIA_USAGE_PAGE,
  ViaProtocol,
  hexToHsvByte,
  hsvByteToHex,
} from './protocol';

export const VIA_VENDOR_BRANDS: Record<number, string> = {
  0x3434: 'Keychron 渴创',
  0x320f: 'WOBKEY / 客制化',
  0x342d: 'WOBKEY Rainy75',
  0x19f5: 'NuPhy',
  0x3151: 'Akko / MonsGeek',
  0x3299: 'MelGeek',
  0x361d: 'Meletrix / Zoom',
  0x352d: 'Qwertykeys / QK',
};

export const VIA_LIGHT_MODES: KeyboardLightModeInfo[] = [
  { value: 0, name: '关闭灯效' },
  { value: 1, name: '纯色常亮' },
  { value: 2, name: '渐变呼吸' },
  { value: 3, name: '光谱循环' },
  { value: 4, name: '彩虹波浪' },
  { value: 5, name: '螺旋渐变' },
  { value: 6, name: '按键涟漪' },
  { value: 7, name: '雨滴流星' },
  { value: 8, name: '点按亮起' },
];

const VIA_CAPABILITIES: DeviceCapabilities = {
  hasBattery: false,
  hasRgb: true,
  hasFnLayer: false,
  hasDpiStages: false,
  hasSensorTuning: false,
  supportsWiredAnd24gMerge: false,
  hasKeyRemap: false,
  hasPerformanceTuning: false,
};

export class ViaKeyboardAdapter implements IDeviceAdapter<KeyboardConfig, KeyboardConfigPatch> {
  readonly id: string;
  readonly mergeKey: string;
  private readonly vid: number;
  private readonly pid: number;
  private readonly displayName: string;
  private readonly brandName: string;

  private proto: ViaProtocol | null = null;
  private hidPath: string | null = null;
  private state: DeviceOnlineState = 'disconnected';
  private rgbChannel: 'rgb_matrix' | 'rgblight' | 'none' = 'rgb_matrix';
  private cachedConfig: KeyboardConfig;
  private hasSyncedOnce = false;

  constructor(
    private readonly queue: HidQueue,
    vid: number,
    pid: number,
    productName?: string,
    manufacturer?: string
  ) {
    this.vid = vid;
    this.pid = pid;
    this.id = `via-${vid.toString(16)}-${pid.toString(16)}`;
    this.mergeKey = this.id;
    this.brandName = VIA_VENDOR_BRANDS[vid] ?? (manufacturer?.trim() || 'QMK / VIA');
    this.displayName = productName?.trim() || `${this.brandName} (${pid.toString(16).toUpperCase()})`;

    this.cachedConfig = {
      deviceId: this.id,
      protocolName: 'QMK / VIA Raw HID',
      firmwareVersion: 'VIA',
      battery: { level: 100, charging: false },
      capabilities: VIA_CAPABILITIES,
      lightModes: VIA_LIGHT_MODES,
      luminanceMax: 10,
      speedMax: 10,
      viaMeta: {
        protocolVersion: 'v12',
        layerCount: 4,
        rgbChannel: 'rgb_matrix',
      },
      lighting: {
        enabled: true,
        mode: 1,
        luminance: 7,
        speed: 5,
        direction: true,
        chroma: false,
        color: '#38bdf8',
      },
      performance: {
        pollingRate: 1000,
        osMode: 'win',
        lockWin: false,
        wasdSwap: false,
        sixKeyRollover: false,
        lowLatency: false,
        sleepIndex: 0,
      },
      layout: [],
      defaultKeys: [],
      fnKeys: [],
    };
  }

  matchDevice(vid: number, pid: number, usagePage?: number, usage?: number): ConnectionMode | null {
    if (vid !== this.vid || pid !== this.pid) return null;
    if (usagePage !== VIA_USAGE_PAGE || usage !== VIA_USAGE_ID) return null;
    return 'wired';
  }

  syncConnectedChannels(allDevices: HID.Device[]): void {
    const dev = allDevices.find(
      (d) =>
        d.vendorId === this.vid &&
        d.productId === this.pid &&
        d.usagePage === VIA_USAGE_PAGE &&
        d.usage === VIA_USAGE_ID &&
        d.path
    );
    if (!dev?.path) {
      this.proto?.close();
      this.proto = null;
      this.hidPath = null;
      this.state = 'disconnected';
      return;
    }
    if (this.hidPath !== dev.path) {
      this.proto?.close();
      this.hidPath = dev.path;
      this.proto = new ViaProtocol(this.id, dev.path, this.queue);
      this.state = 'online';
    }
  }

  hasChannels(): boolean {
    return this.proto !== null;
  }

  getState(): DeviceOnlineState {
    return this.state;
  }

  async refreshBattery(): Promise<void> {
    this.state = this.proto ? 'online' : 'disconnected';
  }

  getCachedSummary(): LogicalDeviceSummary {
    const modeName =
      VIA_LIGHT_MODES.find((m) => m.value === this.cachedConfig.lighting.mode)?.name ?? '常亮';
    return {
      id: this.id,
      name: this.displayName,
      brand: this.brandName,
      model: 'QMK / VIA 客制化键盘',
      protocolId: 'qmk-via',
      protocolName: 'QMK / VIA Raw HID',
      kind: 'keyboard',
      state: this.proto ? 'online' : 'disconnected',
      activeMode: 'wired',
      availableModes: this.proto ? ['wired'] : [],
      battery: null,
      firmwareVersion: this.cachedConfig.firmwareVersion,
      capabilities: VIA_CAPABILITIES,
      highlights: [
        `VIA ${this.cachedConfig.viaMeta?.protocolVersion ?? ''} · ${this.cachedConfig.viaMeta?.layerCount ?? 4} 层`,
        this.cachedConfig.lighting.enabled ? `RGB · ${modeName}` : 'RGB · 已关闭',
      ],
    };
  }

  async getSummary(): Promise<LogicalDeviceSummary> {
    if (this.proto && !this.hasSyncedOnce) {
      await this.readFullConfig().catch(() => undefined);
    }
    return this.getCachedSummary();
  }

  async readFullConfig(): Promise<KeyboardConfig> {
    if (!this.proto) {
      this.state = 'disconnected';
      return structuredClone(this.cachedConfig);
    }

    const ver = await this.proto.getProtocolVersion();
    const layers = await this.proto.getLayerCount();
    this.cachedConfig.firmwareVersion = ver ? `VIA ${ver}` : 'VIA';
    this.cachedConfig.viaMeta = {
      protocolVersion: ver ?? 'v12',
      layerCount: layers,
      rgbChannel: this.rgbChannel,
    };

    // Probe RGB Matrix (channel 3) first, then RGBLight (channel 2)
    let chNum = VIA_CHANNEL_RGB_MATRIX;
    let brightRes = await this.proto.getRgbValue(chNum, VIA_RGB_BRIGHTNESS);
    if (!brightRes) {
      chNum = VIA_CHANNEL_RGBLIGHT;
      brightRes = await this.proto.getRgbValue(chNum, VIA_RGB_BRIGHTNESS);
      this.rgbChannel = brightRes ? 'rgblight' : 'none';
    } else {
      this.rgbChannel = 'rgb_matrix';
    }
    this.cachedConfig.viaMeta.rgbChannel = this.rgbChannel;

    if (brightRes) {
      const [effRes, spdRes, clrRes] = await Promise.all([
        this.proto.getRgbValue(chNum, VIA_RGB_EFFECT),
        this.proto.getRgbValue(chNum, VIA_RGB_SPEED),
        this.proto.getRgbValue(chNum, VIA_RGB_COLOR),
      ]);
      const brightness = Math.round(((brightRes[0] ?? 180) / 255) * 10);
      const effect = effRes ? effRes[0] ?? 1 : 1;
      const speed = spdRes ? Math.round(((spdRes[0] ?? 128) / 255) * 10) : 5;
      const color = clrRes ? hsvByteToHex(clrRes[0] ?? 140, clrRes[1] ?? 220) : '#38bdf8';

      this.cachedConfig.lighting = {
        enabled: effect > 0 && brightness > 0,
        mode: effect,
        luminance: brightness,
        speed,
        direction: true,
        chroma: false,
        color,
      };
    }

    this.state = 'online';
    this.hasSyncedOnce = true;
    return structuredClone(this.cachedConfig);
  }

  async applyPatch(patch: KeyboardConfigPatch): Promise<KeyboardConfig> {
    if (!this.proto) throw new Error(`${this.displayName} 未连接`);
    if (patch.type !== 'lighting') return structuredClone(this.cachedConfig);

    const chNum = this.rgbChannel === 'rgblight' ? VIA_CHANNEL_RGBLIGHT : VIA_CHANNEL_RGB_MATRIX;
    const v = patch.value;

    if (v.enabled !== undefined) {
      const nextMode = v.enabled ? Math.max(1, this.cachedConfig.lighting.mode || 1) : 0;
      await this.proto.setRgbValue(chNum, VIA_RGB_EFFECT, nextMode);
      this.cachedConfig.lighting.enabled = v.enabled;
      if (v.enabled && this.cachedConfig.lighting.mode === 0) this.cachedConfig.lighting.mode = 1;
    }
    if (v.mode !== undefined) {
      await this.proto.setRgbValue(chNum, VIA_RGB_EFFECT, v.mode);
      this.cachedConfig.lighting.mode = v.mode;
      this.cachedConfig.lighting.enabled = v.mode > 0;
    }
    if (v.luminance !== undefined) {
      const clamped = Math.max(0, Math.min(10, v.luminance));
      await this.proto.setRgbValue(chNum, VIA_RGB_BRIGHTNESS, Math.round((clamped / 10) * 255));
      this.cachedConfig.lighting.luminance = clamped;
    }
    if (v.speed !== undefined) {
      const clamped = Math.max(0, Math.min(10, v.speed));
      await this.proto.setRgbValue(chNum, VIA_RGB_SPEED, Math.round((clamped / 10) * 255));
      this.cachedConfig.lighting.speed = clamped;
    }
    if (v.color !== undefined) {
      const { h, s } = hexToHsvByte(v.color);
      await this.proto.setRgbValue(chNum, VIA_RGB_COLOR, h, s);
      this.cachedConfig.lighting.color = v.color;
    }

    await this.proto.saveCustom().catch(() => false);
    return structuredClone(this.cachedConfig);
  }

  dispose(): void {
    this.proto?.close();
    this.proto = null;
  }
}
