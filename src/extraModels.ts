import type { ExtraLessonId, Params, Point } from './models.ts';
import { gaussian, rng } from './models.ts';
import { analyzeSpectrum } from './spectralAnalysis.ts';
import { foldedModel } from './folded.ts';
const green = 'var(--trace-primary)', orange = 'var(--trace-secondary)', grey = 'var(--trace-reference)', blue = 'var(--trace-blue)';
export const kBoltzmann = 1.380649e-23, temperature = 300;
export type CheckSpec = { label: string; value: string; pass: boolean };
export type ExtraSeries = { label: string; color: string; points: Point[]; dashed?: boolean };
export type ExtraView = { id: string; label: string; x: string; y: string; series: ExtraSeries[]; note: string; digitsY?: number; logX?: boolean; xDomain?: [number, number]; yDomain?: [number, number] };
export type ExtraModel = { metrics: [string, string][]; values: Record<string, number>; views: ExtraView[]; summary: string; warnings: string[]; checks: CheckSpec[]; table?: { columns: string[]; rows: string[][] }; weights?: number[]; archRows?: ArchitectureRow[] };
const seq = (n: number, lo: number, hi: number, fn: (x: number) => number): Point[] => Array.from({ length: n }, (_, i) => { const x = lo + (hi - lo) * i / (n - 1); return { x, y: fn(x) }; });
const s = (label: string, points: Point[], color = green, dashed = false): ExtraSeries => ({ label, points, color, dashed });
const check = (label: string, pass: boolean, value: string): CheckSpec => ({ label, pass, value });
const db = (x: number) => 20 * Math.log10(Math.max(Math.abs(x), 1e-12));
const f = (x: number, digits = 2) => x.toFixed(digits);
export function deviceCurrent(vgs: number, vds: number, width: number, lambda: number) {
  const ov = vgs - .45, beta = 200e-6 * width;
  return ov <= 0 || vds <= 0 ? 0 : beta * (vds < ov ? ov * vds - vds * vds / 2 : ov * ov / 2) * (1 + lambda * vds);
}
export function pairCurrents(vdiff: number, tail: number, ov: number) {
  const beta = tail / (ov * ov), limit = Math.SQRT2 * ov;
  const diff = Math.abs(vdiff) >= limit ? Math.sign(vdiff) * tail : beta * vdiff * Math.sqrt(ov * ov - vdiff * vdiff / 4);
  return [(tail + diff) / 2, (tail - diff) / 2];
}
export function noiseBudget(p: Params) {
  const b = p.bw * 1e3, low = 10, a = p.amplitude * 1e-3;
  const inputRms = p.en * 1e-9 * Math.sqrt(b - low + p.corner * Math.log(b / low));
  const fundamental = p.gain * a * (1 - .75 * p.cubic * a * a), third = p.gain * p.cubic * a ** 3 / 4;
  return { inputRms, outputRms: p.gain * inputRms, fundamental, third, thd: db(third / Math.max(Math.abs(fundamental), 1e-15)), sndr: 10 * Math.log10(fundamental ** 2 / (2 * (p.gain * inputRms) ** 2 + third ** 2)) };
}
export function sampleParameters(p: Params) {
  const period = 1e3 / p.fs, acq = period * p.duty / 100, tau = p.ron * p.cap * .001;
  const alias = Math.abs(((p.fin + p.fs / 2) % p.fs) - p.fs / 2), alpha = Math.exp(-acq / tau);
  const noise = Math.sqrt(kBoltzmann * temperature / (p.cap * 1e-12));
  return { period, acq, tau, alias, alpha, noise, errorLsb: alpha * 2 ** p.bits, lsb: 1 / 2 ** p.bits };
}
export function dacReference(p: Params) {
  const random = rng(p.seed), weights = Array.from({ length: 8 }, (_, i) => 2 ** (7 - i) * (1 + p.mismatch / 100 * gaussian(random)) * (i === 0 ? 1 + p.trim / 100 : 1));
  const total = weights.reduce((a, b) => a + b, 1);
  const outputs = Array.from({ length: 256 }, (_, code) => weights.reduce((v, w, i) => v + (code & (1 << (7 - i)) ? w : 0), 0) / total);
  const endpointLsb = (outputs[255] - outputs[0]) / 255;
  const inl = outputs.map((v, i) => (v - outputs[0]) / endpointLsb - i), dnl = outputs.slice(1).map((v, i) => (v - outputs[i]) / endpointLsb - 1);
  return { weights, outputs, endpointLsb, inl, dnl, maxInl: Math.max(...inl.map(Math.abs)), maxDnl: Math.max(...dnl.map(Math.abs)), nonPositive: dnl.filter(v => v <= -1).length };
}
export type ArchitectureRow = { name: string; comparators: number; latency: number; capacity: number; energy: number; pass: boolean };
export function architectureRows(p: Params): ArchitectureRow[] {
  const stages = Math.ceil(p.bits / 2), clock = p.clock * 1e6;
  const raw = [
    { name: 'Flash', comparators: 2 ** p.bits - 1, latency: 2 / clock * 1e6, capacity: clock / 1000, energy: (2 ** p.bits - 1) * .02 },
    { name: 'SAR', comparators: 1, latency: (p.bits + 2) / clock * 1e6, capacity: clock / (p.bits + 2) / 1000, energy: p.bits * .2 },
    { name: 'Pipeline', comparators: Math.floor(p.bits / 2) * 3 + (p.bits % 2), latency: stages / clock * 1e6, capacity: clock / 1000, energy: stages * 5 },
  ];
  return raw.map(r => ({ ...r, pass: r.comparators <= p.budget && r.latency <= p.latency && r.capacity >= p.rate }));
}
export function firstOrderDelta(amplitude: number, dc: number, osr: number, n = 8192) {
  const bin = 5, input: number[] = [], output: number[] = [], state: number[] = [];
  let acc = 0, prev = 0, initialFeedback = 0;
  for (let i = -1024; i < n; i++) {
    const x = dc + amplitude * Math.sin(2 * Math.PI * bin * i / n);
    if (i === 0) initialFeedback = prev;
    acc += x - prev; const y = acc >= 0 ? 1 : -1; prev = y;
    if (i >= 0) { input.push(x); output.push(y); state.push(acc); }
  }
  const dynamic=analyzeSpectrum(output,{sampleRate:1,fundamental:bin/n,window:'rect',harmonics:5,bandwidth:1/(2*osr),fullScalePeak:1});
  const power=dynamic.powers,sndr=dynamic.sndr??-Infinity;
  const decimated = Array.from({ length: Math.floor(n / osr) }, (_, k) => output.slice(k * osr, (k + 1) * osr).reduce((a, b) => a + b, 0) / osr);
  const omega = Math.PI / osr, white = 1 / (3 * osr), shaped = (2 / (3 * Math.PI)) * (omega - Math.sin(omega));
  return { input, output, state, initialFeedback, power, decimated, sndr, dynamic, white, shaped, reduction: 10 * Math.log10(white / shaped), mean: output.reduce((a, b) => a + b, 0) / n, bin };
}
export function acquisitionChain(p: Params) {
  const lsb = 1 / 4096, thermal = Math.sqrt(kBoltzmann * temperature / (p.cap * 1e-12));
  const sources = [p.frontnoise * 1e-6, thermal, 50e-6, 30e-6, lsb / Math.sqrt(12)];
  const rms = Math.hypot(...sources), estimated = db((.49 / Math.SQRT2) / rms), tau = p.source * p.cap * .001, alpha = Math.exp(-p.acq / tau);
  const random = rng(9031), n = 1024, bin = 7, sigma = Math.hypot(...sources.slice(0, 4));
  const input: Point[] = [], output: Point[] = [], samples: number[] = []; let held = .5;
  for (let i = -256; i < n; i++) {
    const vin = .5 + .49 * Math.sin(2 * Math.PI * bin * i / n);
    held += (vin - held) * (1 - alpha);
    const noisy = held + sigma * gaussian(random), code = Math.max(0, Math.min(4095, Math.floor(noisy / lsb))), vout = (code + .5) * lsb;
    if (i >= 0) { input.push({ x: i * 10, y: vin }); output.push({ x: i * 10, y: vout }); samples.push(vout); }
  }
  const dynamic=analyzeSpectrum(samples,{sampleRate:100e3,fundamental:bin*100e3/n,window:'rect',harmonics:5,bandwidth:50e3,fullScalePeak:.5});
  const power=dynamic.powers,sndr=dynamic.sndr??-Infinity;
  return { thermal, sources, rms, estimated, enob: (estimated - 1.76) / 6.02, errorLsb: alpha * 4096, input, output, power, sndr, tau };
}

