import HID from 'node-hid';
import type { IDeviceAdapter } from '../../shared/extensions';
import type {
  DeviceKind,
  KeyboardConfig,
  KeyboardConfigPatch,
  LogicalDeviceSummary,
  MouseConfig,
  MouseConfigPatch,
  RawHidDeviceInfo,
} from '../../shared/types';
import type { ExtensionHost } from '../extensions/ExtensionHost';
import { HidQueue } from '../hid/HidQueue';
import { AtkMouseAdapter, type Atk64Variant } from './atk/adapter';
import { AulaDeviceAdapter, type AulaModelSpec } from './aula/adapter';
import { COMPX_VENDORS, CompxMouseAdapter, lookupCompxModel } from './compx/adapter';
import { DareuA950Adapter } from './dareu-a950/adapter';
import { A950_24G_PID, A950_WIRED_PID, DAREU_VID } from './dareu-a950/protocol';
import { LogitechMouseAdapter } from './logitech/adapter';
import { LOGITECH_VID } from './logitech/protocol';
import { MchoseAdapter, type MchoseModelSpec } from './mchose/adapter';
import { RapooMouseAdapter } from './rapoo/adapter';
import { RAPOO_VID, lookupRapooModel } from './rapoo/protocol';
import { RazerMouseAdapter } from './razer/adapter';
import { RAZER_MOUSE_CATALOG, RAZER_VID } from './razer/protocol';
import { RongYuanAdapter } from './rongyuan/adapter';
import { RONGYUAN_VIDS } from './rongyuan/protocol';
import { ViaKeyboardAdapter } from './via/adapter';
import { VIA_USAGE_ID, VIA_USAGE_PAGE } from './via/protocol';
import { VxeV87Adapter } from './vxe-v87/adapter';
import { V87_24G_PID, V87_WIRED_PID, VXE_VID } from './vxe-v87/protocol';

const RELEVANT_VIDS = new Set([
  0x260d, 0x320f, 0x3554, 0x373b, 0x35bb, 0x3537, 0x046d, 0x1532,
  0x3837, 0x41e4, 0x5253, 0x089d, 0x088d, 0x093a, 0x0c45, 0x38a6,
  0x258a, 0x391d, 0x24ae, 0x3151, 0x38ee,
]);
const RELEVANT_USAGE_PAGES = new Set([
  0xff60, 0xff02, 0xff1c, 0xff00, 0xff80, 0xff04, 0xff05, 0xffa0, 0xff88, 0xff01, 0xff0b,
]);

export type EndpointClassification =
  | { engine: 'dareu-a950'; protocolId: 'compx-17b'; deviceName: string }
  | { engine: 'vxe-v87'; protocolId: 'weisheng-64b'; deviceName: string }
  | { engine: 'weisheng-sibling'; protocolId: 'weisheng-64b'; deviceName: string }
  | { engine: 'aula-suite'; protocolId: string; deviceName: string; spec: AulaModelSpec }
  | { engine: 'mchose-suite'; protocolId: 'mchose-suite'; deviceName: string; spec: MchoseModelSpec }
  | { engine: 'compx-17b'; protocolId: 'compx-17b'; deviceName: string }
  | { engine: 'atk-64b'; protocolId: 'atk-64b'; deviceName: string; variant: Atk64Variant }
  | { engine: 'rapoo-r7'; protocolId: 'rapoo-r7'; deviceName: string }
  | { engine: 'rongyuan-f7'; protocolId: 'rongyuan-f7'; deviceName: string }
  | { engine: 'logitech-hidpp20'; protocolId: 'logitech-hidpp20'; deviceName: string }
  | { engine: 'razer-90b'; protocolId: 'razer-90b'; deviceName: string }
  | { engine: 'qmk-via'; protocolId: 'qmk-via'; deviceName: string };

