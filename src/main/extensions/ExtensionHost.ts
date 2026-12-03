import type {
  ExtensionDescriptor,
  IHidInspectorHook,
  IMacroService,
  IProfileStore,
  ITrayExtension,
} from '../../shared/extensions';
import type { LogicalDeviceSummary } from '../../shared/types';

/**
 * 拓展宿主：管理 4 个预留拓展槽的生命周期与状态查询。
 */
export class ExtensionHost {
  private trayExtensions: ITrayExtension[] = [];
  private inspectorHooks: IHidInspectorHook[] = [];
  private profileStore: IProfileStore | null = null;
  private macroService: IMacroService | null = null;

  registerTrayExtension(ext: ITrayExtension): void {
    this.trayExtensions.push(ext);
  }

  registerInspectorHook(hook: IHidInspectorHook): void {
    this.inspectorHooks.push(hook);
  }

  getInspectorHooks(): IHidInspectorHook[] {
    return this.inspectorHooks;
  }

  setProfileStore(store: IProfileStore): void {
    this.profileStore = store;
  }

  setMacroService(service: IMacroService): void {
    this.macroService = service;
  }

  notifyDevicesUpdated(devices: LogicalDeviceSummary[]): void {
    for (const ext of this.trayExtensions) {
      const syncable = ext as ITrayExtension & { syncDevices?: (list: LogicalDeviceSummary[]) => void };
      if (typeof syncable.syncDevices === 'function') {
        syncable.syncDevices(devices);
      } else {
        for (const dev of devices) {
          ext.onDeviceUpdated(dev);
          if (dev.battery && dev.battery.level <= 15 && !dev.battery.charging) {
            ext.onLowBattery(dev, 15);
          }
        }
      }
    }
  }

  listDescriptors(): ExtensionDescriptor[] {
    return [
      {
        id: 'tray-battery-monitor',
        name: '系统托盘与低电量提醒',
        description: '常驻任务栏托盘显示鼠键实时电量，并在低电时发送 Windows 通知。',
        status: this.trayExtensions.length > 0 ? 'active' : 'reserved',
        contractName: 'ITrayExtension',
      },
      {
        id: 'multi-profile-store',
        name: '多场景 Profile 配置文件',
        description: '保存多套办公/电竞预设并支持按应用或快捷键一键切换同步至板载。',
        status: this.profileStore ? 'active' : 'reserved',
        contractName: 'IProfileStore',
      },
      {
        id: 'universal-macro-engine',
        name: '通用宏录制与时间轴编辑',
        description: '鼠键共用的按键/延迟宏录制库，支持绑定至 A950 与 VXE V87。',
        status: this.macroService ? 'active' : 'reserved',
        contractName: 'IMacroService',
      },
      {
        id: 'hid-protocol-inspector',
        name: 'HID 协议抓包调试台',
        description: '实时拦截主进程与外设之间的 Raw HID 报文，方便扩展新外设协议。',
        status: this.inspectorHooks.length > 0 ? 'active' : 'reserved',
        contractName: 'IHidInspectorHook',
      },
    ];
  }
}
