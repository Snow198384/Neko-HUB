import type { IHidInspectorHook } from '../../shared/extensions';

/**
 * Per-device serial async queue with minimum inter-command gap to prevent
 * 2.4G wireless dongles from dropping overlapping HID packets.
 */
export class HidQueue {
  private tail: Promise<void> = Promise.resolve();
  private lastRunAt = 0;
  private hooks: IHidInspectorHook[] = [];

  constructor(private readonly deviceId: string, private readonly minGapMs = 15) {}

  addHook(hook: IHidInspectorHook): void {
    this.hooks.push(hook);
  }

  emitTx(channel: string, bytes: Uint8Array): void {
    for (const h of this.hooks) h.onTx(this.deviceId, channel, bytes);
  }

  emitRx(channel: string, bytes: Uint8Array): void {
    for (const h of this.hooks) h.onRx(this.deviceId, channel, bytes);
  }

  emitError(channel: string, err: Error): void {
    for (const h of this.hooks) h.onError(this.deviceId, channel, err);
  }

  enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.tail.then(async () => {
      const elapsed = Date.now() - this.lastRunAt;
      if (elapsed < this.minGapMs) {
        await new Promise((r) => setTimeout(r, this.minGapMs - elapsed));
      }
      try {
        return await task();
      } finally {
        this.lastRunAt = Date.now();
      }
    });
    this.tail = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }
}
