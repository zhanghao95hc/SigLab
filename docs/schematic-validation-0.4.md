# 0.4 电路工作台验收记录

日期：2026-11-04。环境：本机 Windows、Node.js 24.16.0、ngspice 47、Microsoft Edge。Browser 插件不可用，使用已有 Playwright CLI 验证实际浏览器。未新增依赖。

## 交付

- 页面：`http://127.0.0.1:5173/#workbench`，课程导航底部“电路工作台”。
- `release/SignalLab.exe` 与 `release/SignalLab-0.4.exe` 为相同二进制，48,881,664 字节（46.62 MiB）。
- 版本 `0.4.0`，buildId `6148957583a9508a3fc4f0bd`。
- SHA256：`788070738ADB9278A7247CF8F7850D5EB1B8C19EC5C83E589AB6DAB0C5318527`。
- 旧主 EXE 备份在 `.runtime/SignalLab-before-0.4.exe`。正式 5173 服务由新版 EXE 启动，health 返回本构建并确认 ngspice 可用。

## 已执行验证

| 检查 | 结果与证据 |
|---|---|
| TypeScript / Vite / Windows 打包 | 通过；`.runtime/schematic-package-results.txt` |
| 全部单元/状态测试 | 161/161；`.runtime/schematic-unit-results.txt` |
| 全部真实 SPICE 集成测试 | 33/33；`.runtime/schematic-all-spice-results.txt` |
| 工作台 API，源码服务 | 9/9；`.runtime/schematic-api-results.json` |
| 工作台 API，正式 EXE | 9/9；`.runtime/schematic-packaged-api-results.json` |
| 浏览器工作台流程，源码服务 | 6/6；`schematic-ui/ui-results.json` |
| 浏览器工作台流程，正式 EXE | 6/6；`schematic-packaged-ui/ui-results.json` |
| 正式页面标识、非空、无框架错误浮层 | 通过；实际地址与课程 title 匹配 |
| 正式页面 console | 0 errors、0 warnings；`schematic-packaged-ui/browser-console.txt` |
| 窄屏 | 390×844 无页面横向溢出；桌面为 1600×1050 |

截图和 UI JSON 保存在本地验证目录。正式版截图包含 `rc-desktop.png`、`drawn-divider.png`、`mos-ac-desktop.png`、`workbench-mobile.png`。

## 数值及交互依据

新集成测试将 RC 阶跃在约一个时间常数处与 `1-exp(-1)` 比较，并将 AC 拐点与约 -3.01 dB / -45° 比较。反相器 DC 扫描从高输出转至低输出，共源电路验证实际偏置和负增益。另有 OP、非整十倍频终点、负向 DC 扫描用例。

浏览器通过真实点击完成：载入 RC 并运行 TRAN；拖动且连接不丢失、旋转与撤销、放置与删除；新建空白画布放置两个电阻、VDC 和 GND，逐引脚连线，OP 求得 0.50000 V；运行反相器 DC 和 MOS AC；无 AC 激励时阻止运行；检查旧结果提示、导出/导入、无效文件不覆盖、刷新恢复以及课程往返导航。

API 额外验证：未接引脚、数值中的网表注入、外站 Origin、超大请求均被拒绝；冲突理想电压源在真实引擎中失败，HTTP 响应保留 stdout/stderr 诊断。

## 验证边界

本次重点回归新工作台及其与课程/备份的接入，未重跑 0.3 的全部 15 章浏览器深度流程、旧版完整桌面启动矩阵或另一台全新 Windows 的安装验收。完整课程原有数值与 SPICE 集成测试已重跑通过。手机只验证排版，无实体触摸屏长时间编辑测试。没有将通过这些检查解释为完整 Virtuoso、工艺 PDK 精度或任意电路收敛保证。

具体能力、连线规则与首版限制见 [工作台设计和操作说明](schematic-workbench.md)。
