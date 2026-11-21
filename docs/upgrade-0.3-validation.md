# Signal Lab 0.3.0 优化与验收

日期：2026-11-04。继续采用浏览器、采集/SAR 主线、行为系统与关键模块 SPICE。

## 交付

- `release/SignalLab.exe`，48,844,288 bytes，约 46.58 MiB。
- SHA256：`368B58CA91EA772C678A8E89F1B1CE89FC131F4AF474BA11FD1DA6BE23A9BFCC`。
- 构建标识：`11bfd1c64ca359e0cb39402d`。
- 正式服务 `http://127.0.0.1:5173` 返回 0.3.0、相同构建标识、ngspice 可用及 HTTP 200。
- 原始 EXE 和源码检查点：`.runtime/SignalLab-before-0.3.exe`、`.runtime/optimization-before-20261104.zip`。

## 已实施

1. 按章节保留参数、视图、MOS 草稿、探索说明和异步 SPICE 结果；离开页签的请求完成后仍写回对应章节。
2. 原理页增加目录、紧凑电路/波形对照、手机切换、放大与共享游标；恢复主题、步骤、展开状态和滚动位置。保留原有 25 组图解、125 步及 55 个唯一曲线示例。
3. 版本化整个学习项目备份；IndexedDB 保存最近 20 次仿真，可选附带原始数据与日志。导入校验、预览，写入失败尝试回滚；旧记录格式继续兼容。
4. 独立 β 倍增自偏置、三 MOS 启动和三路偏压产生实验，支持禁用启动、温度及供电爬升对比。
5. 折叠 OTA 可选五管 MOS 共模误差级＋R/C 负载；分别测共模和差模单位反馈测试回路，保留行为 EA 对照。
6. Miller/Ahuja 同总功耗对比以实际 VDD·IDD 为准，缩放全部 W 并复测，核对工作区、PM、极点和建立精度；保存两套尺寸、输入和 ADC 条件。
7. SRAM 增加浏览器 DC SNM 正方形提取和 26 MOS 完整列；6T、预充、三态写驱动、感测器共享 BL/BLB。
8. 十五章共用联合采集配置：抗混叠 RC、抖动、有限采集与热噪声、DAC/参考恢复、未决、控制器忙和有限队列；缺样或退化基波不报告伪造 SNDR。
9. EXE 识别明确构建身份，同构建复用；旧构建/无标识返回退出码 2，提示退出旧版，不结束其他服务。

## 验证

| 检查 | 结果 | 记录 |
| --- | --- | --- |
| 数值/状态 | 153/153 通过 | `.runtime/upgrade-unit-results.txt` |
| 真实 ngspice 集成 | 28/28 通过 | `.runtime/upgrade-spice-results.txt` |
| 最终 EXE API | 28/28 通过、构建身份一致 | `.runtime/upgrade-package-validation.json` |
| 启动器 | 同构建退出 0，旧版/无标识退出 2，3/3 通过 | `.runtime/upgrade-launcher-results.json` |
| 中文路径/环境隔离 | 精简 PATH、无效 NODE_OPTIONS/NODE_PATH 下运行内置 RC；退出码 0、Node 子进程清理 | `.runtime/upgrade-isolated-launch.json` |
| 正式部署 | 5173 返回正确构建及 HTTP 200 | `.runtime/upgrade-release-validation.json` |
| 浏览器 | 1440×1000、390×844；15 章 60 页签、25 主题 125 步、45 探索通过 | 外部证据目录 |

本地浏览器验证的输出目录名为 `upgrade-ui-final/`。

八组用户流程还验证了 VBP/受控漏压/k=0.75 往返与刷新保留，第 3 步、展开公式和滚动位置恢复，MOS 草稿保留，两种 MOS 仿真离开页签后完成，受控 HTTP 400 保留成功结果与失败日志并可重试，SRAM 参数与游标同步、跨章配置、非法导入保护和完整备份恢复。备份包含 53 项设置、10 次真实运行。首次全课程遍历 pageerror 为空，末页控制台零错误/零警告；受控故障是测试夹具。

## 代表性电路结果与范围

- 默认自偏置：禁用启动近零电流；启用后 Iref≈11.63 μA，MSU 关断至 pA 级。λ、温度和负载使结果偏离理想平方律 10 μA 估算；弱上拉仍耗电。
- 默认折叠 MOS EA：共模 PM≈67.83°、交越≈1.532 MHz；差模单位反馈测试 PM≈90.11°、交越≈16.248 MHz。主 OTA＋EA 的 16 MOS 饱和余量均为正。VBT、VBN0、VCMref 和注入夹具仍理想，未加完整寄生。
- 浏览器 DC SRAM：保持 SNM≈619.36 mV，读 SNM≈287.86 mV，网格约 1.5 mV；它不替代动态读扰动或实际 SPICE 测量。
- 联合 SRAM 列：两种极性读出和反向写后读通过，默认粗细步长节点差约 0.24 mV；大位线负载＋早 SAE＋阈值偏差可读错而单元仍保持原值。
- 同功耗示例均匹配 0.5 mW，但 PM 仍可能低于 45°；页面提示继续设计，功耗匹配不等于稳定性达标。
- 联合采集热噪声注入方差 `(kT/C)·(1−alpha²)`，保留上一拍记忆并从平衡分布初始化；另有输入噪声和采样时刻抖动。没有把一次 MOS 小阶跃当作全幅系统频谱验证。

未覆盖另一台全新 Windows 人工验收、真实初学者试学、真实 PDK/PVT/统计良率和版图签核。

## 重复执行

```powershell
npm.cmd test
npm.cmd run test:spice
npm.cmd run build
npm.cmd run test:ui -- http://127.0.0.1:5173
npm.cmd run test:launcher -- release/SignalLab.exe
node scripts/test-package.mjs http://127.0.0.1:5173
```

浏览器脚本使用已有 Playwright CLI，不自动安装依赖，可设置 PLAYWRIGHT_CLI 和 ARTIFACT_DIR。

原理参考：[COCOA 偏置章](https://bmurmann.github.io/COCOA/contents/partI/partI.5.html)、[ADI MT-007](https://www.analog.com/media/en/training-seminars/tutorials/MT-007.pdf)、[Harris SRAM](https://pages.hmc.edu/harris/class/e158/lect15-sram.pdf)。