function isBytech20Endpoint(vid: number, pid: number, up: number, u: number): { id: string; name: string; brand: string; model: string } | null {
  if (vid === 0x3554 && pid === 0xfa09 && up === 0xff02 && u === 0x0002) {
    return { id: 'bytech-3554-fa09', name: 'AULA F99 / LEOBOG / KZZI (2.4G)', brand: 'AULA / LEOBOG / KZZI', model: 'Bytech 20B 2.4G 机械键盘' };
  }
  if (vid === 0x3837 && pid === 0x201b && up === 0xff02) {
    return { id: 'mchose-g87-v2', name: '迈从 G87 V2 (2.4G)', brand: '迈从 MCHOSE', model: 'G87 V2 机械键盘' };
  }
  if (vid === 0x258a && (pid === 0x024f || pid === 0x027f || pid === 0x027b) && up === 0xff02 && u === 0x0002) {
    const modelName = pid === 0x027b ? 'VGN V87 V2' : 'VGN V98Pro V3';
    return { id: `vgn-by-${pid.toString(16)}`, name: modelName, brand: 'VGN', model: `${modelName} (Bytech 20B)` };
  }
  if (vid === 0x391d && (pid === 0x2a01 || pid === 0x2a02) && up === 0xff02 && u === 0x0002) {
    const modelName = pid === 0x2a01 ? 'VGN N75 V2' : 'VGN V108';
    return { id: `vgn-by-${pid.toString(16)}`, name: modelName, brand: 'VGN', model: `${modelName} (Bytech 20B)` };
  }
  return null;
}

/**
 * Pure conflict-free endpoint classifier (used by both syncHidDevices & scanRawHid, and unit-tested).
 */
