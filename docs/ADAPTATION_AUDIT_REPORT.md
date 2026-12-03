# Neko HUB 多品牌外设适配与技术审查报告

> 报告生成时间：2026-12-03  
> 适用版本：`Neko HUB` 多协议扩展版（10 套 HID 协议引擎 · 50+ 主流外设型号）

---

## 一、适配工作总览

本次扩展在保留 **达尔优 A950** 与 **VXE V87** 完整实机读写能力的基础上，面向国内及国际主流电竞外设生态新增 **5 套协议引擎**（累计 **10 套 HID 协议引擎**），重点覆盖 **迈从 MCHOSE、狼蛛 AULA、ATK / VXE / VGN、雷柏 Rapoo、因科特 INCOTT、凌豹 LEOBOG、珂芝 KZZI、Akko / MonsGeek、WOBKEY** 等品牌，共收录并完成协议路由/报文适配 **54 款具体型号条目**（覆盖鼠键两大品类，实际通过通配规则可识别同方案更多衍生款）。

### 能力分级原则
为保证硬件绝对安全与界面真实可用，所有已适配设备按协议开放程度划分为两级：
1. **完整读写 (`full-rw`)**：已掌握完整 EEPROM/Feature 读写规范的协议（Compx 17B、Weisheng 64B、Logitech HID++ 2.0、Razer 90B、QMK/VIA），支持 DPI/回报率/改键/RGB/休眠等双向配置。
2. **安全电量监控 (`telemetry-only`)**：针对厂商未公开全量配置寄存器的新款无线协议（MCHOSE HID4D/M7/QHW、AULA SC580/SC900/AA10、Bytech 20B、ATK 64B、Rapoo R7、RongYuan 0xF7），仅执行**只读电量/状态查询或零写入被动监听**，UI 自动切换至纯电量/状态面板，不展示无效写开关。

---

## 二、重点适配品牌与型号清单

| 品牌 | 覆盖型号（代表款） | 协议引擎 | 通信通道 / VID:PID | 能力等级 | 验证状态 |
|---|---|---|---|---|---|
| **迈从 MCHOSE** | A7 Pro/Ultra/V3、A5 V3、K5/K7 V2、R7 Ultra | `MCHOSE HID4D (0x4D)` | `3837/41E4:*` (`0xFF01`/`0xFF0B`) | 电量监控 | 协议单测通过 |
| **迈从 MCHOSE** | M7 / L7 / A7 V2 | `MCHOSE MC Feature (0x11)` | `5253/3837:*` (`0xFF01`) | 电量监控 | 协议单测通过 |
| **迈从 MCHOSE** | G87 V3 / K87 V3 / G98 V3 | `MCHOSE QHW V3 (0x4D)` | `3837:1015/2029/2023/2025` (`0xFF80`) | 电量监控 | 协议单测通过 |
| **迈从 MCHOSE** | G87 V2 / ACE60/68/75 / JET75 磁轴 | `Bytech 20B` / `HID4D CZ` | `3837:201B` / `3837:*` (`0xFF00`) | 电量监控 | 协议单测通过 |
| **狼蛛 AULA** | SC580 无线/有线鼠标 | `AULA SC580 (0x0F 0x30)` | `089D:062F` / `088D:062E` | 电量监控 | 协议单测通过 |
| **狼蛛 AULA** | SC900 Pro 8K 无线鼠标 | `PixArt 0x09 Passive Push` | `093A:522C` (`0xFF05:0x0001`) | 电量监控 | 协议单测通过 |
| **狼蛛 AULA** | F87 Pro V2 / F75 / F87 Pro V2C | `AULA Hub AA 10` | `0C45:FEFE/FEFC` / `38A6:*` | 电量监控 | 协议单测通过 |
| **狼蛛 AULA** | F99 / F99 Pro / HERO Air 8K | `Bytech 20B (13 4A)` / `QMK VIA` | `3554:FA09` / `372E:106C` | 监控 / 完整 | 协议单测通过 |
| **ATK / VXE / VGN** | **VXE V87 三模键盘**（及 S99/V98Pro/N75 Pro） | `Weisheng 64B` | `320F:5055 / 5088` (`0xFF1C`) | **完整读写** | **实机已测通** |
| **ATK / VXE / VGN** | ATK F1 / X1 (17B)、VXE 蜻蜓 R1 / Pro Max | `Compx 17B` | `373B:1011..1016` / `3554:F58E` / `3537:2106` | **完整读写** | 协议单测通过 |
| **ATK / VXE / VGN** | ATK A9 / U2 / Z1、VXE MAD R 8K | `ATK nRF54L15 / MouseInfo 64B` | `373B/3554` (`0xFF04/05/A0/88`) | 电量监控 | 协议单测通过 |
| **ATK / VXE / VGN** | VGN V98Pro V3 / V87 V2 / N75 V2 / V108 | `Bytech 20B (13 4A)` | `258A:024F/027F/027B` / `391D:2A01/02` | 电量监控 | 协议单测通过 |
| **达尔优 DAREU** | **A950** / A950 Pro / Air | `Compx 17B` | `260D:1074 / 1084` (`0xFF02`) | **完整读写** | **实机已测通** |
| **Scyrox / HECATE** | Scyrox V6 / V8、HECATE G3M / G5M PRO | `Compx 17B` | `3554:F5F4..F515` / `35BB:D3FB..D013` | **完整读写** | 协议单测通过 |
| **雷柏 Rapoo** | VT9 Air / VT9 Pro / VT7 MAX V2 / VT0 / MT760 NL | `Rapoo Report 0x07` | `24AE:*` (`0xFF00:0x0002`) | 电量监控 | 协议单测通过 |
| **因科特 / 凌豹 / 珂芝** | INCOTT G23/G24 Pro、LEOBOG Hi75C、KZZI K75 V2 | `PixArt 0x09` / `Bytech 20B` | `093A:522C/622C` / `3554:FA09` | 电量监控 | 协议单测通过 |
| **罗技 Logitech** | GPW / Superlight 1/2/DEX、G502 X、G304、MX Master 3S | `HID++ 2.0` | `046D:*` (`0xFF00`) | **完整读写** | 协议单测通过 |
| **雷蛇 Razer** | Viper V2/V3/V4 Pro、DeathAdder V3/V4 Pro、Basilisk V3 Pro | `Razer 90B Feature` | `1532:*` | **完整读写** | 协议单测通过 |
| **客制化 / Akko / WOB** | Keychron、Rainy75/S1、NuPhy、Akko/MonsGeek、Zoom/QK | `QMK / VIA` / `RongYuan 0xF7` | `0xFF60:0x0061` / `3151/38EE:*` | 完整 / 监控 | 协议单测通过 |

