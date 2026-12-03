# Neko HUB 外设驱动协议技术文档

Neko HUB 通过模块化 `DeviceRegistry` + `IDeviceAdapter` 架构支持以下 5 大主流外设 HID 协议引擎。所有协议均基于官方 WebHID 驱动与成熟开源规范（OpenRazer / libratbag / QMK VIA / Octans）提取实现。

---

## 1. Compx 17B 无线鼠标协议 (`compx-17b`)

- **适用品牌**：DAREU 达尔优（A950 / Pro / Air）、ATK（F1 / X1 / A9 / U2 / MAD R）、VXE（蜻蜓 R1 / R1 SE+ / R1 Pro Max）、Scyrox（V6 / V8）、HECATE 漫步者（G3M / G4M / G5M）、Attack Shark / Darmoshark OEM。
- **匹配规则**：`VID ∈ {0x260D, 0x3554, 0x373B, 0x35BB}`，`UsagePage = 0xFF02, Usage = 0x0002`（Feature TX），`UsagePage = 0xFF01`（Input RX）。
- **报文格式（17 字节）**：
  - `byte[0]`：`0x08`（2.4G RX 可能为 `0x09`）
  - `byte[1]`：命令字（`0x03` 在线检测、`0x04` 电量、`0x07` 写 EEPROM、`0x08` 读 EEPROM、`0x0E` Profile、`0x12` 固件版本）
  - `byte[16]`：校验和 `(85 - sum(bytes[0..15])) & 0xFF`（全包 17 字节求和 mod 256 ≡ `0x55`）
- **关键参数**：
  - **电量**：`payload[5]` 为电量百分比（0–100），`payload[6] === 1` 为充电中，`payload[7..8]`（大端 u16）为电芯电压（mV）。
  - **PAW3395 / 3950 DPI 编码**：`step = round(dpi / 50) - 1`，`lo = step & 0xFF`, `hi = (step >> 8) & 0xFF`（支持 50–26000 DPI）。
  - **回报率代码**：`0x08=125Hz, 0x04=250Hz, 0x02=500Hz, 0x01=1000Hz, 0x10=2000Hz, 0x20=4000Hz, 0x40=8000Hz`。
- **参考来源**：`dr.dareu.com`、`hub.atk.pro`、`scyrox.net`

---

## 2. Logitech HID++ 2.0 协议 (`logitech-hidpp20`)

- **适用品牌**：Logitech 罗技 G / MX 系列（GPW / PRO X SUPERLIGHT 1/2/DEX、G502 X / Lightspeed、G304/305、G903、G703、MX Master 3S / Anywhere 3S）。
- **匹配规则**：`VID = 0x046D`，`UsagePage = 0xFF00`（支持有线直连 `devIdx=0xFF` 与 Lightspeed / Bolt / Unifying 接收器槽位 `0x01..0x06`）。
- **报文格式**：Short Report `0x10`（7B） / Long Report `0x11`（20B）：
  - `byte[0]`：ReportID（`0x10` / `0x11`）
  - `byte[1]`：Device Index（`0xFF` 或 `0x01..0x06`）
  - `byte[2]`：Feature Index（通过 `IRoot 0x0000` Func 0 动态解析）
  - `byte[3]`：`(FunctionID << 4) | SoftwareID (0x0B)`
- **已实现 Feature**：
  - `0x0003` (`FW Info`)、`0x0005` (`Device Name`)
  - `0x1004` (`UnifiedBattery`)：Func 1 返回 `[pct, levelBitmap, status]`；回退 `0x1000` (`BatteryStatus`) 并处理充电时 `pct===0 && status===3 -> 100%` 固件特性
  - `0x2201` (`AdjustableDPI`)：Func 2 读当前/默认 DPI（BE16），Func 3 写 `[sensorIdx, hi, lo]`
  - `0x8060` (`ReportRate`)：Func 0 读支持位图，Func 1/2 读写回报间隔（ms）