export function classifyHidEndpoint(d: {
  vendorId: number;
  productId: number;
  usagePage?: number;
  usage?: number;
  product?: string;
}): EndpointClassification | null {
  const vid = d.vendorId;
  const pid = d.productId;
  const up = d.usagePage ?? 0;
  const u = d.usage ?? 0;
  const prod = d.product?.trim() || '';

  // 1. Built-in verified Dareu A950
  if (vid === DAREU_VID && (pid === A950_WIRED_PID || pid === A950_24G_PID) && up === 0xff02 && u === 0x0002) {
    return { engine: 'dareu-a950', protocolId: 'compx-17b', deviceName: '达尔优 A950' };
  }

  // 2. Built-in verified VXE V87
  if (vid === VXE_VID && (pid === V87_WIRED_PID || pid === V87_24G_PID) && up === 0xff1c && u === 0x0092) {
    return { engine: 'vxe-v87', protocolId: 'weisheng-64b', deviceName: 'VXE V87' };
  }

  // 3. Sibling Weisheng / VGN keyboards (0x320F + 0xFF1C:0x0092)
  if (vid === VXE_VID && up === 0xff1c && u === 0x0092) {
    return {
      engine: 'weisheng-sibling',
      protocolId: 'weisheng-64b',
      deviceName: prod || `VGN / VXE (${pid.toString(16).toUpperCase()})`,
    };
  }

  // 4. Bytech 20B 2.4G keyboards (MUST precede Compx 17B so 3554:FA09 is never misclassified as a mouse!)
  const by = isBytech20Endpoint(vid, pid, up, u);
  if (by) {
    return {
      engine: 'aula-suite',
      protocolId: 'aula-suite',
      deviceName: by.name,
      spec: {
        id: by.id,
        name: by.name,
        brand: by.brand,
        model: by.model,
        kind: 'keyboard',
        variant: 'bytech-20',
        protocolId: 'aula-suite',
        protocolName: 'Bytech 20B (13 4A)',
        mode: 'dongle24g',
        vid,
        pid,
        usagePage: up,
      },
    };
  }

  // 5. MCHOSE QHW V3 keyboards (3837 + 0xFF80:0x0001)
  if (vid === 0x3837 && up === 0xff80 && u === 0x0001) {
    const modelMap: Record<number, string> = {
      0x1015: '迈从 V3 无线键盘 (2.4G)',
      0x2029: '迈从 G87 V3',
      0x2023: '迈从 K87 V3',
      0x2025: '迈从 G98 V3',
    };
    const name = modelMap[pid] ?? (prod || '迈从 QHW V3 键盘');
    return {
      engine: 'mchose-suite',
      protocolId: 'mchose-suite',
      deviceName: name,
      spec: {
        id: `mchose-qhw-${pid.toString(16)}`,
        name,
        brand: '迈从 MCHOSE',
        model: 'QHW V3 三模机械键盘',
        kind: 'keyboard',
        variant: 'qhw-v3',
        protocolName: 'MCHOSE QHW V3',
        mode: pid === 0x1015 ? 'dongle24g' : 'wired',
        vid,
        pid,
        usagePage: up,
      },
    };
  }

  // 6. MCHOSE MC Feature M7/L7/A7 V2 (0x5253 or 0x3837 on 0xFF01) & HID4D (0x3837/0x41E4 on 0xFF01/0xFF0B/0xFF00)
  if (vid === 0x5253 && up === 0xff01) {
    const name = prod || '迈从 M7 / L7 / A7';
    return {
      engine: 'mchose-suite',
      protocolId: 'mchose-suite',
      deviceName: name,
      spec: {
        id: `mchose-m7-${pid.toString(16)}`,
        name,
        brand: '迈从 MCHOSE',
        model: 'MCHOSE M7 / L7 系列',
        kind: 'mouse',
        variant: 'm7-feature',
        protocolName: 'MCHOSE MC 0x11',
        mode: 'dongle24g',
        vid,
        pid,
        usagePage: up,
      },
    };
  }

  if ((vid === 0x3837 || vid === 0x41e4) && (up === 0xff01 || up === 0xff0b || up === 0xff00)) {
    const isCzKb = /ace60|ace68|ace75|jet75|gt75|god60|mix87|zero75x|keyboard/i.test(prod);
    const name = prod || (isCzKb ? '迈从 CZ 磁轴键盘' : '迈从 HID4D 无线鼠标');
    return {
      engine: 'mchose-suite',
      protocolId: 'mchose-suite',
      deviceName: name,
      spec: {
        id: `mchose-h4d-${vid.toString(16)}-${pid.toString(16)}`,
        name,
        brand: '迈从 MCHOSE',
        model: isCzKb ? '迈从磁轴键盘' : '迈从 A7 / A5 / K7 系列',
        kind: isCzKb ? 'keyboard' : 'mouse',
        variant: 'hid4d',
        protocolName: 'MCHOSE HID4D',
        mode: 'dongle24g',
        vid,
        pid,
        usagePage: up,
      },
    };
  }

  // 7. AULA SC580 (089D:062F / 088D:062E on 0xFF00:0x0001)
  if (((vid === 0x089d && pid === 0x062f) || (vid === 0x088d && pid === 0x062e)) && up === 0xff00 && u === 0x0001) {
    return {
      engine: 'aula-suite',
      protocolId: 'aula-suite',
      deviceName: '狼蛛 SC580',
      spec: {
        id: 'aula-sc580',
        name: '狼蛛 SC580',
        brand: '狼蛛 AULA',
        model: 'AULA SC580 无线游戏鼠标',
        kind: 'mouse',
        variant: 'sc580',
        protocolId: 'aula-suite',
        protocolName: 'AULA SC580 (0x0F)',
        mode: vid === 0x088d ? 'wired' : 'dongle24g',
        vid,
        pid,
        usagePage: up,
      },
    };
  }

  // 8. AULA SC900 Pro 8K & INCOTT G23/G24 Pro (093A:522C / 622C on 0xFF05:0x0001)
  if (vid === 0x093a && (pid === 0x522c || pid === 0x622c) && up === 0xff05 && u === 0x0001) {
    const isIncott = /incott|g23|g24|ghero|zero/i.test(prod);
    const name = isIncott ? (prod || '因科特 G23 Pro') : '狼蛛 SC900 Pro 8K';
    return {
      engine: 'aula-suite',
      protocolId: 'aula-suite',
      deviceName: name,
      spec: {
        id: isIncott ? `incott-${pid.toString(16)}` : `aula-sc900-${pid.toString(16)}`,
        name,
        brand: isIncott ? 'INCOTT 因科特' : '狼蛛 AULA',
        model: isIncott ? 'PixArt 8K 无线鼠标' : 'SC900 Pro 8K 无线鼠标',
        kind: 'mouse',
        variant: 'pixart-09',
        protocolId: 'aula-suite',
        protocolName: 'PixArt 0x09 Push',
        mode: pid === 0x622c ? 'wired' : 'dongle24g',
        vid,
        pid,
        usagePage: up,
      },
    };
  }

  // 9. AULA Hub AA 10 Keyboards (0C45:FEFE / 0C45:FEFC / 38A6)
  if ((vid === 0x0c45 && (pid === 0xfefe || pid === 0xfefc)) || vid === 0x38a6) {
    if (up === 0xff00 || up === 0xff80 || up === 0x0000 || u === 0x0061) {
      const name = prod || (pid === 0xfefc ? '狼蛛 F75 / F87' : '狼蛛 F87 Pro V2');
      return {
        engine: 'aula-suite',
        protocolId: 'aula-suite',
        deviceName: name,
        spec: {
          id: `aula-kbd-${vid.toString(16)}-${pid.toString(16)}`,
          name,
          brand: '狼蛛 AULA',
          model: 'AULA 三模机械键盘',
          kind: 'keyboard',
          variant: 'kbd-aa',
          protocolId: 'aula-suite',
          protocolName: 'AULA Hub AA 10',
          mode: vid === 0x38a6 ? 'wired' : 'dongle24g',
          vid,
          pid,
          usagePage: up,
        },
      };
    }
  }

  // 10. Compx 17B generic wireless mice
  if (COMPX_VENDORS.has(vid) && up === 0xff02 && u === 0x0002) {
    return {
      engine: 'compx-17b',
      protocolId: 'compx-17b',
      deviceName: lookupCompxModel(vid, pid, prod).name,
    };
  }

  // 11. ATK 64B Nordic (0xFF04 / 0xFF05) & MouseInfo (0xFFA0 / 0xFF88)
  if ((vid === 0x373b || vid === 0x3554) && (up === 0xff04 || up === 0xff05)) {
    return {
      engine: 'atk-64b',
      protocolId: 'atk-64b',
      deviceName: prod || 'ATK / VXE 8K 无线鼠标',
      variant: '54l15',
    };
  }
  if (vid === 0x373b && (up === 0xffa0 || up === 0xff88)) {
    return {
      engine: 'atk-64b',
      protocolId: 'atk-64b',
      deviceName: prod || 'ATK 无线鼠标',
      variant: 'mouseinfo',
    };
  }

  // 12. Rapoo Gen-2 Report 0x07
  if (vid === RAPOO_VID && up === 0xff00 && u === 0x0002) {
    return {
      engine: 'rapoo-r7',
      protocolId: 'rapoo-r7',
      deviceName: lookupRapooModel(pid, prod).name,
    };
  }

  // 13. RongYuan 0xF7 (Akko / MonsGeek / WOBKEY Rainy S1)
  if (RONGYUAN_VIDS.has(vid) && u === 0x0002) {
    const isRainyS1 = vid === 0x3151 && pid === 0x5043;
    return {
      engine: 'rongyuan-f7',
      protocolId: 'rongyuan-f7',
      deviceName: isRainyS1 ? 'WOB Rainy S1' : prod || 'Akko / MonsGeek 2.4G',
    };
  }

  // 14. Logitech HID++ 2.0
  if (vid === LOGITECH_VID && up === 0xff00) {
    return {
      engine: 'logitech-hidpp20',
      protocolId: 'logitech-hidpp20',
      deviceName: prod || 'Logitech HID++ 2.0',
    };
  }

  // 15. Razer 90B Feature
  if (vid === RAZER_VID && RAZER_MOUSE_CATALOG[pid]) {
    return {
      engine: 'razer-90b',
      protocolId: 'razer-90b',
      deviceName: RAZER_MOUSE_CATALOG[pid].name,
    };
  }

  // 16. Universal QMK / VIA keyboards
  if (up === VIA_USAGE_PAGE && u === VIA_USAGE_ID) {
    return {
      engine: 'qmk-via',
      protocolId: 'qmk-via',
      deviceName: prod || 'QMK / VIA 键盘',
    };
  }

  return null;
}

