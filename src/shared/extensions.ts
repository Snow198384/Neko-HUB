import type { ConnectionMode, DeviceOnlineState, LogicalDeviceSummary } from './types';

/**
 * 4 个预留拓展接口契约：
 * 首期仅在主进程注册占位描述符与钩子点，后续可直接挂接实现而无需改动核心框架。
 */

export type ExtensionStatus = 'reserved' | 'active';

export interface ExtensionDescriptor {
  id: string;
  name: string;
  description: string;
  status: ExtensionStatus;
  contractName: string;
}

/** 1. 外设协议插件契约（支持后续新增任意品牌鼠标/键盘） */
export interface IDeviceAdapter<TConfig = unknown, TPatch = unknown> {
  readonly id: string;
  readonly mergeKey: string; // 用于合并同设备的有线与 2.4G 通道
  matchDevice(vid: number, pid: number, usagePage?: number, usage?: number): ConnectionMode | null;
  getSummary(): Promise<LogicalDeviceSummary>;
  readFullConfig(): Promise<TConfig>;
  applyPatch(patch: TPatch): Promise<TConfig>;
  refreshBattery(): Promise<void>;
  getState(): DeviceOnlineState;
  dispose(): void;
}

/** 2. 系统托盘与低电提醒拓展契约 */
export interface ITrayExtension {
  readonly id: string;
  onDeviceUpdated(summary: LogicalDeviceSummary): void;
  onLowBattery(device: LogicalDeviceSummary, thresholdPct: number): void;
}

/** 3. 多场景 Profile & 通用宏引擎契约 */
export interface DeviceProfileRecord {
  id: string;
  name: string;
  deviceId: string;
  updatedAt: number;
  payload: unknown;
}

export interface IProfileStore {
  listProfiles(deviceId: string): Promise<DeviceProfileRecord[]>;
  saveProfile(profile: DeviceProfileRecord): Promise<void>;
  deleteProfile(id: string): Promise<void>;
}

export interface MacroEventItem {
  kind: 'key' | 'mouse';
  code: number;
  action: 'down' | 'up';
  delayMs: number;
}

export interface IMacroService {
  listMacros(): Promise<{ id: string; name: string; events: MacroEventItem[] }[]>;
  saveMacro(macro: { id: string; name: string; events: MacroEventItem[] }): Promise<void>;
}

/** 4. 底层 HID 协议调试观察者钩子 */
export interface IHidInspectorHook {
  onTx(deviceId: string, channel: string, bytes: Uint8Array): void;
  onRx(deviceId: string, channel: string, bytes: Uint8Array): void;
  onError(deviceId: string, channel: string, error: Error): void;
}