- **参考来源**：`libratbag/hidpp20`、`s0ng1v/Octans`、`openlogi`

---

## 3. Razer 90B Feature 协议 (`razer-90b`)

- **适用品牌**：Razer 雷蛇主流有线/无线鼠标及 HyperPolling 8K 接收器（Viper V4/V3/V2 Pro & Ultimate、DeathAdder V4/V3/V2 Pro & HyperSpeed、Basilisk V3 Pro / 35K、Cobra Pro、Naga V2 Pro、Orochi V2）。
- **匹配规则**：`VID = 0x1532` + OpenRazer PID 目录。
- **报文格式（90 字节 Feature Report，Windows `node-hid` 前置 `0x00` ReportID 为 91B）**：
  - `report90[0]`：Status（发 `0x00`，收 `0x02`=成功，`0x01`=Busy，`0x03`=失败）
  - `report90[1]`：Transaction ID（`0x1F` 或早期型号 `0x3F`）
  - `report90[5]`：Data Size，`report90[6]`：Command Class，`report90[7]`：Command ID
  - `report90[8..87]`：Arguments
  - `report90[88]`：XOR 校验和 `XOR(report90[2..87])`
- **已实现命令**：
  - `(0x00, 0x81, 0x02)`：固件版本
  - `(0x07, 0x80, 0x02)` & `(0x07, 0x84, 0x02)`：电量（`raw/255 * 100`）与充电状态
  - `(0x04, 0x85/0x05, 0x07)`：DPI XY 读写（BE16）
  - `(0x00, 0x85/0x05, 0x01)` & `(0x00, 0xC0/0x40, 0x02)`：1K 与 2代 8K 回报率读写
  - `(0x07, 0x83/0x03, 0x02)`：无线闲置休眠秒数（60–900s）
- **参考来源**：`openrazer/razermouse_driver` & `razerchromacommon.c`

---

## 4. QMK / VIA Raw HID 协议 (`qmk-via`)

- **适用品牌**：Keychron（Q/V/K Pro/Max）、WOBKEY（Rainy75）、NuPhy（Air/Halo/Gem QMK）、Akko / MonsGeek QMK、Meletrix / Zoom、Qwertykeys / QK / Neo、MelGeek 等所有 QMK/VIA 键盘。
- **匹配规则**：通用 `UsagePage = 0xFF60, Usage = 0x0061`（32 字节 Raw HID，Windows 写入前置 `0x00` 共 33B）。
- **已实现命令**（`quantum/via.h`）：
  - `0x01`：`id_get_protocol_version`
  - `0x11`：`id_dynamic_keymap_get_layer_count`
  - `0x04 / 0x05`：`id_dynamic_keymap_get_keycode` / `set_keycode`
  - `0x08 / 0x07 / 0x09`：`id_custom_get_value` / `set_value` / `save`（优先探测 Channel `0x03` RGB Matrix，回退 Channel `0x02` RGBLight，支持开关、灯效、亮度、速度、HSV 色彩并保存至 EEPROM）
- **参考来源**：`qmk/qmk_firmware quantum/via.h`

---

## 5. Weisheng / VGN 64B 键盘协议 (`weisheng-64b`)

- **适用品牌**：VXE V87、VGN V98Pro/V2、S99、S87、N75 Pro、VXE75 等。
- **匹配规则**：`VID = 0x320F`，`UsagePage = 0xFF1C, Usage = 0x0092`。
- **报文格式**：64 字节 HID Report（ReportID `0x04`），支持有线与 2.4G 通道智能合并、48 字节功能缓冲区（18 种灯效、亮度/速度/方向/幻彩/单色、Win/Mac、锁 Win、WASD 互换、6KRO/NKRO、低延迟扫描、休眠时间）与 384 字节默认层 / FN 层全键矩阵读写。
- **参考来源**：`drive.vgnlab.com.cn`