interface ManagedEntry {
  kind: DeviceKind;
  protocolId: string;
  adapter: IDeviceAdapter<MouseConfig | KeyboardConfig, MouseConfigPatch | KeyboardConfigPatch> & {
    syncConnectedChannels(allDevices: HID.Device[]): void;
    hasChannels?: () => boolean;
  };
}

export class DeviceRegistry {
  private readonly a950Queue: HidQueue;
  private readonly v87Queue: HidQueue;
  private readonly a950: DareuA950Adapter;
  private readonly v87: VxeV87Adapter;
  private readonly dynamicAdapters = new Map<string, ManagedEntry>();

  constructor(private readonly extensionHost: ExtensionHost) {
    this.a950Queue = this.createQueue('dareu-a950', 18);
    this.v87Queue = this.createQueue('vxe-v87', 12);
    this.a950 = new DareuA950Adapter(this.a950Queue);
    this.v87 = new VxeV87Adapter(this.v87Queue);
  }

  private createQueue(deviceId: string, minGapMs: number): HidQueue {
    const q = new HidQueue(deviceId, minGapMs);
    for (const hook of this.extensionHost.getInspectorHooks()) {
      q.addHook(hook);
    }
    return q;
  }

  buildTopologyKey(allDevices: HID.Device[]): string {
    return allDevices
      .filter(
        (d) =>
          RELEVANT_VIDS.has(d.vendorId) ||
          (d.usagePage !== undefined && RELEVANT_USAGE_PAGES.has(d.usagePage))
      )
      .map((d) => `${d.vendorId}:${d.productId}:${d.usagePage ?? 0}:${d.path ?? ''}`)
      .sort()
      .join('|');
  }