export function extraModel(id: ExtraLessonId, p: Params): ExtraModel {
  if (id === 'folded') return foldedModel(p);
  if (id === 'intro') {
    const tau = p.r * p.c * .001, fc = 1e3 / (2 * Math.PI * tau), gain = 1 / Math.hypot(1, p.fin / fc), residual = Math.exp(-p.measure / tau), end = Math.max(6 * tau, p.measure * 1.1);
    return {
      values: { tau, fc, gain, residual }, metrics: [['时间常数', `${f(tau, 3)} μs`], ['−3 dB 带宽', `${f(fc)} kHz`], ['输入频点增益', `${f(db(gain))} dB`], ['观测残差', `${f(residual * 100, 3)} %`]],
      summary: `DC 时电容开路，Vout = Vin；AC 在偏置附近线性化；瞬态显示 ${p.amplitude} V 阶跃。观测时刻 ${p.measure} μs 的输出为 ${f(p.amplitude * (1 - residual), 4)} V。`, warnings: [],
      views: [
        { id: 'step', label: '瞬态 / 建立', x: '时间 / μs', y: '电压 / V', series: [s('输入阶跃', [{ x: 0, y: p.amplitude }, { x: end, y: p.amplitude }], grey, true), s('RC 输出', seq(401, 0, end, t => p.amplitude * -Math.expm1(-t / tau)), orange)], note: '初始电容电压为 0 V；观测残差相对于阶跃幅度。' },
        { id: 'gain', label: 'AC 幅度', x: '频率 / Hz（对数）', y: '增益 / dB', logX: true, xDomain: [1, 8], series: [s('RC 低通', seq(301, 1, 8, x => -10 * Math.log10(1 + (10 ** x / (fc * 1e3)) ** 2)))], note: 'AC 输入设为 1 V 是归一化计算；本线性 RC 电路的 AC 与大信号增益相同。' },
        { id: 'phase', label: 'AC 相位', x: '频率 / Hz（对数）', y: '相位 / °', logX: true, series: [s('RC 相位', seq(301, 1, 8, x => -Math.atan(10 ** x / (fc * 1e3)) * 180 / Math.PI))], note: '−3 dB 频率处相位为 −45°，高频趋近 −90°。' },
      ], checks: [check('输入频点幅度 ≥ 0.9 V/V', gain >= .9, f(gain, 4)), check('观测时刻残差 ≤ 0.5%', residual <= .005, `${f(residual * 100, 3)} %`), check('观测时刻 ≤ 10 μs', p.measure <= 10, `${p.measure} μs`)],
    };
  }
  if (id === 'device') {
    const ov = p.vgs - .45, current = deviceCurrent(p.vgs, p.vds, p.width, p.lambda), beta = 200e-6 * p.width;
    const gm = ov <= 0 ? 0 : beta * Math.min(ov, p.vds) * (1 + p.lambda * p.vds);
    const gds = ov <= 0 ? 0 : p.vds >= ov ? .5 * beta * ov ** 2 * p.lambda : beta * ((ov - p.vds) * (1 + p.lambda * p.vds) + (ov * p.vds - p.vds ** 2 / 2) * p.lambda);
    const efficiency = current > 0 ? gm / current : 0, region = ov <= 0 ? '截止区' : p.vds >= ov ? '饱和区' : '三极管区';
    return {
      values: { current, gm, gds, efficiency, ov }, metrics: [['工作区', region], ['漏极电流', `${f(current * 1e6)} μA`], ['跨导', `${f(gm * 1e6)} μS`], ['gm / ID', current > 0 ? `${f(efficiency)} V⁻¹` : '未定义']],
      summary: `L = 1 μm，VTH = 0.45 V，KP = 200 μA/V²。当前 ro = ${gds > 0 ? `${f(1 / gds / 1000)} kΩ` : '∞'}。gm、gds 是固定另一端电压时的局部导数；这与共源级负载线增益不同。`, warnings: ov <= 0 ? ['截止模型将 ID 设为零，不能用 gm/ID 判断弱反型效率；本单元没有亚阈值模型。'] : [],
      views: [
        { id: 'iv', label: '输出特性', x: 'VDS / V', y: 'ID / μA', series: [-.1, 0, .1].map((d, i) => s(`VGS = ${f(p.vgs + d)} V`, seq(301, 0, 1.8, v => deviceCurrent(p.vgs + d, v, p.width, p.lambda) * 1e6), [grey, orange, green][i])), note: '拐点 VDS = VGS − VTH；λ 使饱和区仍有有限斜率。' },
        { id: 'transfer', label: '栅压扫描', x: 'VGS / V', y: 'ID / μA', series: [s('固定当前 VDS', seq(301, .2, 1.2, v => deviceCurrent(v, p.vds, p.width, p.lambda) * 1e6), orange)], note: '保持 VDS 不变扫描 VGS；不要把它当成带 RD 的放大器传输曲线。' },
        { id: 'efficiency', label: 'gm / ID', x: 'VGS / V', y: 'gm / ID · V⁻¹', series: [s('强反型近似', seq(251, .5, 1.2, v => { const o = v - .45; return beta * Math.min(o, p.vds) * (1 + p.lambda * p.vds) / deviceCurrent(v, p.vds, p.width, p.lambda); }))], note: '仅绘制 VGS ≥ 0.5 V。长沟道平方律在阈值附近失效，不能将 2/Vov 的发散当成真实器件性能。' },
      ], checks: [check('工作在饱和区', region === '饱和区', region), check('漏极电流 20～100 μA', current >= 20e-6 && current <= 100e-6, `${f(current * 1e6)} μA`), check('gm/ID ≥ 10 V⁻¹', efficiency >= 10 && current > 0, `${f(efficiency)} V⁻¹`)],
    };
  }
  if (id === 'bias') {
    const tail = p.tail * 1e-6, vd = p.vdiff * 1e-3, [i1, i2] = pairCurrents(vd, tail, p.ov), gm = tail / p.ov;
    let lo = -Math.SQRT2 * p.ov, hi = -lo;
    for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2, [a, b] = pairCurrents(mid, tail, p.ov); if (a * (1 + p.mismatch / 100) > b) hi = mid; else lo = mid; }
    const offset = (lo + hi) / 2, source = p.vcm - .45 - Math.sqrt(Math.max(0, p.ov ** 2 - vd ** 2 / 4)), headroom = source - .15, power = 1.8 * tail;
    return {
      values: { i1, i2, gm, offset, headroom, power }, metrics: [['左支路 I₁', `${f(i1 * 1e6)} μA`], ['右支路 I₂', `${f(i2 * 1e6)} μA`], ['平衡输入修正', `${f(offset * 1e3, 3)} mV`], ['尾管余量', `${f(headroom, 3)} V`]],
      summary: `差分对使用理想尾电流、平方律及饱和假设。平衡时每管 gm = ${f(gm * 1e6)} μS；镜像电流为 (1+δ)I₁。失调指令 (1+δ)I₁−I₂ = 0 所需的差分输入，符号按左输入减右输入。尾支路功耗为 ${f(power * 1e6)} μW。`,
      warnings: headroom < 0 ? ['尾管剩余电压不足。此时理想尾电流与曲线的饱和假设不成立，不能把显示电流当成真实偏置结果。'] : [],
      views: [
        { id: 'pair', label: '差分电流转向', x: '差分输入 / mV', y: '电流 / μA', series: [s('I₁', seq(401, -600, 600, v => pairCurrents(v / 1000, tail, p.ov)[0] * 1e6)), s('I₂', seq(401, -600, 600, v => pairCurrents(v / 1000, tail, p.ov)[1] * 1e6), orange)], note: 'I₁+I₂ = Itail；|Vd| ≥ √2 Vov 时，理想模型中一支路截止。' },
        { id: 'mirror', label: '镜像差分输出', x: '差分输入 / mV', y: '输出电流 / μA', series: [s('(1+δ)I₁ − I₂', seq(301, -100, 100, v => { const [a, b] = pairCurrents(v / 1000, tail, p.ov); return (a * (1 + p.mismatch / 100) - b) * 1e6; }), orange)], note: '零交点偏离原点就是本模型的输入参考失调；未包含随机阈值失配或有限 ro。' },
      ], checks: [check('尾管饱和余量 ≥ 0 V', headroom >= 0, `${f(headroom, 3)} V`), check('输入参考失调绝对值 ≤ 1 mV', Math.abs(offset) <= .001, `${f(offset * 1e3, 3)} mV`), check('尾支路功耗 ≤ 180 μW', power <= 180e-6, `${f(power * 1e6)} μW`)],
    };
  }
  if (id === 'noise') {
    const n = noiseBudget(p), a = p.amplitude / 1000;
    return {
      values: { ...n }, metrics: [['输入积分噪声', `${f(n.inputRms * 1e6, 3)} μV`], ['输出积分噪声', `${f(n.outputRms * 1e6, 3)} μV`], ['三次谐波 THD', `${f(n.thd)} dB`], ['模型 SNDR', `${f(n.sndr)} dB`]],
      summary: '输入噪声积分范围为 10 Hz 至 B；只含白噪声和 1/f 项。非线性 y = G(x − a₃x³)；SNDR 用解析基波、三次谐波和积分噪声合成，未运行随机瞬态 FFT。', warnings: p.cubic * a * a > .3 ? ['三阶项已较大；弱非线性近似的物理适用性降低。曲线仍严格按给定多项式计算。'] : [],
      views: [
        { id: 'density', label: '输入噪声密度', x: '频率 / Hz（对数）', y: '噪声 / nV/√Hz', logX: true, series: [s('白噪声 + 1/f', seq(301, 1, Math.log10(p.bw * 1000), x => p.en * Math.sqrt(1 + p.corner / 10 ** x))), s('白噪声基线', [{ x: 1, y: p.en }, { x: Math.log10(p.bw * 1000), y: p.en }], grey, true)], note: '功率谱密度相加后开平方；不能把两个幅度谱直接相加。' },
        { id: 'wave', label: '非线性波形', x: '时间 / ms', y: '输出 / V', series: [s('线性输出', seq(401, 0, 2, t => p.gain * a * Math.sin(2 * Math.PI * t)), grey, true), s('含三阶项', seq(401, 0, 2, t => { const x = a * Math.sin(2 * Math.PI * t); return p.gain * (x - p.cubic * x ** 3); }), orange)], note: '1 kHz 正弦；图中未叠加随机噪声，便于分辨波形压缩。' },
        { id: 'harmonics', label: '谐波对比', x: '频率 / kHz', y: '相对基波 / dBc', xDomain: [0, 4], yDomain: [-120, 5], series: [s('基波', [{ x: 1, y: 0 }]), s('三次谐波', [{ x: 3, y: Math.max(-120, n.thd) }], orange)], note: `1 kHz 输入的解析谐波幅度比；不是随机瞬态 FFT。三次谐波 ${Number.isFinite(n.thd) ? f(n.thd) + ' dBc' : '为零'}；低于 −120 dBc 时画在显示底限。不含噪声底，图中点表示离散谱线。` },
        { id: 'transfer', label: '静态非线性', x: '输入 / mV', y: '输出 / V', series: [s('线性', seq(301, -100, 100, x => p.gain * x / 1000), grey, true), s('三阶多项式', seq(301, -100, 100, x => p.gain * (x / 1000 - p.cubic * (x / 1000) ** 3)), orange)], note: '提高 G 同时放大信号与输入参考噪声，本模型的 THD / SNDR 不因 G 单独变化。' },
      ], checks: [check('积分上限 ≥ 100 kHz', p.bw >= 100, `${p.bw} kHz`), check('输入幅度 ≥ 10 mV', p.amplitude >= 10, `${p.amplitude} mV`), check('SNDR ≥ 60 dB', n.sndr >= 60, `${f(n.sndr)} dB`)],
    };
  }
  if (id === 'sampling') {
    const a = sampleParameters(p), end = 8 * a.period;
    const vin = (t: number) => .5 + .45 * Math.cos(2 * Math.PI * p.fin * t / 1000);
    let held = .5;
    const sampled = Array.from({ length: 9 }, (_, i) => { const x = i * a.period; held += (vin(x) - held) * (1 - a.alpha); return { x, y: held }; });
    const hold = sampled.flatMap((point, i) => i ? [{ x: point.x, y: sampled[i - 1].y }, point] : [point]);
    const count = Math.min(10001, Math.max(601, Math.ceil(12 * p.fin * end / 1000)));
    return {
      values: { ...a }, metrics: [['折叠后频率', `${f(a.alias)} kHz`], ['采集时间', `${f(a.acq, 3)} μs`], ['满幅阶跃残差', `${f(a.errorLsb, 3)} LSB`], ['kT/C 噪声', `${f(a.noise * 1e6)} μV rms`]],
      summary: `Ts = ${f(a.period, 3)} μs，RC = ${f(a.tau, 3)} μs，目标 ${p.bits} 位、1 V 满量程。采样点以采集窗口内输入冻结的 RC 近似求解。开关电容电荷转移另用 Cf = 100 pF 的理想积分器说明，单次增量 ΔVout = −(Cs/Cf)Vin。`, warnings: p.fin >= p.fs / 2 ? ['输入已达到或超过第一奈奎斯特区。折叠后的低频波形不能证明原模拟输入是低频，采样前必须限制带宽。'] : [],
      views: [
        { id: 'samples', label: '采样 / 混叠', x: '时间 / μs', y: '电压 / V', yDomain: [0, 1], series: [s('模拟输入', seq(count, 0, end, vin)), s('理想混叠候选', seq(601, 0, end, t => .5 + .45 * Math.cos(2 * Math.PI * a.alias * t / 1000)), grey, true), s('RC 采样保持', hold, orange)], note: '余弦输入使原频率与折叠频率在理想采样时刻完全一致。琥珀色含有限建立；未模拟孔径内连续输入变化。' },
        { id: 'settling', label: '采集建立', x: '时间 / μs', y: '归一化电压', series: [s('1 V 满幅阶跃', [{ x: 0, y: 1 }, { x: a.acq, y: 1 }], grey, true), s('采样电容', seq(401, 0, a.acq, t => -Math.expm1(-t / a.tau)), orange)], note: '初始 0 V；关断时残差 exp(−tacq/RC)。半 LSB 是确定性建立约束。' },
        { id: 'thermal', label: '电容与噪声', x: '电容 / pF', y: '噪声 / μV rms', series: [s('300 K · √(kT/C)', seq(301, 1, 1000, c => Math.sqrt(kBoltzmann * temperature / (c * 1e-12)) * 1e6))], note: '充分建立的单端采样电容热噪声；同一个开关电阻的热噪声不能再重复加入预算。' },
      ], checks: [check('输入处于第一奈奎斯特区', p.fin < p.fs / 2, `${p.fin} / ${p.fs / 2} kHz`), check('满幅建立残差 ≤ 0.5 LSB', a.errorLsb <= .5, `${f(a.errorLsb, 3)} LSB`), check('kT/C 噪声 ≤ 0.25 LSB rms', a.noise <= .25 * a.lsb, `${f(a.noise / a.lsb, 3)} LSB`)],
    };
  }
  if (id === 'comparator') {
    const effective = (p.vdiff + p.offset) / 1000, seed = 10 * effective;
    const delay = Math.abs(seed) > 0 ? 1 + p.tau * Math.max(0, Math.log(.5 / Math.abs(seed))) : Infinity;
    const tauRef = p.rref * p.cref * .001, peak = p.charge / p.cref, droop = peak * Math.exp(-p.deadline / tauRef);
    const decided = delay <= p.deadline, correct = decided && Math.sign(effective) === Math.sign(p.vdiff) && p.vdiff !== 0;
    const decision = decided ? effective > 0 ? '1' : '0' : '未决';
    return {
      values: { effective, delay, tauRef, peak, droop, correct: Number(correct) }, metrics: [['有效差分输入', `${f(effective * 1000)} mV`], ['预计判决时间', Number.isFinite(delay) ? `${f(delay)} ns` : '∞'], ['时限内输出', decision], ['参考残差', `${f(droop, 3)} mV`]],
      summary: '先用固定 10 倍前放与 1 ns 前放时间产生再生种子，再按指数增长至 ±0.5 V 差分阈值。失调按 ΔVin + Vos 定义。参考源独立采用抽取电荷后的 Rref-Cref 恢复模型，未把残差注入此次比较。',
      warnings: !decided ? ['判决时限内未到达逻辑阈值；有效输入为零时，理想无噪声模型保持亚稳，不能强行输出 0 或 1。'] : !correct ? ['失调改变了有效差分输入的符号。锁存器即使快速完成再生，也可能作出错误判决。'] : [],
      views: [
        { id: 'regeneration', label: '再生与时限', x: '时间 / ns', y: '输出差分 / V', yDomain: [-.6, .6], series: [s('逻辑正阈值', [{ x: 0, y: .5 }, { x: p.deadline, y: .5 }], grey, true), s('逻辑负阈值', [{ x: 0, y: -.5 }, { x: p.deadline, y: -.5 }], grey, true), s('再生输出', seq(401, 0, p.deadline, t => t < 1 ? seed * t : Math.max(-.5, Math.min(.5, seed * Math.exp(Math.min(100, (t - 1) / p.tau))))), orange)], note: '限幅表示达到判决阈值；不代表 MOS 轨到轨输出、复位或实际 StrongARM 的全部动态。' },
        { id: 'reference', label: '参考恢复', x: '时间 / ns', y: '参考压降 / mV', series: [s('ΔQ/Cref · exp(−t/RC)', seq(401, 0, Math.max(5 * tauRef, p.deadline), t => peak * Math.exp(-t / tauRef)), orange)], note: '初始压降 ΔQ/Cref；加大 Cref 降低初始幅度，也改变恢复时间常数。未包含参考缓冲器环路与电容 ESR。' },
        { id: 'delay', label: '输入与速度', x: '有效差分幅度 / mV', y: '判决时间 / ns', series: [s('同一 τ 的判决曲线', seq(301, .001, 5, v => 1 + p.tau * Math.max(0, Math.log(.5 / (10 * v / 1000)))))], note: '越接近零差分，确定性再生时间越长；真实电路中还需考虑输入参考噪声与亚稳概率。' },
      ], checks: [check('正输入至少 1 mV', p.vdiff >= 1, `${p.vdiff} mV`), check('时限 ≤ 10 ns 且判决正确', correct && p.deadline <= 10, `${decision} · ${p.deadline} ns`), check('参考残差 ≤ 0.5 LSB（10 位）', droop / 1000 <= .5 / 1024, `${f(droop, 3)} mV`)],
    };
  }
  if (id === 'dac') {
    const d = dacReference(p);
    const codes = [...new Set([0, 63, 64, 126, 127, 128, 129, 191, 192, 255, p.code])].sort((a, b) => a - b);
    return {
      values: { output: d.outputs[p.code], endpointLsb: d.endpointLsb, maxInl: d.maxInl, maxDnl: d.maxDnl, nonPositive: d.nonPositive }, weights: d.weights,
      metrics: [['当前 DAC 输出', `${f(d.outputs[p.code], 5)} V`], ['最大 |DNL|', `${f(d.maxDnl, 3)} LSB`], ['最大 |INL|', `${f(d.maxInl, 3)} LSB`], ['非正步长数', String(d.nonPositive)]],
      summary: `8 位电容组权重与 1 单位 dummy，VREF = 1 V。失配固定种子 ${p.seed}，MSB 单独修调。DNL/INL 使用端点线的实际 LSB = ${f(d.endpointLsb * 1000, 5)} mV，去掉端点增益误差；当前码 ${p.code.toString(2).padStart(8, '0')}。`, warnings: d.nonPositive ? ['DAC 出现非正步长，未保持严格单调。DAC 非单调与 ADC 缺码是不同指标，不能直接把这里的计数称为 ADC 缺码数。'] : [],
      views: [
        { id: 'transfer', label: 'DAC 传输', x: '输入码', y: '输出 / V', series: [s('理想 D/256', seq(256, 0, 255, code => code / 256), grey, true), s('实际电容组', d.outputs.map((y, x) => ({ x, y })), orange)], note: '曲线连线便于看趋势，实际 DAC 输出只有 256 个离散电平。' },
        { id: 'dnl', label: 'DNL / 单调性', x: '步长起始码', y: 'DNL / LSB', series: [s('端点 DNL', d.dnl.map((y, x) => ({ x, y })), orange), s('非正步长边界', [{ x: 0, y: -1 }, { x: 254, y: -1 }], grey, true)], note: 'DNL[k] = (V[k+1]−V[k])/LSBendpoint−1；特别检查 127→128 的大进位。' },
        { id: 'inl', label: 'INL / 修调', x: '输入码', y: 'INL / LSB', series: [s('端点 INL', d.inl.map((y, x) => ({ x, y })))], note: 'INL[k] = (V[k]−V[0])/LSBendpoint−k；两端为零。MSB 修调不能消除全部低位组误差。' },
      ], table: { columns: ['码', '实际 / V', 'INL / LSB', '到下一码 DNL'], rows: codes.map(k => [String(k), f(d.outputs[k], 6), f(d.inl[k], 4), k === 255 ? '—' : f(d.dnl[k], 4)]) },
      checks: [check('组失配 σ ≥ 0.2%', p.mismatch >= .2, `${p.mismatch}%`), check('最大 |DNL| ≤ 0.5 LSB', d.maxDnl <= .5, `${f(d.maxDnl, 3)} LSB`), check('最大 |INL| ≤ 0.5 LSB', d.maxInl <= .5, `${f(d.maxInl, 3)} LSB`), check('保持严格单调', d.nonPositive === 0, `${d.nonPositive} 个非正步长`)],
    };
  }
  if (id === 'architectures') {
    const rows = architectureRows(p), chosen = rows[p.arch];
    return {
      values: { comparators: chosen.comparators, latency: chosen.latency, capacity: chosen.capacity, energy: chosen.energy, pass: Number(chosen.pass) }, archRows: rows,
      metrics: [['比较器数量', String(chosen.comparators)], ['转换延迟', `${f(chosen.latency, 3)} μs`], ['吞吐上限', `${f(chosen.capacity)} kS/s`], ['假设能量', `${f(chosen.energy)} pJ/次`]],
      summary: `所选 ${chosen.name}：${chosen.pass ? '满足当前三个约束' : '至少一个约束未满足'}。Flash 允许两拍延迟；SAR 需要 N+2 拍；Pipeline 每级 2 位、每拍输出一个样本。图表是明确时钟假设下的架构模型，不是器件选型数据。`, warnings: [],
      views: [
        { id: 'resources', label: '分辨率与资源', x: '分辨率 / bit', y: '比较器数量（log₁₀）', series: [0, 1, 2].map((arch, i) => s(['Flash', 'SAR', 'Pipeline'][i], seq(13, 4, 16, bits => Math.log10(architectureRows({ ...p, bits })[arch].comparators)), [green, orange, blue][i])), note: '纵轴为数量的 log₁₀；Flash 的 2ᴺ−1 比较器随位数指数增长。Pipeline 未加入冗余位、校准或末级特殊优化。' },
        { id: 'rate', label: '分辨率与吞吐', x: '分辨率 / bit', y: '吞吐上限 / kS/s', series: [0, 1, 2].map((arch, i) => s(['Flash', 'SAR', 'Pipeline'][i], seq(13, 4, 16, bits => architectureRows({ ...p, bits })[arch].capacity), [green, orange, blue][i], i === 2)), note: '同一 fclk。Pipeline 的吞吐与延迟不同：流水线充满后每拍输出，单个样本仍需经历多级。' },
      ], table: { columns: ['架构', '比较器', '延迟 / μs', '吞吐 / kS/s', '假设 pJ/次', '约束'], rows: rows.map(r => [r.name, String(r.comparators), f(r.latency, 3), f(r.capacity), f(r.energy), r.pass ? '满足' : '未满足']) },
      checks: [check('比较器数量在预算内', chosen.comparators <= p.budget, `${chosen.comparators} / ${p.budget}`), check('吞吐达到目标', chosen.capacity >= p.rate, `${f(chosen.capacity)} / ${p.rate} kS/s`), check('延迟不超过上限', chosen.latency <= p.latency, `${f(chosen.latency, 3)} / ${p.latency} μs`)],
    };
  }
  const d = firstOrderDelta(p.amplitude, p.dc, p.osr), chain = acquisitionChain(p), stable = Math.abs(p.dc) + p.amplitude < 1;
  const spectrum = d.power.slice(1).map((v, i) => ({ x: Math.log10((i + 1) / 8192), y: Math.max(-140, 10 * Math.log10(Math.max(v, 1e-30) / .5)) }));
  return {
    values: { reduction: d.reduction, dsSndr: d.sndr, mean: d.mean, shaped: d.shaped, white: d.white, chainSndr: chain.sndr, estimated: chain.estimated, enob: chain.enob, errorLsb: chain.errorLsb, rms: chain.rms, stable: Number(stable) },
    metrics: [['线性 NTF 带内改善', `${f(d.reduction)} dB`], ['ΔΣ 实测带内 SNDR', `${f(d.sndr)} dB`], ['12 位链估算 ENOB', `${f(chain.enob)} bit`], ['采集阶跃残差', `${f(chain.errorLsb, 3)} LSB`]],
    summary: `一阶 1 位 ΔΣ，反馈电平 ±1 V，8192 点相干测试、基波 bin 5，带宽 fs/(2·OSR)。另一个综合实验是独立的 12 位理想 SAR 采集链：100 kS/s、1024 点、bin 7。其实际 FFT SNDR 为 ${f(chain.sndr)} dB；预算估算为 ${f(chain.estimated)} dB。`,
    warnings: stable ? [] : ['ΔΣ 输入包络达到或超出反馈范围。积分器可能累积过载；此时线性白量化误差的 NTF 估算不适用。'],
    views: [
      { id: 'bitstream', label: 'ΔΣ 码流', x: '调制时钟序号', y: '归一化电压', series: [s('输入', d.input.slice(0, 256).map((y, x) => ({ x, y }))), s('1 位输出', d.output.slice(0, 256).flatMap((y, x, all) => x ? [{ x, y: all[x - 1] }, { x, y }] : [{ x, y }]), orange)], note: '按 s[n]=s[n−1]+x[n]−y[n−1]、y[n]=sign(s[n]) 逐拍执行；先丢弃 1024 点启动段。' },
      { id: 'spectrum', label: 'ΔΣ 频谱', x: '频率 / fs（对数）', y: '功率 / dBFS', logX: true, series: [s('真实 1 位循环输出 FFT', spectrum, orange)], note: `矩形窗，去 DC；带内上限 = ${(1 / (2 * p.osr)).toFixed(5)} fs。实际量化误差有相关性和空闲音，实测 SNDR 不保证严格每倍 OSR 提升 9 dB。` },
      { id: 'ntf', label: 'NTF 与平均', x: '频率 / fs（对数）', y: 'NTF 幅度 / dB', logX: true, series: [s('一阶 1−z⁻¹', seq(301, -4, Math.log10(.5), x => db(2 * Math.sin(Math.PI * 10 ** x)))), s('未整形', [{ x: -4, y: 0 }, { x: Math.log10(.5), y: 0 }], grey, true)], note: `方框平均后前 8 个值：${d.decimated.slice(0, 8).map(x => f(x, 3)).join('，')}。这是简易 sinc¹ 抽取，不保证充分抑制带外量化噪声。` },
      { id: 'chain', label: '采集链波形', x: '时间 / μs', y: '电压 / V', series: [s('模拟输入', chain.input.slice(0, 300)), s('12 位数字重构', chain.output.slice(0, 300), orange)], note: '输入在采集窗口冻结的 RC 递推，加独立输入参考高斯噪声，再进行 12 位理想量化；输出按码中心重构。' },
      { id: 'chainfft', label: '采集链频谱', x: '频率 / kHz', y: '功率 / dBFS', series: [s('采集链 FFT', chain.power.slice(1).map((v, i) => ({ x: (i + 1) * 100 / 1024, y: Math.max(-140, 10 * Math.log10(Math.max(v, 1e-30) / .125)) })), orange)], note: 'fs=100 kS/s，N=1024，0.5+0.49sin(2π·7n/N) V；固定噪声种子 9031。所有非 DC、非基波功率计入噪声与失真。' },
    ], table: { columns: ['12 位采集链误差项', '输入参考 μV rms', '预算口径'], rows: ['前端噪声', '采样热噪声', '比较器噪声', '参考噪声等效', '理想量化噪声'].map((name, i) => [name, f(chain.sources[i] * 1e6, 3), ['当前参数', '√(kT/C)，不重复加开关热噪声', '固定 50 μV', '固定 30 μV，独立输入等效', 'LSB/√12'][i]]).concat([['随机项 RSS', f(chain.rms * 1e6, 3), '仅合成互不相关随机项'], ['确定性建立残差', `${f(chain.errorLsb, 3)} LSB`, '满幅阶跃边界，单独检查']]) },
    checks: [check('OSR ≥ 64', p.osr >= 64, String(p.osr)), check('ΔΣ 输入保留至少 15% 余量', Math.abs(p.dc) + p.amplitude <= .85, `${f(Math.abs(p.dc) + p.amplitude)} V`), check('12 位采集残差 ≤ 0.5 LSB', chain.errorLsb <= .5, `${f(chain.errorLsb, 3)} LSB`), check('随机预算 ENOB ≥ 11 bit', chain.enob >= 11, `${f(chain.enob)} bit`)],
  };
}
export function extraChallenge(id: ExtraLessonId, p: Params) { const checks = extraModel(id, p).checks; return { checks, pass: checks.every(c => c.pass) }; }
