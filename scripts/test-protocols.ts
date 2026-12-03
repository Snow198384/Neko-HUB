import assert from 'node:assert/strict';
import { classifyHidEndpoint } from '../src/main/devices/DeviceRegistry';
import {
  buildAtk54L15Battery,
  buildAtkMouseInfo,
  parseAtk54L15Battery,
  parseAtkMouseInfo,
} from '../src/main/devices/atk/protocol';
import {
  buildAulaKbdAaBattery,
  buildAulaSc580Battery,
  parseAulaKbdAaBattery,
  parseAulaSc580Battery,
  parsePixart09Battery,
} from '../src/main/devices/aula/protocol';
import {
  buildCompxPacket,
  compxChecksum,
  compxHzToRateId,
  compxRateIdToHz,
  decodePaw3395Dpi,
  encodePaw3395Dpi,
  parseCompxBattery,
} from '../src/main/devices/compx/protocol';
import {
  buildHidpp20Packet,
  buildSetSensorDpiParams,
  hzToRateMs,
  parseGetSensorDpi,
  parseLegacyBattery,
  parseReportRateList,
  parseUnifiedBattery,
  rateMsToHz,
} from '../src/main/devices/logitech/protocol';
import {
  buildBytech20Battery,
  buildMchoseHid4d,
  buildMchoseM7,
  buildMchoseQhw,
  parseBytech20Battery,
  parseMchoseHid4d,
  parseMchoseM7,
  parseMchoseQhw,
  xorRange,
} from '../src/main/devices/mchose/protocol';
import { parseRapooR7Battery } from '../src/main/devices/rapoo/protocol';
import {
  buildRazerReport,
  parseRazerResponse,
  razerChecksum,
  razerHzToPollV1Code,
  razerHzToPollV2Code,
  razerPollV1CodeToHz,
  razerPollV2CodeToHz,
} from '../src/main/devices/razer/protocol';
import { buildRongYuanF7, parseRongYuanF7 } from '../src/main/devices/rongyuan/protocol';
import {
  VIA_CHANNEL_RGB_MATRIX,
  VIA_CMD_DYNAMIC_KEYMAP_GET_KEYCODE,
  VIA_CMD_DYNAMIC_KEYMAP_SET_KEYCODE,
  VIA_RGB_BRIGHTNESS,
  buildViaKeycodeGet,
  buildViaKeycodeSet,
  buildViaPacket,
  buildViaRgbGet,
  buildViaRgbSet,
  hexToHsvByte,
  hsvByteToHex,
  parseViaVersion,
} from '../src/main/devices/via/protocol';

let passed = 0;
function test(name: string, fn: () => void): void {
  fn();
  passed++;
  console.log(`  [PASS] ${name}`);
}

console.log('Running Neko HUB 10-Protocol & Routing Audit Tests...\n');

// 1. Compx 17B
test('Compx 17B checksum & battery packet (08 04 ... 49)', () => {
  const pkt = buildCompxPacket(0x04);
  assert.equal(pkt.length, 17);
  assert.equal(pkt[0], 0x08);
  assert.equal(pkt[1], 0x04);
  assert.equal(pkt[16], 0x49);
  const sum = pkt.reduce((acc, b) => acc + b, 0) & 0xff;
  assert.equal(sum, 0x55);
  assert.equal(compxChecksum(pkt), 0x49);
});

test('Compx battery + voltage parsing', () => {
  const payload = new Uint8Array(16).fill(0);
  payload[5] = 0x23;
  payload[6] = 0x00;
  payload[7] = 0x0e;
  payload[8] = 0x94;
  assert.deepEqual(parseCompxBattery(payload), { level: 35, charging: false, voltageMv: 3732 });
});

test('Compx PAW3395 DPI encode/decode round-trip', () => {
  for (const dpi of [400, 800, 1600, 3200, 6400, 12800, 26000]) {
    const { lo, hi } = encodePaw3395Dpi(dpi);
    assert.equal(decodePaw3395Dpi(lo, hi), dpi);
  }
});

test('Compx polling rate mapping 125..8000Hz', () => {
  for (const hz of [125, 250, 500, 1000, 2000, 4000, 8000]) {
    assert.equal(compxRateIdToHz(compxHzToRateId(hz)), hz);
  }
});