---

## 6. MCHOSE 迈从多协议套件 (`mchose-suite`)

- **适用型号**：A7 Pro / Ultra / V3、A5 V3、K5/K7 V2、R7 Ultra、M7 / L7 / A7 V2、G87 V2/V3、K87 V3、G98 V3、ACE60/68/75、JET75 磁轴键盘。
- **子协议**：
  1. **HID4D (`0x4D`, 64B)**：`flags=0x01`，CMD `0x0900`/`0x0904`，`byte[8] = XOR(bytes[2..7])`，按小端 VID 对齐读取 `[p+11]` 充电状态与 `[p+12]` 电量。
  2. **MC Feature (`0x11`, 21B)**：全帧按位取反（`^ 0xFF`），CMD `0x06`；解密后全零判定为休眠，否则读取 `dec[9]`/`dec[12]` 电量与 `dec[10]` 充电态。
  3. **QHW V3 (`0x4D`, 32B, `UP=0xFF80:0x0001`)**：`flags=0x03` + 递增 `seq` + `XOR` 校验，CMD `0x0904` 读取 `[7]` 充电状态与 `[8]` 电量。
  4. **Bytech 20B (`0x13 0x4A`)**：`byte[19] = sum(bytes[0..18]) & 0xFF`（`0x5E`），用于迈从 G87 V2 / 狼蛛 F99 / 凌豹 Hi75C / 珂芝 K75 V2 / VGN V98Pro V3。

---

## 7. AULA 狼蛛 & INCOTT 因科特套件 (`aula-suite`)

- **SC580 (`089D:062F` / `088D:062E`)**：33B Feature Report `0x0F`，`byte[2]=0x30`；`buf[3]=0x02` 为离线/休眠，`buf[14]` 为电量，`buf[15]` 为充电。
- **SC900 Pro 8K & INCOTT G23/G24 Pro (`093A:522C` / `622C`, `UP=0xFF05:0x0001`)**：33B Input Report `0x09` 被动监听，`byte[1]` 高位为充电标志、低 7 位为电量（0–100）。
- **AULA Hub `AA 10` (`0C45:FEFE` / `0C45:FEFC` / `38A6`)**：F87 Pro V2 / F75 键盘，发 `AA 10 18` 收 `55 10 ... p[17]` 电量与 `p[18]` 充电。

---

## 8. ATK nRF54L15 & MouseInfo 64B (`atk-64b`)

- **nRF54L15 (`UP=0xFF04/0xFF05`)**：发送 `08 7D 72 02 00 01 07 01 ...`，读取 `d[7]` 电量。
- **MouseInfo (`UP=0xFFA0/0xFF88`)**：发送 `[rid, 0x13, ...]`（依次探测 `rid=11/8/6`），读取 `r[17]` 电量、`r[16]` 充电、`r[18]` 满电。

---

## 9. Rapoo 雷柏 Gen-2 Report `0x07` (`rapoo-r7`)

- **适用型号**：VT9 Air / VT9 Pro 4K / VT7 MAX V2 / VT0 Air MAX / MT760 NL（`VID=0x24AE, UP=0xFF00:0x0002`）。
- **报文格式**：零写入被动监听 Report `0x07`（兼容网吧固件 `0xB0` 前缀），`d[6]` 状态（1=放电, 2=充电, 3=满电），`d[7]` 电量，`d[0]&0x0F === 2` 判定有线。

---

## 10. RongYuan `0xF7` (`rongyuan-f7`)

- **适用型号**：WOB Rainy S1 (`3151:5043`)、Akko / MonsGeek 2.4G 键盘（`3151` / `38EE`, `Usage=0x0002`）。
- **报文格式**：65B Feature `0x00 0xF7`，兼容老款（`d[4]==1 && d[6]==1`）与 V2（`d[5]==1 && d[6] in 1..3`）双解析。