  syncHidDevices(allDevices: HID.Device[]): void {
    this.a950.syncConnectedChannels(allDevices);
    this.v87.syncConnectedChannels(allDevices);

    const wantedDynamic = new Map<
      string,
      {
        kind: DeviceKind;
        protocolId: string;
        create: () => ManagedEntry['adapter'];
      }
    >();

    for (const d of allDevices) {
      if (!d.path) continue;
      const cls = classifyHidEndpoint(d);
      if (!cls || cls.engine === 'dareu-a950' || cls.engine === 'vxe-v87') continue;

      const vid = d.vendorId;
      const pid = d.productId;
      const up = d.usagePage ?? 0;

      if (cls.engine === 'weisheng-sibling') {
        const id = `weisheng-${pid.toString(16)}`;
        if (!wantedDynamic.has(id)) {
          wantedDynamic.set(id, {
            kind: 'keyboard',
            protocolId: 'weisheng-64b',
            create: () =>
              new VxeV87Adapter(this.createQueue(id, 12), {
                id,
                name: cls.deviceName,
                brand: 'VGN / VXE',
                model: `${cls.deviceName} (Weisheng 64B)`,
                wiredPids: [pid],
                donglePids: [pid],
              }),
          });
        }
      } else if (cls.engine === 'aula-suite') {
        if (!wantedDynamic.has(cls.spec.id)) {
          wantedDynamic.set(cls.spec.id, {
            kind: cls.spec.kind,
            protocolId: cls.spec.protocolId,
            create: () => new AulaDeviceAdapter(this.createQueue(cls.spec.id, 16), cls.spec),
          });
        }
      } else if (cls.engine === 'mchose-suite') {
        if (!wantedDynamic.has(cls.spec.id)) {
          wantedDynamic.set(cls.spec.id, {
            kind: cls.spec.kind,
            protocolId: 'mchose-suite',
            create: () => new MchoseAdapter(this.createQueue(cls.spec.id, 16), cls.spec),
          });
        }
      } else if (cls.engine === 'compx-17b') {
        const profile = lookupCompxModel(vid, pid, d.product);
        if (!wantedDynamic.has(profile.mergeKey)) {
          wantedDynamic.set(profile.mergeKey, {
            kind: 'mouse',
            protocolId: 'compx-17b',
            create: () => new CompxMouseAdapter(this.createQueue(profile.mergeKey, 18), profile),
          });
        }
      } else if (cls.engine === 'atk-64b') {
        const id = `atk64-${vid.toString(16)}-${pid.toString(16)}`;
        if (!wantedDynamic.has(id)) {
          wantedDynamic.set(id, {
            kind: 'mouse',
            protocolId: 'atk-64b',
            create: () =>
              new AtkMouseAdapter(this.createQueue(id, 16), vid, pid, up, cls.variant, cls.deviceName),
          });
        }
      } else if (cls.engine === 'rapoo-r7') {
        const meta = lookupRapooModel(pid, d.product);
        if (!wantedDynamic.has(meta.mergeKey)) {
          wantedDynamic.set(meta.mergeKey, {
            kind: 'mouse',
            protocolId: 'rapoo-r7',
            create: () => new RapooMouseAdapter(this.createQueue(meta.mergeKey, 16), meta),
          });
        }
      } else if (cls.engine === 'rongyuan-f7') {
        const id = `rongyuan-${vid.toString(16)}-${pid.toString(16)}`;
        if (!wantedDynamic.has(id)) {
          const isRainyS1 = vid === 0x3151 && pid === 0x5043;
          wantedDynamic.set(id, {
            kind: isRainyS1 ? 'mouse' : 'keyboard',
            protocolId: 'rongyuan-f7',
            create: () => new RongYuanAdapter(this.createQueue(id, 16), vid, pid, d.product),
          });
        }
      } else if (cls.engine === 'logitech-hidpp20') {
        const id = `logitech-${pid.toString(16)}`;
        if (!wantedDynamic.has(id)) {
          wantedDynamic.set(id, {
            kind: 'mouse',
            protocolId: 'logitech-hidpp20',
            create: () => new LogitechMouseAdapter(this.createQueue(id, 14), pid, d.product),
          });
        }
      } else if (cls.engine === 'razer-90b') {
        const meta = RAZER_MOUSE_CATALOG[pid];
        if (!wantedDynamic.has(meta.mergeKey)) {
          wantedDynamic.set(meta.mergeKey, {
            kind: 'mouse',
            protocolId: 'razer-90b',
            create: () => new RazerMouseAdapter(this.createQueue(meta.mergeKey, 20), meta),
          });
        }
      } else if (cls.engine === 'qmk-via') {
        const id = `via-${vid.toString(16)}-${pid.toString(16)}`;
        if (!wantedDynamic.has(id)) {
          wantedDynamic.set(id, {
            kind: 'keyboard',
            protocolId: 'qmk-via',
            create: () =>
              new ViaKeyboardAdapter(this.createQueue(id, 12), vid, pid, d.product, d.manufacturer),
          });
        }
      }
    }

    for (const [id, spec] of wantedDynamic) {
      if (!this.dynamicAdapters.has(id)) {
        this.dynamicAdapters.set(id, {
          kind: spec.kind,
          protocolId: spec.protocolId,
          adapter: spec.create(),
        });
      }
    }

    for (const [id, entry] of Array.from(this.dynamicAdapters.entries())) {
      entry.adapter.syncConnectedChannels(allDevices);
      if (entry.adapter.hasChannels && !entry.adapter.hasChannels()) {
        entry.adapter.dispose();
        this.dynamicAdapters.delete(id);
      }
    }
  }

