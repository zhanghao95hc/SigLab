import { fftPower, gaussian, rng } from './models.ts';
import { analyzeSpectrum } from './spectralAnalysis.ts';

type Architecture = { id: string; name: string; family: string; stages: string[]; branch?: string; process: string; tradeoff: string; measure: string };

export const adcArchitectures: Architecture[] = [
  { id: 'flash', name: 'Flash', family: '奈奎斯特', stages: ['采样', '并行阈值比较', '温度计码编码', '输出'], process: '同时判断输入跨过哪些阈值，再编码。基础 N 位结构用 2ᴺ−1 个比较器。', tradeoff: '转换路径短。位数增加会迅速扩大比较器阵列、输入电容和基准负载。', measure: '检查输入带宽、失调造成的泡码、DNL 与高频 SNDR。' },
  { id: 'folding', name: 'Folding / Interpolating', family: '奈奎斯特', stages: ['采样', '折叠与插值', '细量化', '粗细码合并'], branch: '并行粗判决指出输入区间，细量化给出区间内的位置。', process: '折叠让多个区间共用同一套细判决，插值从相邻前放输出生成更多判决阈值。', tradeoff: '比较器可少于全并行 Flash。前端线性、折叠交叉点和粗细码对齐更关键。', measure: '重点扫折叠边界 DNL、宽带失真和粗细码对齐。' },
  { id: 'subrange', name: '两步 Subranging', family: '奈奎斯特', stages: ['采样', '粗 ADC', '残差 / 子量程', '细 ADC', '数字合并'], process: '先锁定粗范围，再用细 ADC 测剩余量。数字冗余可容许一定的粗判决误差。', tradeoff: '用两次量化减少比较器。残差建立和粗细切换带来时序约束。', measure: '用慢斜坡查子量程边界，用阶跃查残差建立。' },
  { id: 'sar', name: 'SAR', family: '奈奎斯特', stages: ['采样 / CDAC', '比较器', 'SAR 逐位判决', '输出'], branch: 'SAR 逻辑 → CDAC 试探码 → 比较器，同一采样内按位迭代。', process: '从 MSB 到 LSB 做二分搜索，每位更新一次 CDAC 并等待建立。', tradeoff: '只需少量比较器，延迟容易界定。参考回踢、CDAC 失配与逐位建立限制速度和精度。', measure: '检查参考恢复、关键进位码 DNL、随输入频率变化的 SNDR。' },
  { id: 'pipe', name: 'Pipeline', family: '奈奎斯特', stages: ['采样', '子 ADC + MDAC', '下一残差级', '对齐 / 校正'], branch: '每级的粗码走数字延迟线，和后续级的码对齐。', process: '每级量化一部分位数，将放大的残差交给下一级。不同样本可在各级同时推进。', tradeoff: '吞吐可高，单个样本仍跨越多级。级间增益误差、带宽和延迟需要预算。', measure: '分别量输出间隔和阶跃延迟，检查级间残差增益与失真。' },
  { id: 'pipsar', name: 'Pipelined SAR', family: '混合架构', stages: ['前级 SAR', '残差放大 / 转移', '后级 SAR', '数字拼接'], process: '用 SAR 做各级的子量化器，并通过级间残差链提高吞吐。', tradeoff: '每级搜索位数减少，残差放大器、级间对齐和前后级时钟仍需设计。', measure: '检查残差增益、冗余范围和相邻样本的级间时序。' },
  { id: 'ti', name: 'Time-interleaved', family: '并行扩展', stages: ['多相采样', '多个并行子 ADC', '时序交织', '背景校准'], process: 'M 个通道以不同相位轮流采样，理想总采样率为每通道的 M 倍。子 ADC 可以是 SAR、Pipeline 等。', tradeoff: '带宽可扩展。通道之间的 offset、增益和采样偏斜会生成杂散。', measure: '扫输入频率，检查通道失调杂散和随输入频率放大的偏斜杂散。' },
  { id: 'dt', name: '离散时间 ΔΣ', family: '过采样整形', stages: ['采样 / 求差', 'SC 环路滤波', '量化器', '低通 / 抽取'], branch: '量化器 → 反馈 DAC → 输入求差。', process: '每拍先求输入与 DAC 反馈之差，再更新积分器。量化误差经过 NTF，低频可获得抑制。', tradeoff: 'SC 系数易用电容比实现。开关噪声、运放建立、DAC 误差与抽取延迟都要核对。', measure: '看码流、带内 SNDR、带外噪声、过载和抽取阶跃响应。' },
  { id: 'ct', name: '连续时间 ΔΣ', family: '过采样整形', stages: ['连续时间求差', 'RC / Gm-C 环路', '时钟量化', '低通 / 抽取'], branch: '反馈 DAC 输出连续时间脉冲。', process: '量化前的模拟环路持续运作，其频响可对部分带外干扰提供抗混叠作用。', tradeoff: '输入端可避免直接用 SC 采样。反馈时钟抖动、额外环路延迟和 RC 漂移需要处理。', measure: '检查抖动灵敏度、阻塞信号、超额环路延迟和 RC 角落。' },
  { id: 'multi', name: '多位 / 高阶 ΔΣ', family: '过采样整形', stages: ['多级环路滤波', '多位量化', '数字抽取', '输出'], branch: '多位反馈 DAC 可用动态元件匹配（DEM）重排单元。', process: '提高阶数可改变 NTF 斜率，多位量化可减小量化步长。这是两个独立的设计选择，可用于 DT 或 CT。', tradeoff: '高阶环路要检查内部状态摆幅和过载恢复。多位反馈则提高 DAC 线性要求，DEM 会改变失配能量的分布。', measure: '扫输入幅度看稳定范围，对比元件失配与 DEM 开关时的带内噪声和杂散。' },
  { id: 'mash', name: 'MASH ΔΣ', family: '过采样整形', stages: ['一级调制器', '残差提取', '后级调制器', '数字噪声抵消'], branch: '各级数字输出经各自的匹配滤波后相加。', process: '后级处理前级量化误差，数字组合抵消前级误差并留下更高阶整形项。', tradeoff: '可用多个低阶环路实现高阶整形。模拟与数字路径失配会泄漏前级量化噪声。', measure: '扰动级间增益、模拟极点和数字系数，检查带内泄漏。' },
  { id: 'inc', name: 'Incremental ΔΣ', family: '过采样整形', stages: ['复位', '对本次输入积分 M 拍', '匹配数字滤波', '锁存结果'], process: '每次转换开始时复位环路和数字累加器，再用固定的 M 拍得到一个独立结果。', tradeoff: '适合需要确定转换窗口的多路传感器采集。有效速率受转换窗和输入建立时间限制。', measure: '切换通道后检查复位残留、转换时间、输入变化与读数偏差。' },
  { id: 'bp', name: '带通 ΔΣ', family: '过采样整形', stages: ['中频输入', '谐振环路', '量化器', '带通抽取 / 下变频'], branch: '量化输出经反馈 DAC 回到谐振环路。', process: '把 NTF 零点放在目标中心频率附近，使抑制集中在中频信号带内。', tradeoff: '适合中频窄带。谐振频率偏差、镜像、时钟和数字下变频需联合考虑。', measure: '检查中频信号带内积分噪声、中心频率偏差和镜像抑制。' },
  { id: 'ef', name: 'Noise-shaping SAR · EF', family: '过采样整形', stages: ['采样 + 上拍残差', 'SAR 搜索', '输出码', '数字低通 / 抽取'], branch: 'SAR 转换结束 → 保存 CDAC 残差 → 下一拍反馈至量化前。', process: '量化后得到残差 r=u−y。以 α 倍的上一拍残差修正输入时，误差通路为 1−αz⁻¹。', tradeoff: '用较低 OSR 结合多位 SAR。残差的幅度小，电荷分享、存储漏失和 DAC 线性都很关键。', measure: '关掉残差反馈作为基线，测带内 SNDR 和残差保留系数敏感度。' },
  { id: 'ciff', name: 'Noise-shaping SAR · CIFF', family: '过采样整形', stages: ['采样 / CDAC', '求和与逐次逼近', '输出码', '数字低通 / 抽取'], branch: '量化残差 → 环路滤波器 → 比较器的附加输入路径。', process: '用积分或 FIR/IIR 环路处理残差，并把滤波结果前馈到判决端。可采用有源、无源或混合实现。', tradeoff: '滤波器增益和极点提供 NTF 设计空间。需检查比较器附加输入、滤波噪声与稳定性。', measure: '核对残差信号、滤波器系数和带内噪声。逐一注入不同噪声源确认各自传递路径。' },
  { id: 'nspipe', name: 'Noise-shaping Pipeline-SAR', family: '混合架构', stages: ['前级 SAR', '残差转移', '后级整形量化', '数字合成'], process: '用前级完成粗量化，将剩余模拟量交给后级，再利用跨样本整形降低后级的带内量化误差。', tradeoff: '可结合流水线吞吐与低 OSR 整形。级间增益、动态范围和误差泄漏需要联合预算。', measure: '分别注入前后级误差，检查数字合成后的带内泄漏和级间建立。' },
  { id: 'zoom', name: 'Zoom ADC', family: '混合架构', stages: ['粗 SAR', '细量程参考窗口', '细级 ΔΣ', '数字合成'], process: '粗 SAR 估计输入所在区间，由这个码更新细 ΔΣ 的参考范围。细级在更小的区间提高分辨率。', tradeoff: '可降低细级所需动态范围。输入变化速度、窗口重叠和跟踪时序需要留出余量。', measure: '对跨粗码边界的输入做阶跃和频谱测试，检查过载、窗口切换与拼接。' },
  { id: 'dual', name: '双斜率积分 ADC', family: '积分与时域', stages: ['固定时间积分输入', '反向参考去积分', '过零计时', '读出计数'], process: '先积分输入固定时间，再以已知反向参考积分到零，时间比给出输入与参考的比值。', tradeoff: '可利用积分窗抑制工频干扰。每次转换包含两个阶段，输出速率低。', measure: '扫干扰频率和积分窗，量工频抑制、过零误差与转换时间。' },
  { id: 'vco', name: 'VCO / 时域 ADC', family: '积分与时域', stages: ['电压 → 频率 / 时间', '采相位或计数', '数字差分 / 编码', '校准'], process: '一种典型 VCO ADC 将输入映射为频率，采样累积相位再差分恢复频率。VTC+TDC 则直接量化时间间隔。', tradeoff: '可利用数字门延时与相位分辨率。VCO/VTC 非线性、相噪和 PVT 漂移决定精度。', measure: '测调谐曲线、相噪与杂散，并比较校准前后 SNDR。' },
];