---

## 三、架构与协议审查结论

### 1. 路由冲突与防误认审查（通过）
在 [DeviceRegistry.ts](file:///d:/驱动/src/main/devices/DeviceRegistry.ts) 中抽离了纯函数 `classifyHidEndpoint()` 统一服务于设备接入路由与 HID 接口探测器，重点消除了 4 处跨品牌共用芯片/VID 的碰撞隐患：
- **Bytech 键盘 vs Compx 鼠标 (`0x3554:0xFA09`)**：狼蛛 F99 / 凌豹 Hi75C / 珂芝 K75 V2 使用与 VXE/Scyrox 同系的 `VID=0x3554` + `UP=0xFF02:0x0002`。分类器第 4 优先级先拦截 `3554:FA09`、`3837:201B`、`258A:024F/027F/027B`、`391D:2A01/2A02`，**彻底避免把 2.4G 键盘误认成 Compx 鼠标而误发鼠标 EEPROM 读指令**。
- **实机优先级锁定**：`260D:1074/1084`（达尔优 A950）与 `320F:5055/5088`（VXE V87）分别在第 1、2 优先级锁定至内置完整驱动适配器，不被通用 Compx/Weisheng 通配抢占。
- **迈从 `0x3837` 多协议分流**：按 `UsagePage` 严格隔离——`0xFF80:0x0001` 归属 QHW V3 键盘，`0xFF01`/`0xFF0B`/`0xFF00` 归属 HID4D（并依据产品名区分 CZ 磁轴键盘与鼠标），`0xFF02` 归属 Bytech 键盘。
- **共用 PixArt `093A:522C/622C` 区分**：结合 `product` 名称自动识别为 **狼蛛 SC900 Pro 8K** 或 **因科特 G23/G24 Pro**，共享只读 `0x09` 被动监听通道。

### 2. 硬件安全性与性能审查（通过）
- **零风险写入保障**：所有新协议均未包含 DFU/OTA 刷机、恢复出厂或未经实机验证的 Flash 写操作；其中 `Rapoo R7` 与 `PixArt 0x09` 采用完全零写入的 Input Report 被动监听。
- **线程与内存效率**：全部枚举延续 `HID.devicesAsync()`（主线程 0ms 阻塞）+ Win32 `WM_DEVICECHANGE` 热插拔事件，所有 HID 收发均经由独立 `HidQueue` 串行互斥与最小间隔限流，防止多协议并发抢占端点。

### 3. 编译、单测与实机回归结果（全部通过）
- **TypeScript 严格检查**：`pnpm.cmd run typecheck`（`tsc --noEmit`）退出码 `0`，零错误。
- **全量构建**：`pnpm.cmd run build`（`electron-vite build`）退出码 `0`，主进程 (`240.38 kB`)、预加载 (`3.86 kB`)、渲染进程 (`808.96 kB`) 均正常产出。
- **协议与路由审计单元测试**（[test-protocols.ts](file:///d:/驱动/scripts/test-protocols.ts)）：**22 / 22 项全部通过**（覆盖 10 套协议的组包/校验/电量/DPI/回报率解析，以及 3 组高风险路由防冲突断言）。
- **本机实机硬件回归**：通过 `DeviceRegistry` 对当前接入电脑的真实设备扫描：
  - **达尔优 A950**（`compx-17b`, `260D:1074`, `dongle24g`）：正常识别为 `sleeping`，正确读取缓存电量 `85%`。
  - **VXE V87**（`weisheng-64b`, `320F:5055` + `320F:5088`）：正常双模合并为单设备，状态 `online`，电量 `100%`（未充电）。
- **Electron 启动冒烟测试**：运行 `electron.exe .` 持续 4 秒存活正常（`PID=24852`，零异常退出）。

---

## 四、已知局限与后续路线图

1. **实机覆盖边界**：本机仅连接了达尔优 A950 与 VXE V87，其余品牌（迈从、狼蛛、ATK 64B、雷柏、罗技、雷蛇、VIA 等）已完成协议报文单测与路由防冲突验证，待对应真机接入后可直接在「协议与支持库 → 本机 HID 接口探测」中核对 `VID:PID` 并实机验证。
2. **只读品牌扩展为完整读写**：后续若需为迈从（A7/G87 V3）、狼蛛（F87 Pro V2/F99）或雷柏（VT7/VT9）开放 DPI/RGB/改键写入，可利用已预留的 `IHidInspectorHook` 抓包接口配合官方 WebHID/桌面驱动补充写入帧。
3. **蓝牙 GATT 外设**：当前架构聚焦 USB 有线与 2.4G 无线 HID 通道，纯蓝牙 BLE 外设（Battery Service `0x180F`）尚未接入。
