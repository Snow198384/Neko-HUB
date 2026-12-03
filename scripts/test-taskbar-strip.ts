import assert from 'node:assert/strict';
import { DEFAULT_TRAY_SETTINGS } from '../src/shared/types';
import { BatteryHistoryStore } from '../src/main/extensions/batteryHistory';
import { computeHoverCardBounds, computeStripBounds } from '../src/main/extensions/win32Taskbar';
import { resolveBatteryHubColor } from '../src/renderer/components/BatteryHubGlyphs';

let passed = 0;
function test(name: string, fn: () => void): void {
  fn();
  passed++;
  console.log(`  [PASS] ${name}`);
}

console.log('Running BatteryHub Taskbar Strip & History Unit Tests...\n');

test('BatteryHistoryStore records, deduplicates, and estimates discharging hours', () => {
  const store = new BatteryHistoryStore(null);
  const t0 = 1_700_000_000_000;
  store.record('a950', 90, false, t0);
  // Duplicate within 10min should be skipped
  store.record('a950', 90, false, t0 + 60_000);
  assert.equal(store.getTelemetry('a950', t0 + 60_000).points.length, 1);

  // 2 hours later: 80% (dropped 10% in 2h = 5%/h -> 80 / 5 = 16.0h left)
  const t2 = t0 + 2 * 3600_000;
  store.record('a950', 80, false, t2);
  const tel = store.getTelemetry('a950', t2);
  assert.equal(tel.points.length, 2);
  assert.equal(tel.estimatedHoursLeft, 16);

  // When charging, estimatedHoursLeft is null
  store.record('a950', 82, true, t2 + 120_000);
  assert.equal(store.estimateRemainingHours('a950', t2 + 120_000), null);
});

test('computeStripBounds docks cleanly left of TrayNotifyWnd and handles fallback', () => {
  const tb = { x: 0, y: 1032, width: 1920, height: 48 };
  const exact = computeStripBounds({
    taskbarDip: tb,
    notifyLeftDip: 1680,
    stripWidth: 140,
    offsetX: 12,
  });
  assert.equal(exact.y, 1032);
  assert.equal(exact.height, 48);
  assert.equal(exact.width, 140);
  assert.equal(exact.x, 1680 - 12 - 140 - 6);

  const fallback = computeStripBounds({
    taskbarDip: tb,
    notifyLeftDip: null,
    stripWidth: 140,
    offsetX: 12,
  });
  assert.ok(fallback.x > 48 && fallback.x + fallback.width <= 1920);
});

test('computeHoverCardBounds centers above strip anchor and clamps inside display', () => {
  const tb = { x: 0, y: 1032, width: 1920, height: 48 };
  const display = { x: 0, y: 0, width: 1920, height: 1080 };
  const card = computeHoverCardBounds({
    taskbarDip: tb,
    anchorCenterX: 1600,
    cardWidth: 312,
    cardHeight: 258,
    displayBounds: display,
  });
  assert.equal(card.x, 1600 - 156);
  assert.equal(card.y, 1032 - 258 - 8);

  // Clamping near right edge
  const clamped = computeHoverCardBounds({
    taskbarDip: tb,
    anchorCenterX: 1900,
    cardWidth: 312,
    cardHeight: 258,
    displayBounds: display,
  });
  assert.equal(clamped.x, 1920 - 312 - 8);
});

test('BatteryHub semantic colors match Windows 11 dark/light taskbar rules', () => {
  const full = resolveBatteryHubColor({
    level: 100,
    charging: false,
    fullOnPower: true,
    sleeping: false,
    lightTaskbar: false,
    colorByLevel: true,
    lowThreshold: 15,
  });
  assert.equal(full.primary, '#60cdff');
  assert.equal(full.bolt, '#60cdff');

  const chg = resolveBatteryHubColor({
    level: 10,
    charging: true,
    fullOnPower: false,
    sleeping: false,
    lightTaskbar: true,
    colorByLevel: true,
    lowThreshold: 15,
  });
  assert.equal(chg.primary, '#107c10');
  assert.equal(chg.bolt, '#107c10');

  const low = resolveBatteryHubColor({
    level: 15,
    charging: false,
    fullOnPower: false,
    sleeping: false,
    lightTaskbar: false,
    colorByLevel: false,
    lowThreshold: 15,
  });
  assert.equal(low.primary, '#ff5a5a');
  assert.equal(low.bolt, null);

  const sleep = resolveBatteryHubColor({
    level: 85,
    charging: false,
    fullOnPower: false,
    sleeping: true,
    lightTaskbar: false,
    colorByLevel: false,
    lowThreshold: 15,
  });
  assert.equal(sleep.primary, '#828282');
});

test('DEFAULT_TRAY_SETTINGS has battery display disabled by default', () => {
  assert.equal(DEFAULT_TRAY_SETTINGS.showTaskbarStrip, false);
  assert.equal(DEFAULT_TRAY_SETTINGS.closeToTray, true);
});

console.log(`\nAll ${passed} taskbar strip & history tests passed.`);
