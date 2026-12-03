# Neko HUB

一款面向 Windows 11 的轻量级多品牌无线键鼠统一驱动程序，融合 Windows 11 原生 Mica/Acrylic 磨砂质感、双模合并与低占用后台驻留监控。

## 核心特性

- **10 大 HID 协议引擎 · 50+ 型号适配**：覆盖达尔优 A950、VXE V87 / R1 / MAD R、ATK F1 / X1 / A9 / U2 / Z1、迈从 MCHOSE（G3 / A5 / A7 / L7 / K7 / M7）、狼蛛 AULA（SC580 / SC900 Pro / F87 Pro V2 / F75 / F99）、罗技 HID++ 2.0、雷蛇 Razer 90B、QMK / VIA 通用键盘、雷柏 Gen-2、以及 WOB Rainy S1 / Akko / MonsGeek 等。
- **Windows 11 原生磨砂材质**：支持 `Mica`、`Mica Alt`、`Acrylic`、`纯色` 与浅色/深色/跟随系统切换。
- **双模智能合并**：有线与 2.4G 接收器同时在线时合并展示为同一设备，优先走有线通道，拔线自动回落 2.4G。
- **协议库与原始 HID 诊断**：内置可搜索的「协议与支持库」页面与实时 HID 枚举扫描器。
- **低占用托盘后台驻留**：关闭主窗口可释放渲染进程内存，后台低频轮询实时维护设备与托盘电量（任务栏悬浮电量条当前标记为「开发中...」，正在重构中）。

## 快速启动

双击根目录 [start.bat](start.bat) 即可一键构建并启动；或在发布页下载 `NekoHUB-1.1.0-Portable.exe`（便携版） / `NekoHUB-1.1.0-Setup.exe`（安装版）。

## 开发与打包

```bash
# 安装依赖
pnpm install

# 开发启动
pnpm dev

# 类型检查与单元测试
pnpm typecheck
npx tsx scripts/test-protocols.ts
npx tsx scripts/test-taskbar-strip.ts

# 打包生产包
pnpm build

# 打包 Windows .exe（便携版 + 安装版，输出到 release/）
pnpm build:exe
```