// 2. Logitech HID++ 2.0
test('Logitech HID++ 2.0 packet framing', () => {
  const pkt = buildHidpp20Packet(0x01, 0x05, 0x03, [0x00, 0x06, 0x40], true);
  assert.equal(pkt.length, 20);
  assert.equal(pkt[0], 0x11);
  assert.equal(pkt[3], 0x3b);
});

test('Logitech UnifiedBattery 0x1004 & BatteryStatus 0x1000', () => {
  assert.deepEqual(parseUnifiedBattery(Uint8Array.from([82, 0x04, 0])), { level: 82, charging: false });
  assert.deepEqual(parseUnifiedBattery(Uint8Array.from([0, 0x08, 3])), { level: 100, charging: false });
  assert.deepEqual(parseUnifiedBattery(Uint8Array.from([45, 0x04, 1])), { level: 45, charging: true });
  assert.deepEqual(parseLegacyBattery(Uint8Array.from([0, 0, 3])), { level: 100, charging: false });
});

test('Logitech AdjustableDPI 0x2201 & ReportRate 0x8060', () => {
  assert.deepEqual(buildSetSensorDpiParams(0, 1600), [0, 0x06, 0x40]);
  assert.deepEqual(parseGetSensorDpi(Uint8Array.from([0, 0x06, 0x40, 0x03, 0x20])), { currentDpi: 1600, defaultDpi: 800 });
  assert.deepEqual(parseReportRateList(0x8b), [125, 250, 500, 1000]);
  for (const hz of [125, 250, 500, 1000]) assert.equal(rateMsToHz(hzToRateMs(hz)), hz);
});

// 3. Razer 90B Feature Report
test('Razer 90B packet layout & XOR CRC + 8K poll rate', () => {
  const pkt91 = buildRazerReport(0x04, 0x05, 0x07, [0x01, 0x06, 0x40, 0x06, 0x40, 0x00, 0x00], 0x1f);
  assert.equal(pkt91.length, 91);
  assert.equal(pkt91[1 + 88], razerChecksum(pkt91.slice(1)));
  pkt91[1] = 0x02;
  const parsed = parseRazerResponse(pkt91);
  assert.ok(parsed && parsed.status === 0x02);
  for (const hz of [125, 500, 1000]) assert.equal(razerPollV1CodeToHz(razerHzToPollV1Code(hz)), hz);
  for (const hz of [125, 250, 500, 1000, 2000, 4000, 8000]) assert.equal(razerPollV2CodeToHz(razerHzToPollV2Code(hz)), hz);
});

// 4. QMK / VIA 32B Raw HID
test('QMK / VIA version, RGB Matrix, keycodes & HSV round-trip', () => {
  const verPayload = new Uint8Array(32).fill(0);
  verPayload[0] = 0x01;
  verPayload[2] = 0x0d;
  assert.equal(parseViaVersion(verPayload), 'v13');
  assert.equal(buildViaRgbGet(VIA_CHANNEL_RGB_MATRIX, VIA_RGB_BRIGHTNESS)[2], VIA_CHANNEL_RGB_MATRIX);
  assert.equal(buildViaRgbSet(VIA_CHANNEL_RGB_MATRIX, VIA_RGB_BRIGHTNESS, 200)[4], 200);
  assert.equal(buildViaKeycodeGet(1, 2, 3)[1], VIA_CMD_DYNAMIC_KEYMAP_GET_KEYCODE);
  assert.equal(buildViaKeycodeSet(0, 1, 2, 0x0029)[1], VIA_CMD_DYNAMIC_KEYMAP_SET_KEYCODE);
  assert.equal(buildViaPacket(0x11)[1], 0x11);
  const hsv = hexToHsvByte('#38bdf8');
  assert.equal(hsvByteToHex(hsv.h, hsv.s).length, 7);
});

// 5. MCHOSE Suite (HID4D, MC Feature M7, QHW V3, Bytech 20B)
test('MCHOSE HID4D 0x4D packet & VID-aligned battery parse', () => {
  const pkt = buildMchoseHid4d(0x0900, 64);
  assert.equal(pkt.length, 64);
  assert.equal(pkt[0], 0x4d);
  assert.equal(pkt[8], xorRange(pkt, 2, 7));

  const resp = new Uint8Array(64).fill(0);
  resp[6] = 0x37; // VID 0x3837 LE
  resp[7] = 0x38;
  resp[6 + 11] = 1; // charging
  resp[6 + 12] = 78; // 78%
  assert.deepEqual(parseMchoseHid4d(resp, 0x3837), { level: 78, charging: true });
  assert.equal(parseMchoseHid4d(Uint8Array.from([0xff, 0x00, 0x00, ...new Array(15).fill(0)]), 0x3837), null);
});