export const adcArchitectureReferences = [
  { title: 'Understanding Delta-Sigma Data Converters · 2nd', author: 'Pavan / Schreier / Temes', chapter: 'DT、CT、带通、MASH、增量式与抽取滤波', url: 'https://onlinelibrary.wiley.com/doi/book/10.1002/9781119258308' },
  { title: 'A 90-MS/s 11-MHz-Bandwidth 62-dB SNDR Noise-Shaping SAR ADC', author: 'Fredenburg / Flynn', chapter: '转换残差、环路滤波和低 OSR 整形的早期硅验证', url: 'https://www.mpflynngroup.com/uploads/7/3/4/9/73490609/jfssc2012.pdf' },
  { title: 'Pipelined SAR ADC research', author: 'Vaibhav Tripathi · Stanford', chapter: '级间残差、两级 SAR 与时序', url: 'https://murmann-group.stanford.edu/doku.php?id=vaibhav_tripathi' },
];

const length = 16384, tone = 19;
const powerDb = (value: number) => 10 * Math.log10(Math.max(value, 1e-20));
export function architectureSpectrum(bits: number, dsBits: number, osr: number, alpha: number, amplitude: number, noiseLsb: number) {
  const quantize = (v: number, levels: number) => (Math.max(0, Math.min(levels - 1, Math.floor((v + 1) * levels / 2))) + .5) * 2 / levels - 1;
  const nSar = 2 ** bits, nDs = 2 ** dsBits;
  const x: number[] = [], sar: number[] = [], delta: number[] = [], shaped: number[] = [], residue: number[] = [];
  const random = rng(9031);
  let s = 0, ds = 0, r = 0, clipped = 0;
  for (let i = -1024; i < length; i++) {
    const input = amplitude * Math.sin(2 * Math.PI * tone * i / length);
    const noisy = input + noiseLsb * 2 / nSar * gaussian(random);
    s += noisy - ds;
    ds = nDs === 2 ? (s >= 0 ? 1 : -1) : quantize(s, nDs);
    const u = noisy + alpha * r, ns = quantize(u, nSar);
    r = u - ns;
    if (i < 0) continue;
    if (Math.abs(u) >= 1 || Math.abs(noisy) >= 1) clipped++;
    x.push(input); sar.push(quantize(noisy, nSar)); delta.push(ds); shaped.push(ns); residue.push(r);
  }
  const edge = 1 / (2 * osr);
  const outputs = [sar, delta, shaped];
  const metrics = outputs.map(values => {
    const dynamic=analyzeSpectrum(values,{sampleRate:1,fundamental:tone/length,window:'rect',harmonics:5,bandwidth:edge,fullScalePeak:1});
    return { sndr:dynamic.sndr??-Infinity, enob:dynamic.enob??-Infinity, noiseDbfs:powerDb(dynamic.noiseDistortion/.5), dynamic };
  });
  const spectrum = outputs.map(values => {
    const power = fftPower(values.map((y, i) => y - x[i]));
    const points: { x: number; y: number }[] = [];
    for (let low = 1; low < power.length;) {
      const high = Math.min(power.length, Math.max(low + 1, Math.ceil(low * 1.045)));
      const mean = power.slice(low, high).reduce((sum, p) => sum + p, 0) / (high - low);
      points.push({ x: Math.log10(Math.sqrt(low * (high - 1)) / length), y: Math.max(-170, powerDb(mean / .5)) });
      low = high;
    }
    return points;
  });
  return { x, sar, delta, shaped, residue, edge, metrics, spectrum, clipped };
}
