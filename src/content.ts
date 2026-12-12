import { opampLesson } from './opampContent.ts';
import { extraLessons } from './extraContent.ts';
import { lessonIds } from './courseSchema.ts';
import { sramLesson } from './sramContent.ts';
import { digitalLesson } from './digitalContent.ts';
import type { LessonId } from './models';
export type LessonContent = { title: string; subtitle: string; group: string; number: string; model: string; goal: string; prediction: string; answers: string[]; correct: number; explanation: string; tasks: string[]; theory: { title: string; text: string; formula?: string }[]; assumptions: string; challenge: string; hint: string; references: { title: string; author: string; chapter: string; url: string }[] };
export const lessons: Record<LessonId, LessonContent> = {
  ...extraLessons,
  sram: sramLesson,
  digital: digitalLesson,
  mos: {
    title: '共源放大器', subtitle: '从工作点出发，理解增益与摆幅的取舍。', group: '模拟基础', number: '03', model: '长沟道 MOS · 1.8 V',
    goal: '读懂工作点，预测增益，再用真实 SPICE 交叉验证。',
    prediction: '保持 VGS、W 与 CL 不变，适度增大 RD，电路仍在饱和区时，增益绝对值与输出静态电压怎样变化？',
    answers: ['增益增大，输出电压降低', '增益减小，输出电压升高', '两者都不变'], correct: 0,
    explanation: 'RD 增大使电阻上的直流压降增加，VD 下降；输出等效电阻通常增加，|Av| 增大。但继续增大 RD 可能让 M1 进入三极管区，原来的饱和区近似失效。',
    tasks: ['在“共源级的增益与摆幅”中保持 VGS = 0.65 V、W = 20 μm、CL = 1 pF。把 RD 从 10 kΩ 调到 14 kΩ，对照 VD 与增益绝对值。', '保存一组对照。保持 RD = 14 kΩ，逐步提高 VGS，找到 VD 低于 VOV 的位置，观察增益如何变化。', '恢复默认偏置。把输入幅度从 10 mV 调到 100 mV，比较瞬态正负半周。进入“SPICE 验证”，对照工作点与 AC 小信号增益。'],
    theory: [
      { title: '先求工作点', text: '源极接地，因此 VDS = VD。先联立负载线与 MOS 电流方程，再检查工作区。默认 VGS = 0.65 V、W/L = 20、RD = 10 kΩ，解得 ID ≈ 83.10 μA、VD ≈ 0.969 V。', formula: 'V_D=V_{DD}-I_D R_D,\\qquad V_{OV}=V_{GS}-V_{TH}' },
      { title: '检查器件工作区', text: '先看是否导通，再用 VD 与 VOV 判断工作区。默认 VOV = 0.20 V，VD 高于它，M1 处于饱和区。记 β = KP·W/L，下式适用于源极接地、VD ≥ 0 的教学模型。', formula: String.raw`u=V_{OV},\quad v=V_D,\quad K=\beta(1+\lambda v),\qquad I_D=K\begin{cases}0,&u\le 0\\v(u-v/2),&0\le v<u\\u^2/2,&v\ge u>0\end{cases}` },
      { title: '在工作点附近线性化', text: 'gm 和 gds 是电流对栅压与漏压的局部导数。负号表示反相。这个增益描述微小扰动，大信号摆幅不能直接由它推断。', formula: 'A_v=-g_m(R_D\\parallel r_o),\\quad g_m=\\frac{\\partial I_D}{\\partial V_{GS}},\\quad r_o=\\left(\\frac{\\partial I_D}{\\partial V_D}\\right)^{-1}' },
      { title: '输出极点与带宽', text: '本实验只保留外接 CL，忽略器件寄生电容，因此带宽是一个输出单极点估计。提高 W 会同时改变电流和工作点；真实器件还会增加寄生电容。', formula: 'f_{-3\\mathrm{dB}}\\approx\\frac{1}{2\\pi(R_D\\parallel r_o)C_L}' },
      { title: '把近似带到 SPICE 中检查', text: 'SPICE 使用相同 LEVEL 1 参数，以便检查方程实现和工作区变化。瞬态解析曲线为非线性静态传输叠加工作点 RC 近似，大信号时与完整数值积分存在差异。二者接近不代表工艺精度。' },
    ],
    assumptions: 'VDD = 1.8 V；VTH = 0.45 V；KP = 200 μA/V²；λ = 0.04 V⁻¹；L = 1 μm。长沟道 LEVEL 1 教学模型，无体效应、亚阈值和器件寄生。瞬态输入为 100 kHz 正弦；图中减去各自直流工作点。',
    challenge: '为 ADC 前端设计一个共源级。要求 M1 保持饱和，|Av| ≥ 10 V/V、VD ≥ 0.6 V、静态功耗 ≤ 200 μW。说明提高增益时牺牲了多少输出余量。',
    hint: '从 RD 入手，每次只改变一个参数。增大 VGS 会提高 gm，也会增大电流并压低输出电压。注意饱和条件。',
    references: [
      { title: 'Design of Analog CMOS Integrated Circuits · 2nd', author: 'Behzad Razavi', chapter: '第 2、3、6 章：MOS、单级放大器、频率响应', url: 'https://www.mheducation.ca/product/design-of-analog-cmos-integrated-circuits-9780072524932-can' },
      { title: 'Analysis and Design of Analog Integrated Circuits · 5th', author: 'Gray / Hurst / Lewis / Meyer', chapter: '第 1、3、7 章：器件模型、放大器、频率响应', url: 'https://bcs.wiley.com/he-bcs/Books?action=contents&bcsId=4691&itemId=0470245999' },
    ],
  },
  opamp: opampLesson,
  sar: {
    title: 'SAR ADC', subtitle: '逐位观察一次转换，追踪模拟误差如何进入数字结果。', group: '混合信号', number: '10', model: '8 位行为级 · 100 kS/s · 1 V 满量程',
    goal: '从一次逐次逼近，走向完整数据采集链的误差分析。',
    prediction: '8 位、1 V 满量程 SAR 的第一次试探码是 10000000。对应的理想 DAC 电压是多少？',
    answers: ['0.5 V', '1 V', '1 / 256 V'], correct: 0,
    explanation: '最高位权重为 128/256。当采样电压达到或超过 0.5 V，保留该位，再试探下一位。每次比较把剩余搜索区间缩小一半。1/256 V 是一个 LSB。',
    tasks: ['输入 0.63 V，点击“下一位”，先预测每一步是否保留试探位，再看寄存器。', '加入 +5 mV 比较器失调，比较最终码。正失调按 Vin + Vos ≥ VDAC 定义。', '切到频谱，先只增加噪声，再只增加失配。保存对照，比较噪底、杂散与 SNDR。'],
    theory: [
      { title: '先采样，再进行 8 次比较', text: '本单元假定采样保持理想，8 次比较期间输入不变。逐位动画展示单次转换；频谱使用另一个固定幅度的正弦测试序列，Vin 滑块不会改变频谱测试输入。', formula: '\\mathrm{LSB}=\\frac{V_{REF}}{2^N}=\\frac{1}{256}\\,\\mathrm{V}' },
      { title: '权重 DAC 与逐次逼近', text: 'DAC 使用 128、64、…、1 的二进制电容组，并有 1 个单位的 dummy 电容。失配给每组权重施加独立相对误差，固定种子保证可复现；它不等同于单位电容匹配的工艺模型。', formula: 'V_{DAC}=V_{REF}\\frac{\\sum_{i=0}^{7}b_i C_i}{C_{dummy}+\\sum_{i=0}^{7}C_i}' },
      { title: '比较器失调与采样噪声', text: '本章算法在 Vin + Vos ≥ VDAC 时保留该位，包括恰好相等的情况。比较器章模拟了再生过程，有效输入为零且无噪声时，判决会一直未决。噪声仅用于动态采样序列，为独立高斯输入噪声，单位 mV rms；单次逐位过程保持确定性，便于理解。失调可能主要表现为直流偏移，接近量程边缘时还会导致削顶。' },
      { title: '统一动态测试口径', text: '位数 N = 8，频谱记录长度 NFFT = 1024，fs = 100 kS/s。输入为 0.5 + 0.49 sin(2πkn/NFFT) V，k 为 1～127 的奇数，确保相干采样。矩形窗，无补零。去掉 DC，基波之外的所有单边功率计入噪声与失真；包含 Nyquist 点。', formula: '\\mathrm{SNDR}=10\\log_{10}\\frac{P_{fund}}{P_{noise+distortion}},\\qquad \\mathrm{ENOB}=\\frac{\\mathrm{SNDR}-1.76}{6.02}' },
      { title: '频谱与系统边界', text: 'dBFS 以满量程正弦的均方功率 VREF²/8 为参考，ENOB 未修正 −0.175 dB 的输入回退。这里忽略采样开关建立、参考回弹、回踢、抖动和数字门时序。“从系统到管级”可用来核对哪些误差需要单独建模。' },
    ],
    assumptions: '单端 0～1 V；8 位；fs = 100 kS/s。理想采样保持与数字逻辑，逐次比较无延迟。权重失配和动态输入噪声使用固定随机种子；静态曲线无噪声。频谱测试条件见原理页。',
    challenge: '固定采样噪声为 1 mV rms，权重失配 σ ≥ 0.2%。要求比较器失调绝对值 ≤ 1 mV，动态 SNDR ≥ 44 dB。通过记录说明哪种误差最限制性能。', hint: '先把失配设置为 0.2%，噪声设为 1 mV，建立基线。逐项增加误差，观察哪些误差主要抬高噪底，哪些引入杂散。',
    references: [
      { title: 'Analog-to-Digital Conversion · 4th', author: 'Marcel Pelgrom', chapter: '第 8～10、12、13、17 章：采样、量化、DAC、比较器与 SAR', url: 'https://link.springer.com/book/10.1007/978-3-030-90808-9' },
      { title: 'CMOS: Mixed-Signal Circuit Design · 2nd', author: 'R. Jacob Baker', chapter: '结合模拟与数字信号处理，深入混合信号电路实现', url: 'https://cmosedu.com/cmos2/book2.htm' },
      { title: 'Analog Integrated Circuit Design · 2nd', author: 'Carusone / Johns / Martin', chapter: '模拟集成电路与信号处理系统的桥梁', url: 'https://www.wiley.com/en-mx/analog-integrated-circuit-design-2nd-edition-p-9780470770108' },
      { title: 'Understanding Delta-Sigma Data Converters · 2nd', author: 'Pavan / Schreier / Temes', chapter: '后续进阶：过采样、噪声整形与抽取滤波', url: 'https://www.wiley-vch.de/de/fachgebiete/ingenieurwesen/understanding-delta-sigma-data-converters-978-1-119-25827-8' },
    ],
  },
};
lessonIds.forEach((id, i) => { lessons[id].number = String(i + 1).padStart(2, '0'); });
export const roadmap = lessonIds.map(id => ({ id, title: lessons[id].title, description: lessons[id].goal }));