test('MCHOSE MC Feature M7 0x11 inverted frame & sleep detection', () => {
  const pkt = buildMchoseM7(0x06, 21);
  assert.equal(pkt.length, 21);
  assert.equal(pkt[0], 0x11);
  assert.equal(pkt[1], 0x06 ^ 0xff);

  // Active battery 85%, discharging
  const dec = new Uint8Array(15).fill(0);
  dec[9] = 85;
  dec[10] = 0;
  const raw = new Uint8Array(17);
  raw[0] = 0x11;
  raw[1] = 0x06 ^ 0xff;
  for (let i = 0; i < dec.length; i++) raw[2 + i] = dec[i] ^ 0xff;
  assert.deepEqual(parseMchoseM7(raw, 0x06), { level: 85, charging: false });

  // All-zero inverted -> sleeping
  const sleepRaw = new Uint8Array(15).fill(0xff);
  sleepRaw[0] = 0x11;
  sleepRaw[1] = 0x06 ^ 0xff;
  assert.deepEqual(parseMchoseM7(sleepRaw, 0x06), { level: 0, charging: false, sleeping: true });
});

test('MCHOSE QHW V3 (flags=0x03) CRC & 0x0904 battery parse', () => {
  const pkt = buildMchoseQhw(0x0904, 5, 32);
  assert.equal(pkt.length, 32);
  assert.equal(pkt[2], 0x03);
  assert.equal(pkt[7], 5);
  assert.equal(pkt[8], xorRange(pkt, 2, 7));

  const resp = new Uint8Array(14).fill(0);
  resp[0] = 0x4d;
  resp[1] = 0x01;
  resp[2] = 0x03;
  resp[3] = 2; // dlen
  resp[4] = 0x04;
  resp[5] = 0x09; // cmd 0x0904
  resp[6] = 0x00;
  resp[7] = 5; // seq
  resp[8] = 0; // discharging
  resp[9] = 92; // 92%
  resp[10] = xorRange(resp.slice(1), 1, 8);
  assert.deepEqual(parseMchoseQhw(resp, 0x0904, 5), { level: 92, charging: false });
});

test('Bytech 20B 2.4G (13 4A 01 ... 5E) checksum & parse', () => {
  const pkt = buildBytech20Battery();
  assert.equal(pkt.length, 20);
  assert.equal(pkt[19], 0x5e);
  const resp = Uint8Array.from([0x13, 0x4a, 0x01, 0x00, 0x04, 67, 0x01]);
  assert.deepEqual(parseBytech20Battery(resp), { level: 67, charging: true });
});

// 6. AULA & INCOTT
test('AULA SC580 (0x0F 0x30) & offline parse', () => {
  const pkt = buildAulaSc580Battery(false);
  assert.equal(pkt.length, 33);
  assert.equal(pkt[0], 0x0f);
  assert.equal(pkt[2], 0x30);
  const okResp = new Uint8Array(16).fill(0);
  okResp[0] = 0x0f;
  okResp[3] = 0x00;
  okResp[14] = 64;
  okResp[15] = 1;
  assert.deepEqual(parseAulaSc580Battery(okResp), { level: 64, charging: true });
  okResp[3] = 0x02;
  assert.deepEqual(parseAulaSc580Battery(okResp), { level: 0, charging: false, offline: true });
});

test('AULA SC900 Pro & INCOTT PixArt 0x09 passive push', () => {
  assert.deepEqual(parsePixart09Battery(Uint8Array.from([0x09, 0x80 | 55, 0x21])), { level: 55, charging: true });
  assert.equal(parsePixart09Battery(Uint8Array.from([0x09, 120, 0x21])), null);
});

test('AULA Hub AA 10 keyboard battery parse', () => {
  const pkt = buildAulaKbdAaBattery(33);
  assert.equal(pkt[1], 0xaa);
  assert.equal(pkt[2], 0x10);
  const resp = new Uint8Array(28).fill(0);
  resp[0] = 0x00;
  resp[1] = 0x55;
  resp[2] = 0x10;
  resp[1 + 8 + 17] = 88;
  resp[1 + 8 + 18] = 0;
  assert.deepEqual(parseAulaKbdAaBattery(resp), { level: 88, charging: false });
});

