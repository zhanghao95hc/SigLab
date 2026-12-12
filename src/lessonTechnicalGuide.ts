import type { LessonId } from './courseSchema.ts';

type TechnicalGuide = {
  question: string;
  parameter: string;
  observation: string;
  reason: string;
  model: string;
  lab: string;
  check: string;
};

// Examples start from the lesson defaults. Following a link should never reset a learner's experiment.
export const lessonTechnicalGuide: Record<LessonId, TechnicalGuide> = {
  intro: {
    question: '串联电阻加倍，带宽和建立速度怎么变？',
    parameter: '串联电阻 R',
    observation: '时间常数（μs）与带宽（kHz）',
    reason: '电容不变时，R 加倍使时间常数 RC 翻倍。电容充电变慢，截止频率降为一半。',
    model: '一阶 RC 解析模型',
    lab: 'core',
    check: '固定 C 为 100 pF，将 R 从 10 调至 20 kΩ。时间常数从 1 增至 2 μs，带宽从 159.15 降至 79.58 kHz。',
  },
  device: {
    question: '晶体管加宽一倍，每单位电流能换来更多跨导吗？',
    parameter: '晶体管宽度 W',
    observation: '跨导（μS）与 gm/ID（V⁻¹）',
    reason: '在相同的端电压和沟道长度下，跨导和漏极电流都与宽度成正比，因此两者之比不变。',
    model: '长沟道 MOS 平方律模型',
    lab: 'core',
    check: '保持 VGS 为 0.8 V、VDS 为 0.9 V，将 W 从 20 调至 40 μm。跨导翻倍，gm/ID 仍为 5.71 V⁻¹。',
  },
  mos: {
    question: '负载电容变大，为什么共源级的直流增益不变？',
    parameter: '负载电容 CL',
    observation: '直流增益（V/V）与带宽（MHz）',
    reason: '电容在直流下开路，偏置点和小信号跨导不变。交流下，输出电阻与负载电容共同决定极点。',
    model: '共源级单极点模型',
    lab: 'core',
    check: '保持偏置不变，将 CL 从 1 调至 2 pF。直流增益仍约为 −8.05 V/V，带宽从 16.42 降至 8.21 MHz。',
  },
  bias: {
    question: '差分输入增大，左右支路如何分配尾电流？',
    parameter: '差分输入 Vd',
    observation: '左右支路电流 I₁、I₂（μA）',
    reason: '理想尾电流源固定了两支路的电流之和。左侧栅压相对升高，左管就从右管分走一部分电流。',
    model: '平方律差分对模型',
    lab: 'core',
    check: '保持尾电流为 50 μA，将 Vd 从 0 调至 50 mV。左右支路从各 25 μA 变为 31.20 和 18.80 μA。',
  },
  folded: {
    question: '尾电流增大，折叠支路电流为什么反而变小？',
    parameter: '输入尾电流 Itail',
    observation: '折叠支路电流（μA）',
    reason: '输入平衡时，每只输入管分到一半尾电流。每支上拉电流扣除这一部分，才是流入折叠支路的电流。',
    model: '折叠共源共栅直流估算',
    lab: 'core',
    check: '每侧上拉电流为 100 μA。尾电流从 100 增至 120 μA，单侧折叠电流就从 50 μA 降到 100 − 120 ÷ 2 = 40 μA。',
  },
  opamp: {
    question: '增大 Miller 补偿电容，稳定性和带宽如何取舍？',
    parameter: '补偿电容 Cc',
    observation: '相位裕度（°）与单位增益频率（kHz）',
    reason: '在这组负载下，增大 Cc 使环路更早降至单位增益，交越处的相位滞后也随之减小。',
    model: '两级运放小信号宏模型',
    lab: 'core',
    check: '选普通 Miller，固定 CL 为 10 pF。将 Cc 从 2 调至 4 pF，相位裕度从 55.4° 升至 68.5°，单位增益频率下降。',
  },
  noise: {
    question: '积分上限变为四倍，白噪声有效值也变为四倍吗？',
    parameter: '积分上限 B',
    observation: '输入积分噪声（μV rms）',
    reason: '白噪声功率与积分带宽成正比。有效值要对功率开平方，因此带宽增加到四倍时，有效值约为两倍。',
    model: '噪声功率谱积分',
    lab: 'core',
    check: '将闪烁噪声拐点设为 0 Hz，再将 B 从 100 调至 400 kHz。输入积分噪声应从 4.743 增至 9.487 μV。',
  },
  sampling: {
    question: '为什么 70 kHz 和 30 kHz 会落在同一频点？',
    parameter: '输入频率 fin',
    observation: '折叠后频率（kHz）',
    reason: '以 100 kS/s 采样时，70 kHz 超过奈奎斯特频率，折叠到 30 kHz。只看频点无法区分这两个输入。',
    model: '均匀采样频率折叠',
    lab: 'core',
    check: '固定采样速率为 100 kS/s，将输入从 70 调至 30 kHz。两次折叠后频率都是 30 kHz，波形相位可能不同。',
  },
  comparator: {
    question: '输入恰好抵消失调时，比较器能按时判决吗？',
    parameter: '真实差分输入 ΔVin',
    observation: '有效差分输入（mV）与判决时间（ns）',
    reason: '模型将输入与失调相加。两者抵消时，再生起点为零，理想无噪声模型无法自行选定输出方向。',
    model: '比较器指数再生模型',
    lab: 'core',
    check: '保持失调为 −0.5 mV，将输入从 0.2 调至 0.5 mV。有效输入归零，预计判决时间显示 ∞，时限内输出为未决。',
  },
  dac: {
    question: '从 127 进位到 128，DAC 输出为何可能下降？',
    parameter: 'MSB 权重修调',
    observation: '进位前后电压（V）与 DNL（LSB）',
    reason: '进位时低七位同时清零。若最高位的实际权重小于低七位之和，输出就会倒退，DNL 低于 −1 LSB。',
    model: '8 位电容权重模型',
    lab: 'codes',
    check: '将电容组相对失配设为 0%，再把 MSB 修调从 0 调至 −1%。比较 127 和 128 两行，核对 127 行的 DNL 约为 −1.28 LSB。',
  },
  sar: {
    question: '输入恰好等于首轮试探电压，最高位会保留吗？',
    parameter: '单次采样电压 Vin',
    observation: '首轮残差（mV）与最终输出码',
    reason: '判决规则是有效输入大于或等于 DAC 试探电压时保留该位。理想 8 位转换的首轮门限为半量程。',
    model: '8 位逐次逼近行为模型',
    lab: 'core',
    check: '失调和失配都设为零。分别输入 0.499 和 0.500 V，各完成八次判决。首轮残差从 −1 变为 0 mV，最终码从 127 变为 128。',
  },
  architectures: {
    question: '同一时钟下，流水线 ADC 为何能比 SAR 吞吐更多？',
    parameter: '目标分辨率 N',
    observation: '转换延迟（μs）与吞吐上限（kS/s）',
    reason: '这里的 SAR 每次转换需要 N + 2 拍。流水线可让不同级同时处理不同样本，填满后每拍输出一个结果。',
    model: 'ADC 架构时钟预算',
    lab: 'architecture-table',
    check: '固定时钟为 10 MHz，将分辨率从 12 调至 8 位。SAR 的吞吐上限从 714.29 升至 1000 kS/s，流水线仍为 10000 kS/s。',
  },
  delta: {
    question: '过采样比翻倍，一阶噪声整形能额外改善多少？',
    parameter: '过采样比 OSR',
    observation: '线性 NTF 带内改善（dB）',
    reason: '一阶噪声传递函数在低频抑制量化噪声。缩窄积分频带后，整形噪声功率比未整形的白噪声功率下降更快。',
    model: '一阶 ΔΣ 线性噪声模型',
    lab: 'core',
    check: '将 OSR 从 16 调至 32。线性 NTF 带内改善从 18.92 增至 24.93 dB。另看码流的 SNDR，两者增量可以不同。',
  },
  sram: {
    question: '位线电容加倍，读出相同压差要多久？',
    parameter: '单根位线电容 CBL',
    observation: '读差分达到门限的时间（ns）',
    reason: '位线电容越大，形成相同压差要转移的电荷越多。读电流近似不变时，等待时间随电容增加。',
    model: '6T 单元动态数值模型',
    lab: 'core',
    check: '选择读操作，门限设为 50 mV。将 CBL 从 100 调至 200 fF，到达时间从 0.037 增至 0.075 ns，尚未计入感测延迟。',
  },
  digital: {
    question: '捕获时钟晚到，为什么建立和保持裕量反向变化？',
    parameter: '捕获时钟相对偏斜 s',
    observation: 'setup 与 hold 裕量（ns）',
    reason: '捕获沿后移，给最晚到达的数据多留了时间，但也要求旧数据保持得更久。因此建立裕量增大，保持裕量减小。',
    model: '寄存器路径静态时序预算',
    lab: 'timing',
    check: '保持路径延迟不变，把偏斜从 0 调至 0.10 ns。setup 裕量从 0.68 增至 0.78 ns，hold 裕量从 0.13 降至 0.03 ns。',
  },
};