  private getAllEntries(): ManagedEntry[] {
    return [
      { kind: 'mouse', protocolId: 'compx-17b', adapter: this.a950 },
      { kind: 'keyboard', protocolId: 'weisheng-64b', adapter: this.v87 },
      ...this.dynamicAdapters.values(),
    ];
  }

  async getSummaries(): Promise<LogicalDeviceSummary[]> {
    const out: LogicalDeviceSummary[] = [];
    for (const entry of this.getAllEntries()) {
      const s = await entry.adapter.getSummary();
      if (s.availableModes.length > 0) out.push(s);
    }
    return out;
  }

  getCachedSummaries(): LogicalDeviceSummary[] {
    const out: LogicalDeviceSummary[] = [];
    const s1 = this.a950.getCachedSummary();
    if (s1.availableModes.length > 0) out.push(s1);
    const s2 = this.v87.getCachedSummary();
    if (s2.availableModes.length > 0) out.push(s2);
    for (const entry of this.dynamicAdapters.values()) {
      const s = (entry.adapter as { getCachedSummary?: () => LogicalDeviceSummary }).getCachedSummary?.();
      if (s && s.availableModes.length > 0) out.push(s);
    }
    return out;
  }

  async refreshBatteries(): Promise<void> {
    for (const entry of this.getAllEntries()) {
      await entry.adapter.refreshBattery().catch(() => undefined);
    }
  }