// 7. ATK 64B (54L15 & MouseInfo)
test('ATK nRF54L15 64B & MouseInfo 0x13', () => {
  const p1 = buildAtk54L15Battery();
  assert.equal(p1.length, 64);
  assert.equal(p1[2], 0x72);
  assert.deepEqual(parseAtk54L15Battery(Uint8Array.from([0x08, 0x72, 0x00, 0x00, 0x00, 0x07, 0x00, 74])), {
    level: 74,
    charging: false,
  });

  const p2 = buildAtkMouseInfo(0x08);
  assert.equal(p2[1], 0x13);
  const miResp = new Uint8Array(20).fill(0);
  miResp[0] = 0x13;
  miResp[16] = 1;
  miResp[17] = 61;
  miResp[18] = 0;
  assert.deepEqual(parseAtkMouseInfo(miResp), { level: 61, charging: true });
});

// 8. Rapoo Report 0x07
test('Rapoo Report 0x07 (incl. 0xB0 cybercafe offset & link mode)', () => {
  assert.deepEqual(parseRapooR7Battery(Uint8Array.from([0x07, 0x02, 0, 0, 0, 0, 0, 2, 91])), {
    level: 91,
    charging: true,
    mode: 'wired',
  });
  assert.deepEqual(parseRapooR7Battery(Uint8Array.from([0x07, 0xb0, 0x00, 0, 0, 0, 0, 0, 1, 77])), {
    level: 77,
    charging: false,
    mode: 'dongle24g',
  });
});

// 9. RongYuan 0xF7
test('RongYuan 0xF7 legacy & v2 battery parse', () => {
  assert.equal(buildRongYuanF7()[1], 0xf7);
  assert.deepEqual(parseRongYuanF7(Uint8Array.from([0x00, 0xf7, 80, 0, 1, 1, 0, 1])), {
    level: 80,
    charging: true,
  });
  assert.deepEqual(parseRongYuanF7(Uint8Array.from([0x00, 0x00, 0x00, 66, 0, 0, 0x01, 0x02])), {
    level: 66,
    charging: true,
  });
});

// 10. Routing-Collision Audit Tests
test('Routing Audit: 3554:FA09 routes to Bytech keyboard, NOT Compx mouse', () => {
  const cls = classifyHidEndpoint({ vendorId: 0x3554, productId: 0xfa09, usagePage: 0xff02, usage: 0x0002 });
  assert.ok(cls && cls.engine === 'aula-suite' && cls.spec.kind === 'keyboard');
});

test('Routing Audit: 260D:1074 & 320F:5055 lock to Dareu A950 & VXE V87', () => {
  const c1 = classifyHidEndpoint({ vendorId: 0x260d, productId: 0x1074, usagePage: 0xff02, usage: 0x0002 });
  const c2 = classifyHidEndpoint({ vendorId: 0x320f, productId: 0x5055, usagePage: 0xff1c, usage: 0x0092 });
  assert.equal(c1?.engine, 'dareu-a950');
  assert.equal(c2?.engine, 'vxe-v87');
});

test('Routing Audit: MCHOSE 0x3837 UsagePage split & 093A:522C AULA/INCOTT split', () => {
  const qhw = classifyHidEndpoint({ vendorId: 0x3837, productId: 0x1015, usagePage: 0xff80, usage: 0x0001 });
  const h4d = classifyHidEndpoint({ vendorId: 0x3837, productId: 0x9999, usagePage: 0xff01, usage: 0x0000 });
  const sc900 = classifyHidEndpoint({ vendorId: 0x093a, productId: 0x522c, usagePage: 0xff05, usage: 0x0001, product: 'AULA SC900 Pro' });
  const g23 = classifyHidEndpoint({ vendorId: 0x093a, productId: 0x522c, usagePage: 0xff05, usage: 0x0001, product: 'INCOTT G23 Pro' });
  assert.ok(qhw?.engine === 'mchose-suite' && qhw.spec.variant === 'qhw-v3');
  assert.ok(h4d?.engine === 'mchose-suite' && h4d.spec.variant === 'hid4d');
  assert.ok(sc900?.engine === 'aula-suite' && sc900.spec.brand.includes('狼蛛'));
  assert.ok(g23?.engine === 'aula-suite' && g23.spec.brand.includes('INCOTT'));
});

console.log(`\nAll ${passed} protocol & routing audit tests passed.`);
