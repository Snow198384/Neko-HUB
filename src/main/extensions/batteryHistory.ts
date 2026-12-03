import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import type { BatteryHistoryPoint, DeviceBatteryTelemetry } from '../../shared/types';

const TWELVE_HOURS_MS = 12 * 60 * 60 * 1000;
const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;
const MIN_SAMPLE_INTERVAL_MS = 10 * 60 * 1000;
const MAX_POINTS_PER_DEVICE = 200;

export class BatteryHistoryStore {
  private history = new Map<string, BatteryHistoryPoint[]>();
  private saveTimer: NodeJS.Timeout | null = null;

  constructor(private readonly filePath: string | null = null) {
    if (this.filePath) {
      this.load();
    }
  }

  private load(): void {
    if (!this.filePath || !existsSync(this.filePath)) return;
    try {
      const raw = JSON.parse(readFileSync(this.filePath, 'utf8')) as Record<string, BatteryHistoryPoint[]>;
      const cutoff = Date.now() - TWENTY_FOUR_HOURS_MS;
      for (const [id, pts] of Object.entries(raw)) {
        if (!Array.isArray(pts)) continue;
        const valid = pts
          .filter((p) => typeof p?.ts === 'number' && typeof p?.level === 'number' && p.ts >= cutoff)
          .slice(-MAX_POINTS_PER_DEVICE);
        if (valid.length > 0) this.history.set(id, valid);
      }
    } catch {
      /* ignore corrupt history */
    }
  }

  private scheduleSave(): void {
    if (!this.filePath) return;
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      this.flush();
    }, 3000);
  }

  flush(): void {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    if (!this.filePath) return;
    try {
      const obj: Record<string, BatteryHistoryPoint[]> = {};
      for (const [id, pts] of this.history) {
        obj[id] = pts;
      }
      writeFileSync(this.filePath, JSON.stringify(obj), 'utf8');
    } catch {
      /* ignore disk write failure */
    }
  }

  record(deviceId: string, level: number, charging: boolean, now = Date.now()): void {
    const pct = Math.max(0, Math.min(100, Math.round(level)));
    const list = this.history.get(deviceId) ?? [];
    const last = list[list.length - 1];

    const changed = !last || last.level !== pct || last.charging !== charging;
    const elapsed = last ? now - last.ts >= MIN_SAMPLE_INTERVAL_MS : true;

    if (!changed && !elapsed) return;

    list.push({ ts: now, level: pct, charging });
    const cutoff = now - TWENTY_FOUR_HOURS_MS;
    const pruned = list.filter((p) => p.ts >= cutoff).slice(-MAX_POINTS_PER_DEVICE);
    this.history.set(deviceId, pruned);
    this.scheduleSave();
  }

  estimateRemainingHours(deviceId: string, now = Date.now()): number | null {
    const list = this.history.get(deviceId);
    if (!list || list.length < 2) return null;

    const latest = list[list.length - 1];
    if (latest.charging) return null;

    const cutoff = now - TWELVE_HOURS_MS;
    // Walk backwards through contiguous discharging points within 12h
    const seg: BatteryHistoryPoint[] = [];
    for (let i = list.length - 1; i >= 0; i--) {
      const p = list[i];
      if (p.ts < cutoff || p.charging) break;
      seg.unshift(p);
    }

    if (seg.length < 2) return null;
    const first = seg[0];
    const last = seg[seg.length - 1];
    const hours = (last.ts - first.ts) / (60 * 60 * 1000);
    const drop = first.level - last.level;

    if (hours < 0.25 || drop <= 0) return null;
    const ratePerHour = drop / hours;
    if (ratePerHour <= 0) return null;

    const est = last.level / ratePerHour;
    return Math.max(0.1, Math.min(999, Number(est.toFixed(1))));
  }

  getTelemetry(deviceId: string, now = Date.now()): DeviceBatteryTelemetry {
    const list = this.history.get(deviceId) ?? [];
    const cutoff = now - TWELVE_HOURS_MS;
    return {
      deviceId,
      points: list.filter((p) => p.ts >= cutoff),
      estimatedHoursLeft: this.estimateRemainingHours(deviceId, now),
    };
  }
}