  async wakeSleepingDevices(): Promise<boolean> {
    let anyWoke = false;
    for (const entry of this.getAllEntries()) {
      if (entry.adapter.getState() === 'sleeping') {
        await entry.adapter.refreshBattery().catch(() => undefined);
        if (entry.adapter.getState() === 'online') anyWoke = true;
      }
    }
    return anyWoke;
  }

  private findEntry(deviceId: string, expectedKind: DeviceKind): ManagedEntry {
    const hit = this.getAllEntries().find((e) => e.adapter.id === deviceId && e.kind === expectedKind);
    if (!hit) {
      throw new Error(`未找到${expectedKind === 'mouse' ? '鼠标' : '键盘'}设备: ${deviceId}`);
    }
    return hit;
  }

  async readMouseConfig(deviceId: string): Promise<MouseConfig> {
    const entry = this.findEntry(deviceId, 'mouse');
    return (await entry.adapter.readFullConfig()) as MouseConfig;
  }

  async applyMousePatch(deviceId: string, patch: MouseConfigPatch): Promise<MouseConfig> {
    const entry = this.findEntry(deviceId, 'mouse');
    return (await entry.adapter.applyPatch(patch)) as MouseConfig;
  }

  async readKeyboardConfig(deviceId: string): Promise<KeyboardConfig> {
    const entry = this.findEntry(deviceId, 'keyboard');
    return (await entry.adapter.readFullConfig()) as KeyboardConfig;
  }

  async applyKeyboardPatch(deviceId: string, patch: KeyboardConfigPatch): Promise<KeyboardConfig> {
    const entry = this.findEntry(deviceId, 'keyboard');
    return (await entry.adapter.applyPatch(patch)) as KeyboardConfig;
  }

  scanRawHid(allDevices: HID.Device[]): RawHidDeviceInfo[] {
    const seen = new Set<string>();
    const result: RawHidDeviceInfo[] = [];

    for (const d of allDevices) {
      const vid = d.vendorId;
      const pid = d.productId;
      const up = d.usagePage ?? 0;
      const u = d.usage ?? 0;
      const key = `${vid}:${pid}:${up}:${u}`;
      if (seen.has(key)) continue;
      seen.add(key);

      const cls = classifyHidEndpoint(d);

      result.push({
        vendorId: vid,
        productId: pid,
        manufacturer: d.manufacturer?.trim() || '-',
        product: d.product?.trim() || '-',
        usagePage: up,
        usage: u,
        matchedProtocolId: cls?.protocolId ?? null,
        matchedDeviceName: cls?.deviceName ?? null,
      });
    }

    return result.sort((a, b) => {
      if (a.matchedProtocolId && !b.matchedProtocolId) return -1;
      if (!a.matchedProtocolId && b.matchedProtocolId) return 1;
      return a.vendorId - b.vendorId || a.productId - b.productId;
    });
  }

  dispose(): void {
    this.a950.dispose();
    this.v87.dispose();
    for (const entry of this.dynamicAdapters.values()) {
      entry.adapter.dispose();
    }
    this.dynamicAdapters.clear();
  }
}
