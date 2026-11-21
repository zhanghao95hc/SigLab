import { lessonIds } from './courseSchema.ts';
import type { LessonId, Params } from './models.ts';
import { defaults, validateParams } from './models.ts';

export type Trend = 'up' | 'down' | 'same' | 'undefined';
export type Exploration = {
  id: string; title: string; question: string; axis: string; axisLabel: string; unit: string;
  a: number; b: number; fixed?: Params; metric: number; trend: Trend;
  observe: string; explanation: string;
  view?: string; target?: string;
};
type Spec = Omit<Exploration, 'id'>;
const e = (title: string, question: string, axis: string, axisLabel: string, unit: string, a: number, b: number, metric: number, trend: Trend, observe: string, explanation: string, fixed?: Params): Spec => ({ title, question, axis, axisLabel, unit, a, b, metric, trend, observe, explanation, fixed });
const catalog: Record<LessonId, Spec[]> = {
  folded: [
    e('折叠电流预算','固定 IB，尾电流增大后，折叠电流怎样变化？','tail','输入尾电流','μA',60,140,0,'down','观察折叠节点的电流守恒和支路电流。','顶部每支提供固定 IB，输入管多吸走的电流会减少留给折叠支路的部分。IF=IB−Itail/2，不能把两支电流都当成随尾电流同时增加。'),
    e('平均检测也有延迟','只增加 Csense，共模相位裕度怎样变化？','csense','检测电容','pF',.02,.2,1,'down','切换共模环路相位，注意检测极点下移。','检测电容在 DC 开路，所以不改变理想平均和 DC 环路增益；它降低检测极点，增加交越附近的相位滞后。差模环路稳定不代表这一共模环路稳定。'),
    e('误差与稳定性取舍','只提高 Acm，线性静态共模误差怎样变化？','cmgain','共模误差放大器增益','V/V',.1,.5,2,'down','同时查看静态误差与 PM，不能只选误差最小的点。','DC 环路增益增加会按 1+T0 衰减共同注入电流造成的偏差；但交越同时上升，检测与 EA 极点会损害裕度，所以静态误差改善不等于动态设计达标。'),
  ],
  intro: [
    e('电阻与速度', '只把串联电阻从 1 kΩ 改为 20 kΩ，带宽会怎样？', 'r', '串联电阻 R', 'kΩ', 1, 20, 0, 'down', '看阶跃爬升速度，再看频率响应的 −3 dB 位置。', '固定 C 时，RC 增大，带宽从约 1592 kHz 降至 80 kHz；同一个 1 μs 观测点的残差也变大。频域带宽和时域建立是同一个极点的两面。'),
    e('滤波的代价', '把滤波电容扩大 10 倍，50 kHz 输入频点的增益会怎样？', 'c', '滤波电容 C', 'pF', 100, 1000, 1, 'down', '切到频率响应，注意信号所在的 50 kHz，而不只看截止频率。', '电容变大可以更强地衰减高频，同时也衰减想保留的信号。此例 50 kHz 增益由约 −0.41 dB 变为 −10.36 dB，必须把信号带宽与抗混叠要求一起考虑。'),
    e('等多久才够', '电路不变，观测时刻从 1 μs 延后到 10 μs，残差会怎样？', 'measure', '观测时刻 tm', 'μs', 1, 10, 2, 'down', '对照阶跃曲线，在 1 τ 与 10 τ 处读数。', '本例 τ=1 μs。残差按 exp(−t/τ) 衰减；等待更久改善建立，但不会改变电路的带宽。别把“测得更准”误当成“电路更快”。'),
  ],
  device: [
    e('电流效率', '提高 VGS，gm/ID 一定会增加吗？', 'vgs', '栅源电压 VGS', 'V', .6, 1, 0, 'down', '看工作点的电流和跨导，比较两者增长的比例。', '长沟道强反型饱和模型中 gm/ID≈2/Vov。VGS 提高后电流增长更快，所以 gm/ID 下降。本模型未覆盖亚阈值，不能把这一关系外推到所有工作区。'),
    e('输出电阻', '增大沟道长度调制系数 λ，本征增益会怎样？', 'lambda', '沟道长度调制 λ', 'V⁻¹', .02, .08, 1, 'down', '切到输出特性，比较饱和区曲线的斜率。', 'λ 增大使 gds 增大、ro 减小；在这个固定偏置下，本征增益 gm/gds 下降。饱和区的曲线有斜率，正是有限输出电阻的表现。'),
    e('进入饱和区', '固定 VGS，把 VDS 从 0.1 V 提高到 0.9 V，饱和余量会怎样？', 'vds', '漏源电压 VDS', 'V', .1, .9, 2, 'up', '找 VDS=Vov 的边界，观察工作区文字。', '余量 VDS−Vov 从负值变为正值，器件由三极管区进入饱和区。先确认工作区，再使用饱和区的小信号近似。'),
  ],
  mos: [
    e('增益与摆幅', '只增大 RD，增益绝对值会怎样？', 'rd', '漏极电阻 RD', 'kΩ', 5, 15, 0, 'up', '比较输出波形幅度与漏极直流工作点。', '这个区间内增益绝对值增大，但漏极电压下降，饱和余量由约 1.18 V 降至 0.37 V。继续追求增益可能压缩摆幅，不能只看 gm·RD。'),
    e('重负载', 'CL 从 1 pF 增到 5 pF，直流小信号增益绝对值会怎样？', 'cl', '负载电容 CL', 'pF', 1, 5, 0, 'same', '保持偏置不变，分别看增益与带宽；100 kHz 波形变化可能并不明显。', '直流增益与工作点不变，但输出时间常数 Rout·CL 增大 5 倍，估计带宽降为五分之一。对固定的低频测试信号，波形相近不代表高频能力相同。'),
    e('偏置过高', 'VGS 从 0.55 V 提高到 0.8 V，饱和余量会怎样？', 'vgs', '栅极偏置 VGS', 'V', .55, .8, 2, 'down', '查看漏极工作点和传输曲线，注意三极管区提示。', '电流增大使 RD 压降增大，最终 VDS 不足。本例进入三极管区，增益反而降低。更高的栅压不保证更好的放大。'),
  ],
  bias: [
    e('多花电流', '固定过驱动，把尾电流提高 3 倍，差分跨导会怎样？', 'tail', '尾电流 Itail', 'μA', 50, 150, 0, 'up', '看差分转移曲线在零附近的斜率与两支路电流。', '在固定 Vov 的教学模型中，差分跨导与尾电流成正比。物理电路若保持尺寸不变，Vov 也会变化；这里单独控制 Vov，相当于同时允许尺寸调整。'),
    e('镜像不平衡', '镜像误差从 0 增到 +6%，输入平衡修正会向哪个方向移动？', 'mismatch', '镜像比例误差 δ', '%', 0, 6, 1, 'down', '找到两支路相等的位置，观察它是否仍在零差分输入。', '正镜像误差使平衡点需要负的差分输入修正，本例约 −5.83 mV。这里的符号由左右支路定义决定，误差的幅度才是失调预算关注的重点。'),
    e('共模越界', '输入共模从 1 V 降到 0.5 V，尾管余量会怎样？', 'vcm', '输入共模 VCM', 'V', 1, .5, 2, 'down', '阅读尾管余量警告；不要把仍显示的理想电流当作真实电路结果。', '尾管余量由 +0.2 V 变为 −0.3 V，理想尾电流源假设已失效。显示的理想转移曲线不能证明此共模下仍可正常放大。'),
  ],
  opamp: [
    e('Miller 电容', '普通 Miller 的 Cc 从 1 pF 增到 6 pF，相位裕度会怎样？', 'cc', '补偿电容 Cc', 'pF', 1, 6, 0, 'up', '比较环路相位与阶跃振铃，同时留意单位增益频率。', '这个参数区间内 PM 由约 39° 提高至 74°，单位增益频率降低。更高 PM 并不总是更短建立时间；仍要同时比较速度和振铃。这是小信号宏模型，MOS 工作台需要独立运行。', { mode: 0 }),
    e('负载扰动', '保持 Miller 补偿不变，把 CL 从 5 pF 增到 40 pF，PM 会怎样？', 'cl', '负载电容 CL', 'pF', 5, 40, 0, 'down', '在阶跃与环路相位之间切换，联系振铃与 PM。', '负载增大使非主极点下移，此例 PM 降低、建立时间变长。补偿设计需要覆盖负载范围，默认点稳定不代表所有负载都稳定。', { mode: 0 }),
    e('Ahuja 缓冲能力', 'Ahuja 的 gmB 从 0.02 mS 增到 1 mS，PM 会怎样？', 'gmb', '缓冲跨导 gmB', 'mS', .02, 1, 0, 'up', '切到 Ahuja 电路，查看缓冲节点；对比第三极点影响。', '在有限电流缓冲宏模型中，更强的缓冲能力提高此例 PM，但单位增益频率也变化。两种补偿未约束相同总功耗；gmB 滑块不改变 MOS 网表中的器件尺寸或实际 gm。', { mode: 1 }),
  ],
  noise: [
    e('噪声还是失真', '把 en 提高 8 倍，这个模型的 THD 会怎样？', 'en', '白噪声密度 en', 'nV/√Hz', 5, 40, 1, 'same', '分别看输入噪声、THD 和 SNDR，不要把三种指标混为一谈。', '输入噪声 rms 增加 8 倍，但解析三次谐波与基波幅度比不变，所以 THD 不变；SNDR 同时包括噪声与失真，会变化。本模型忽略信号噪声混频，此结论有明确的模型边界。'),
    e('幅度与失真', '输入幅度从 10 mV 增到 80 mV，THD 的 dB 数值会怎样？', 'amplitude', '输入幅度 A', 'mV', 10, 80, 1, 'up', '看三次谐波；THD 越接近 0 dB，失真越大。', '增大信号可以改善相对噪声，却会加重三次非线性。此例 THD 由约 −66 dB 变为 −29 dB，SNDR 变差；最佳幅度取决于噪声与失真的取舍。'),
    e('非线性系数', '固定输入幅度，把 a₃ 增大，THD 的 dB 数值会怎样？', 'cubic', '三阶系数 a₃', 'V⁻²', 5, 80, 1, 'up', '对比输出波形与三次谐波谱线，弱失真可能很难凭肉眼看出。', '三次项系数增大使三次谐波增强。频谱比时域波形更容易揭示小失真；THD 与 SNDR 仍是不同指标，后者同时包括噪声。'),
  ],
  sampling: [
    e('识别混叠', '70 kHz 输入，fs 从 100 增到 200 kS/s，观测频率会怎样？', 'fs', '采样速率 fs', 'kS/s', 100, 200, 0, 'up', '打开采样频谱，比较第一奈奎斯特区中的谱峰。', '100 kS/s 时折叠为 30 kHz，200 kS/s 时可观察到 70 kHz。但固定占空比下采集窗口缩短，满幅建立误差变大；提高采样率并非没有代价。'),
    e('电容的两面', '把 Cs 从 10 pF 增到 500 pF，kT/C 噪声会怎样？', 'cap', '采样电容 Cs', 'pF', 10, 500, 2, 'down', '同时看热噪声与建立误差，避免只优化一个数字。', '充分建立时的热噪声按 1/√C 降低，但 RC 变大，使固定采集窗口内的残差大幅增加。这里的 kT/C 数值是充分建立估计，不代表短窗口内已达到该噪声水平。'),
    e('开关不够强', '固定电容与采集时间，提高采样电阻，满幅建立误差会怎样？', 'ron', '总采样电阻 R', 'kΩ', 1, 15, 1, 'up', '看采集窗口结束时的残差，然后尝试增加占空比补救。', '电阻增大使 RC 增大、残差增加。可通过降低源/开关电阻、延长采集时间或减小电容改善；每种选择都应继续检查功耗、噪声和带宽。'),
  ],
  comparator: [
    e('小输入更慢', '无失调时，把差分输入从 0.1 mV 增到 3 mV，再生延迟会怎样？', 'vdiff', '差分输入 ΔVin', 'mV', .1, 3, 0, 'down', '对比输出到达阈值的时间，区分“最终判决”和“时限内判决”。', '再生延迟随初始差分增大而缩短。默认 5 ns 时限下两组都可能未决；延迟缩短不等于已经满足时限，需继续查看 deadline。', { offset: 0 }),
    e('判错方向', '真实输入 +0.5 mV，Vos 从 0 变为 −1 mV，预计判决延迟会怎样？', 'offset', '输入参考失调 Vos', 'mV', 0, -1, 0, 'same', '用 20 ns 时限观察输出符号，同时核对两组的延迟。', '判据使用 ΔVin+Vos，有效输入由 +0.5 mV 变为 −0.5 mV，判决方向翻转。两者绝对值相同，模型延迟也相同；更快或更明确的输出未必是正确输出。', { vdiff: .5, deadline: 20 }),
    e('参考恢复', '把参考源电阻从 100 Ω 增到 5 kΩ，判决时参考残余会怎样？', 'rref', '参考源输出电阻 Rref', 'Ω', 100, 5000, 2, 'up', '切到参考恢复波形，读 5 ns 处的残余。', '参考 RC 恢复变慢，判决时残余增大。此模块独立展示参考恢复，没有把参考扰动回注到该次比较器判决中，不能直接当作完整 ADC 误码仿真。'),
  ],
  dac: [
    e('失配留下什么', '相对电容组失配从 0 增到 2%，最大 |INL| 会怎样？', 'mismatch', '电容组相对失配 σ', '%', 0, 2, 1, 'up', '切到 INL/DNL，观察主要进位边界。', '固定种子下，失配使权重偏离理想二进制值，INL/DNL 增大。这是一个固定失配样本，不能代表良率或 Monte Carlo 统计。'),
    e('修调也会弄坏', '理想阵列的 MSB 再增加 +1% 权重，最大 |DNL| 会怎样？', 'trim', 'MSB 权重修调', '%', 0, 1, 0, 'up', '找到 127→128 的主要进位，比较该步长。', '理想阵列不需要修调；无依据地增大 MSB 权重会引入主要进位误差。修调方向与大小必须由测量决定，不能把“加了校准”当作精度保证。', { mismatch: 0 }),
    e('单调与线性', '理想阵列 MSB 修调从 −1% 改为 +1%，非正步长数会怎样？', 'trim', 'MSB 权重修调', '%', -1, 1, 2, 'down', '对照非正步长计数与 INL，确认它们不是同一验收项。', '该例非正步长数从 1 变为 0，但 INL/DNL 并未回到理想值。严格单调只是要求步长为正，不等于线性优秀；DAC 非正步长也不能直接称为 ADC 缺码数。', { mismatch: 0 }),
  ],
  sar: [
    e('噪声损失位数', '动态采样噪声从 0 增到 3 mV rms，ENOB 会怎样？', 'noise', '采样噪声 rms', 'mV', 0, 3, 1, 'down', '切到动态频谱；单次 Vin 逐位转换不注入随机噪声。', '固定种子动态测试中 ENOB 从约 7.97 bit 降至 6.47 bit，频谱噪声底升高。单次转换码可能不变，因为此滑块只对动态采样序列加噪声。'),
    e('权重不是理想的', '权重失配从 0 增到 2%，动态 SNDR 会怎样？', 'mismatch', '权重失配 σ', '%', 0, 2, 0, 'down', '同时查看静态传输与动态频谱，联系码宽误差和杂散。', '固定相对电容组失配样本使 SNDR 下降；动态损失并不全是白噪声。此模型没有动态建立、参考回踢和比较器噪声，不能替代完整 ADC 电气验证。'),
    e('码与频谱分开', '单次 Vin 从 0.25 V 变为 0.75 V，动态 SNDR 会怎样？', 'vin', '单次采样电压 Vin', 'V', .25, .75, 0, 'same', '使用“下一位”观察二分搜索，对照输出码与动态频谱指标。', '理想 8 位转换输出从 64 变为 192。Vin 只控制单次转换，动态测试使用独立的固定幅度相干正弦，所以动态 SNDR 不随此滑块变化。'),
  ],
  architectures: [
    e('Flash 的代价', 'Flash 分辨率从 8 bit 增到 12 bit，比较器数量会怎样？', 'bits', '目标分辨率 N', 'bit', 8, 12, 0, 'up', '查看资源表，与比较器预算 64 个对照。', 'Flash 比较器数为 2ᴺ−1，从 255 增至 4095；速度快不等于资源可接受。分辨率增加 4 位，比较器数量约增长 16 倍。', { arch: 0 }),
    e('SAR 加快时钟', 'SAR 可用时钟从 10 MHz 增到 100 MHz，吞吐能力会怎样？', 'clock', '可用时钟 fclk', 'MHz', 10, 100, 2, 'up', '对照每次 N+2 拍的转换时间与目标采样速率。', '此抽象时序模型中吞吐能力随时钟提高 10 倍。真实电路必须另验每位 DAC 建立和比较器判决，不能仅靠数字时钟保证相同的转换精度。', { arch: 1 }),
    e('换架构', '相同 12 位指标下从 Flash 换到 SAR，比较器数量会怎样？', 'arch', '架构', '', 0, 1, 0, 'down', '比较资源、延迟和吞吐三行，别把它们合并成单一优劣排名。', '比较器从 4095 个减为 1 个，但模型延迟从 0.2 μs 增至 1.4 μs、吞吐能力降低。架构选择要看所有约束是否同时满足；这里是教学时序估算。'),
  ],
  delta: [
    e('过采样收益', '一阶 ΔΣ 的 OSR 从 8 增到 64，带内 SNDR 会怎样？', 'osr', '过采样比 OSR', '', 8, 64, 0, 'up', '比较带内频谱与噪声整形；注意积分带宽随 OSR 变化。', '当前固定码流测试下带内 SNDR 提高。更大的 OSR 缩小有效带宽；有限记录、闲置音与相关量化误差使实际 FFT 结果不必精确遵循白量化误差公式。'),
    e('预算不等于通过', '采集链电容从 1 pF 增到 100 pF，噪声预算 ENOB 会怎样？', 'cap', '采样电容 Cs', 'pF', 1, 100, 2, 'up', '同时看满幅建立误差，比较“噪声位数”与“总误差验收”。', 'kT/C 降低使噪声预算 ENOB 小幅改善，但固定采集时间下建立误差大幅增加。前端噪声占主导时，加大电容的收益有限；只达到噪声预算不能说明采集链通过。'),
    e('给建立留时间', 'Cs=50 pF 时，采集时间从 0.05 μs 延至 2 μs，满幅建立误差会怎样？', 'acq', '采集时间 tacq', 'μs', .05, 2, 1, 'down', '观察建立误差下降，再试着继续延长到满足 0.5 LSB。', '时间延长降低确定性 RC 残差，但 2 μs 在此例仍有约 75 LSB 误差。噪声预算 ENOB 不变，说明确定性建立误差与随机噪声必须分别验收。', { cap: 50 }),
  ],
  sram: [
    e('访问管的取舍', '访问管宽度从 0.5 μm 增到 3 μm，读低节点峰值会怎样？', 'pg', '访问管宽度 WPG', 'μm', .5, 3, 0, 'up', '看读波形 Q/QB 的低节点抬升，并比较读、写速度。', '访问管变强使读出和写入更快，却加重读扰动。低节点峰值不是 SNM；还需要保持、读静态稳定性与工艺角检查，不能只追求读门限时间最短。'),
    e('长位线', '位线电容从 50 fF 增到 500 fF，读门限到达时间会怎样？', 'cbl', '位线电容 CBL', 'fF', 50, 500, 1, 'up', '切到位线差分，使用读数游标比较感测门限出现的时刻。', '更重位线需要更多电荷才能形成同样差分，读门限到达时间变长。本模型的写位线由理想驱动源规定，因此写翻转时间不随 CBL 改变；完整阵列需联合驱动器再验证。'),
    e('上拉太强', '弱访问管下，上拉管由 0.5 μm 增到 4 μm，反向写入会怎样？', 'pu', '上拉管宽度 WPU', 'μm', .5, 4, 2, 'undefined', '切到写模式看 Q/QB，检查是否真正完成目标状态翻转。', '强上拉与写低操作争用，在规定窗口内未完成反向写入，翻转时间显示“未定义/未确认”。这不是 0 ns；写入成功和读保持需要分别验收。', { pg: .5, mode: 2, initial: 1, data: 0 }),
  ],
  digital: [
    e('驱动重负载', 'CL 从 20 fF 增到 200 fF，RC 门延迟会怎样？', 'load', '负载电容 CL', 'fF', 20, 200, 0, 'up', '看 RC 输出边沿和动态功耗，再与 MOS SPICE 独立对照。', '固定等效电阻时，延迟与 CL 成比例增大，CL 动态功耗也增大。RC 估算没有尺寸寄生和输入边沿效应；真实 MOS 瞬态需要单独运行。'),
    e('正偏斜的两面', '捕获时钟正偏斜从 0 增到 0.4 ns，hold 裕量会怎样？', 'skew', '捕获时钟偏斜', 'ns', 0, .4, 2, 'down', '到 setup/hold 时序图，比较两个裕量的变化方向。', '捕获沿更晚，setup 更宽松、hold 更紧张；此例 hold 由 +0.13 ns 变为 −0.27 ns。时钟偏斜必须同时考虑最大路径与最小路径。'),
    e('提频的成本', '时钟周期从 2 ns 缩短到 1 ns，CL 动态功耗会怎样？', 'clock', '时钟周期 T', 'ns', 2, 1, 1, 'up', '同时检查 setup 裕量；RC 单门延迟不随时钟周期自动变快。', '固定活动因子下功耗提高 2 倍，setup 裕量变为负值，hold 裕量不变。提频没有缩短组合路径，也不能靠降低频率修复 hold 违例。'),
  ],
};
const observationViews: Partial<Record<LessonId, string[]>> = {
  folded: ['cm','phase','cm'],
  intro: ['瞬态 / 建立', 'AC 幅度', '瞬态 / 建立'], device: ['gm / ID', '输出特性', '输出特性'],
  mos: ['瞬态响应', '瞬态响应', '直流传输'], bias: ['差分电流转向', '镜像差分输出', '差分电流转向'],
  opamp: ['环路相位', '阶跃响应', '环路相位'], noise: ['输入噪声密度', '谐波对比', '谐波对比'],
  sampling: ['采样 / 混叠', '电容与噪声', '采集建立'], comparator: ['再生与时限', '再生与时限', '参考恢复'],
  dac: ['INL / 修调', 'DNL / 单调性', 'DNL / 单调性'], sar: ['动态频谱', '动态频谱', '逐位转换'],
  architectures: ['分辨率与资源', '分辨率与吞吐', '分辨率与资源'], delta: ['ΔΣ 频谱', '采集链频谱', '采集链波形'],
  sram: ['节点与位线', '位线差分', '节点与位线'],
};
export const explorations = Object.fromEntries(lessonIds.map(id => [id, catalog[id].map((s, i) => ({ ...s, id: `${id}-${i + 1}`, view: observationViews[id]?.[i], target: id === 'digital' && i > 0 ? 'digital-timing' : undefined }))])) as Record<LessonId, Exploration[]>;
export function explorationParams(lesson: LessonId, spec: Exploration, side: 'a' | 'b'): Params {
  return validateParams(lesson, { ...defaults[lesson], ...spec.fixed, [spec.axis]: spec[side] });
}
export function sameParams(a: Params, b: Params): boolean {
  return Object.keys(a).length === Object.keys(b).length && Object.keys(a).every(k => Math.abs(a[k] - b[k]) <= 1e-9 * Math.max(1, Math.abs(a[k])));
}
export function metricTrend(a: number | null, b: number | null): Trend {
  if (a === null || b === null) return 'undefined';
  return Math.abs(b - a) <= 1e-8 * Math.max(1, Math.abs(a), Math.abs(b)) ? 'same' : b > a ? 'up' : 'down';
}
export type ExplorationProgress = { version: 1; done: string[] };
export function validateExplorationProgress(input: unknown): ExplorationProgress {
  const fallback: ExplorationProgress = { version: 1, done: [] };
  if (!input || typeof input !== 'object' || !('version' in input) || input.version !== 1 || !('done' in input) || !Array.isArray(input.done)) return fallback;
  const known = new Set(Object.values(explorations).flat().map(s => s.id));
  return { version: 1, done: [...new Set(input.done.filter((s): s is string => typeof s === 'string' && known.has(s)))] };
}
export type ExplorationSession = { id: string; original: Params; originalCompare: Params | null };
export function validateExplorationSessions(input: unknown): Partial<Record<LessonId, ExplorationSession>> {
  const out: Partial<Record<LessonId, ExplorationSession>> = {};
  if (!input || typeof input !== 'object' || Array.isArray(input)) return out;
  for (const lesson of lessonIds) {
    if (!Object.hasOwn(input, lesson)) continue;
    const s = (input as Record<string, unknown>)[lesson];
    if (!s || typeof s !== 'object' || !('id' in s) || !explorations[lesson].some(e => e.id === s.id) || !('original' in s) || !('originalCompare' in s)) continue;
    const complete = (p: unknown) => p && typeof p === 'object' && Object.keys(p).length === Object.keys(defaults[lesson]).length;
    if (!complete(s.original) || (s.originalCompare !== null && !complete(s.originalCompare))) continue;
    try { out[lesson] = { id: String(s.id), original: validateParams(lesson, s.original), originalCompare: s.originalCompare === null ? null : validateParams(lesson, s.originalCompare) }; } catch { /* Ignore malformed backups; never apply unvalidated parameters. */ }
  }
  return out;
}
export function findingNote(lesson: LessonId, spec: Exploration, prediction: Trend | null, current: Params, note: string): string {
  const labels = { up: '增大', down: '减小', same: '基本不变', undefined: '窗口内未测得' };
  const finding = [`探索：${spec.title}`, spec.question, `我的预测：${prediction ? labels[prediction] : '未选择'}`, `参考 A 参数：${JSON.stringify(explorationParams(lesson, spec, 'a'))}`, `试验 B 参数：${JSON.stringify(current)}`, `模型解释：${spec.explanation}`, '即时行为模型结果；未作为 SPICE 验证。'].join('\n');
  if (!note) return finding;
  const heading = '\n\n我的笔记：\n', available = Math.max(0, 20000 - finding.length - heading.length - 12);
  return finding + heading + note.slice(0, available) + (note.length > available ? '\n（笔记节选）' : '');
}
