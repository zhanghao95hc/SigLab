import type { LessonId } from './courseSchema.ts';

// Each chapter opens with one relationship. The longer source explanations and
// their saved expansion keys remain in lessons[id].theory. Indices are zero-based.
type ModelFocus = {
  equation: string;
  meaning: string;
  predict: string;
  answer: string;
  core: number[];
  further: [heading: string, topics: number[]][];
};

export const modelFocus:Record<LessonId,ModelFocus> = {
  intro: {
    equation: String.raw`\tau=RC,\qquad f_c=\frac{1}{2\pi\tau}`,
    meaning: '时间常数 τ 决定充电速度。电容不变，电阻加倍，τ 就加倍，截止频率 fc 减半。',
    predict: '电阻从 10 kΩ 加到 20 kΩ，电容同时从 100 pF 减到 50 pF。带宽会变吗？',
    answer: '不变。两次的 RC 都是 1 μs，截止频率都约为 159.15 kHz。',
    core: [0,1,2,3],
    further: [['与 SPICE 对照',[4]]],
  },
  device: {
    equation: String.raw`\frac{g_m}{I_D}=\frac{2}{V_{GS}-V_{TH}}`,
    meaning: '在长沟道平方律模型的饱和区，跨导和漏极电流都正比于管宽。两者相除，管宽就约掉了。',
    predict: '保持过驱动电压和管长不变，把饱和区晶体管的管宽减半。跨导和跨导效率各怎么变？',
    answer: '跨导减半。平方律模型中漏极电流也减半，所以跨导效率 gm/ID 不变。',
    core: [0,1,2,3],
    further: [['把工作点带入放大器',[4]]],
  },
  mos: {
    equation: String.raw`A_v(0)=-g_m R_{out},\qquad f_p=\frac{1}{2\pi R_{out}C_L}`,
    meaning: '保持偏置不变，跨导和输出电阻就不变。负载电容只出现在极点频率的分母里，所以它影响带宽，不改变直流增益。',
    predict: '只把负载电容从 2 pF 减到 1 pF，单极点共源级的直流增益和带宽怎么变？',
    answer: '直流增益不变，带宽加倍。负载电容减半，输出节点的时间常数也减半。',
    core: [0,1,2,3],
    further: [['与 SPICE 对照',[4]]],
  },
  bias: {
    equation: String.raw`I_1+I_2=I_{tail},\qquad \Delta I_1=-\Delta I_2`,
    meaning: '理想尾电流源固定了总电流。左侧输入电压升高时，左支路增加多少电流，右支路就减少多少。',
    predict: '尾电流为 50 μA。右支路从 25 μA 减到 17 μA，左支路增加了多少？',
    answer: '增加了 8 μA。左支路现在是 50 − 17 = 33 μA，正好补上右支路减少的电流。',
    core: [0,1,3],
    further: [['镜像误差与匹配',[2,4]]],
  },
  folded: {
    equation: String.raw`I_F=I_B-\frac{I_{tail}}{2}`,
    meaning: '输入平衡时，每只输入管分走一半尾电流。从每侧上拉电流中扣掉这一半，就是折叠支路电流。',
    predict: '输入平衡，每侧上拉电流为 100 μA。想让每侧折叠支路留出 30 μA，尾电流应该设为多少？',
    answer: '140 μA。每只输入管分到 100 − 30 = 70 μA，两只输入管共需 140 μA。',
    core: [0,2,1,6],
    further: [['尺寸与电压余量',[3,4,5]],['环路与偏压生成',[7,8,9,10,11]],['复制误差与实际偏置',[12,13,14]]],
  },
  opamp: {
    equation: String.raw`\mathrm{PM}=180^\circ+\angle A(j2\pi f_u)`,
    meaning: '单位反馈时，先找到增益降到 1 的频率 fu，再读该处相位。相位离 −180° 还有多远，就是相位裕度。默认负载下增大补偿电容，会降低交越频率、增大裕度。',
    predict: '单位反馈下，交越处的相位从 −125° 变到 −112°。相位裕度增大了多少？',
    answer: '增大了 13°。用 180° 加上交越处的相位，裕度由 55° 增至 68°。',
    core: [0,2,5,6],
    further: [['Ahuja 补偿与缓冲器',[3,4]],['管级实现与仿真核对',[1,7,8,9]],['精度与大信号响应',[10,11]]],
  },
  noise: {
    equation: String.raw`v_{n,\mathrm{rms}}=e_n\sqrt{B-f_L}`,
    meaning: '只考虑白噪声时，噪声密度 en 不随频率变。有效值和带宽的平方根成正比。这里积分下限为 10 Hz，远低于上限 B。',
    predict: '只考虑白噪声。想把噪声有效值减半，积分带宽要缩小到原来的多少？',
    answer: '缩小到四分之一。噪声有效值与带宽的平方根成正比，√(1/4) = 1/2。',
    core: [0,1],
    further: [['失真、频谱与系统预算',[2,3,4]]],
  },
  sampling: {
    equation: String.raw`f_{alias}=|f_{in}-k f_s|`,
    meaning: '选取让差值最小的整数 k。采样率为 100 kS/s 时，70 kHz 离 100 kHz 最近，30 kHz 离 0 Hz 最近，两个差值的绝对值相同。',
    predict: '以 100 kS/s 采样一个 80 kHz 的正弦波，会在基带的哪个频点看到它？',
    answer: '20 kHz。最近的采样率整数倍是 100 kHz，折叠后的频率为 |80 − 100| = 20 kHz。',
    core: [0,4,3],
    further: [['频谱和测量窗口',[1,2,5,6]],['建立误差、噪声与电荷',[7,8,9]]],
  },
  comparator: {
    equation: String.raw`v_{eff}=\Delta V_{in}+V_{os}`,
    meaning: '先把输入与失调相加。有效输入的符号决定判决方向，绝对值越小，再生越慢。恰好为零时，无噪声模型没有再生起点。',
    predict: '输入为 +0.4 mV，失调为 −0.5 mV。留足再生时间，比较器会判为正还是负？',
    answer: '负。有效输入为 0.4 − 0.5 = −0.1 mV。失调改变了判决方向。',
    core: [0,1,2],
    further: [['参考恢复与真实锁存器',[3,4]]],
  },
  dac: {
    equation: String.raw`\mathrm{DNL}[k]=\frac{V[k+1]-V[k]}{L_e}-1`,
    meaning: '用相邻码的电压差除以端点平均步长 Le，再减 1。若 DNL 小于 −1，输出就会倒退。127 到 128 的进位恰好用最高位替换了低七位。',
    predict: '8 位 DAC 的低七位都理想。只把最高位的权重调低 0.5%，从 127 到 128 时输出还会上升吗？',
    answer: '会上升。以理想步长为单位，最高位权重变成 128 × 0.995 = 127.36，仍大于低七位之和 127。',
    core: [0,1,2,3],
    further: [['与 SAR 的关系',[4]]],
  },
  sar: {
    equation: String.raw`V_{in}+V_{os}\ge V_{DAC}\ \Rightarrow\ \text{保留该位}`,
    meaning: '逐次逼近每次先试着把一位置 1，再比较电压。这个行为模型规定相等时保留该位。真实锁存器在门限附近还需要考虑判决时间。',
    predict: '理想 8 位 SAR 的参考电压为 1 V，输入为 0.750 V。前两轮分别保留哪几位？',
    answer: '最高两位都保留。第一轮的试探电压是 0.500 V，第二轮是 0.750 V，相等时按规则保留。',
    core: [0,1,2],
    further: [['动态测试与频谱',[3,4]]],
  },
  architectures: {
    equation: String.raw`f_{s,\mathrm{SAR}}=\frac{f_{clk}}{N+2},\qquad f_{s,\mathrm{pipe}}=f_{clk}`,
    meaning: '比较连续输出的间隔。这里 N 位 SAR 每 N + 2 拍出一个结果，流水线填满后每拍一个。第一个结果的等待时间要另算。',
    predict: '10 MHz 时钟下，10 位 SAR 和填满的流水线 ADC 每秒各能输出多少个结果？',
    answer: 'SAR 每个结果需要 12 拍，每秒约 83.3 万个。流水线每拍一个，每秒 1000 万个。',
    core: [1,2],
    further: [['并行比较、能耗与噪声整形',[0,3,4]]],
  },
  delta: {
    equation: String.raw`10\log_{10}\frac{2^3}{2}\approx 6.02\,\mathrm{dB}`,
    meaning: '过采样比（OSR）较高时，把它再提高一倍，一阶整形的带内噪声功率约降到八分之一，未整形的约降到一半。两者相除，额外改善约 6 dB。',
    predict: '过采样比从 16 提到 64，相对未整形白噪声，一阶整形的带内改善大约增加多少？',
    answer: '约 12 dB。16 到 64 连续翻倍两次，每次相对未整形白噪声多改善约 6 dB。',
    core: [0,1,3,2],
    further: [['抽取滤波与采集链预算',[4,5,6]]],
  },
  sram: {
    equation: String.raw`t_{BL}\approx\frac{C_{BL}\,\Delta V_{sense}}{I_{read}}`,
    meaning: '读电流近似恒定时，位线要释放的电荷等于电容乘目标压差。位线电容加倍，达到相同压差的时间约加倍。这里只算位线建立时间。',
    predict: '读电流不变，位线电容加倍，但感测门限从 50 mV 减到 25 mV。位线建立时间怎么变？',
    answer: '近似不变。电容加倍、目标压差减半，需要转移的电荷相同。感测放大器自身的延迟另算。',
    core: [1,2,3,5],
    further: [['读扰动与稳定性',[4,6,7]],['阵列与外围时序',[8,9,10,11,12,13]],['仿真与能量核对',[14,15,16]],['存储类型与系统应用',[0,17,18]]],
  },
  digital: {
    equation: String.raw`\Delta M_{setup}=+\Delta s,\qquad \Delta M_{hold}=-\Delta s`,
    meaning: '路径延迟不变时，捕获时钟晚到 Δs，新数据多了同样长的建立时间，旧数据也要多保持同样长的时间。两个裕量 M 向相反方向变化。',
    predict: '建立裕量为 0.68 ns，保持裕量为 0.13 ns。只把捕获沿推迟 0.15 ns，哪一项会违例？',
    answer: '保持时间违例。建立裕量增至 0.83 ns，保持裕量变为 0.13 − 0.15 = −0.02 ns。',
    core: [6,10,11],
    further: [['CMOS 与逻辑基础',[0,1,2,3,4,5]],['负载与功耗',[7,8,9]],['同步与系统验证',[12,13,14]]],
  },
};
