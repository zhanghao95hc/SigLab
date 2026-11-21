export { fftPower } from './fft.ts';
import { analyzeSpectrum } from './spectralAnalysis.ts';
import { opampModel } from './opamp.ts';
import { extraDefaults, extraRanges, integerParams } from './courseSchema.ts';
import { sramDefaults, sramRanges } from './sramSchema.ts';
import { digitalDefaults, digitalRanges } from './digitalSchema.ts';
import type { LessonId, BaseLessonId } from './courseSchema.ts';
export { opampModel } from './opamp.ts';
export type { LessonId, BaseLessonId, ExtraLessonId } from './courseSchema.ts';
export type Params = Record<string, number>;
export type Point = { x: number; y: number };
export const defaults: Record<LessonId, Params> = {
  ...extraDefaults,
  sram: { ...sramDefaults },
  digital: { ...digitalDefaults },
  mos: { vgs: 0.65, rd: 10, width: 20, cl: 1, amplitude: 10 },
  opamp: { cc: 2, cl: 10, mode: 0, gmb: .5 },
  sar: { vin: 0.63, offset: 0, mismatch: 0, noise: 0, fin: 7 },
};
export const ranges: Record<LessonId, Record<string, [number, number]>> = {
  ...extraRanges,
  sram: sramRanges,
  digital: digitalRanges,
  mos: { vgs: [0.2, 1.2], rd: [1, 30], width: [2, 60], cl: [0.2, 10], amplitude: [1, 100] },
  opamp: { cc: [0.2, 12], cl: [1, 50], mode: [0, 1], gmb: [.005, 2] },
  sar: { vin: [0, 1], offset: [-10, 10], mismatch: [0, 2], noise: [0, 3], fin: [1, 127] },
};
export function validateParams(id: string, input: unknown): Params {
  if (!Object.hasOwn(ranges, id) || !input || typeof input !== 'object' || Array.isArray(input)) throw new Error('未知实验或参数格式');
  const schema = ranges[id as LessonId];
  const values = input as Params;
  if (Object.keys(values).some(k => !Object.hasOwn(schema, k))) throw new Error('存在未知参数');
  const out = { ...defaults[id as LessonId] };
  for (const [key, value] of Object.entries(values)) {
    const [lo, hi] = schema[key];
    if (typeof value !== 'number' || !Number.isFinite(value) || value < lo || value > hi) throw new Error(`参数 ${key} 超出范围`);
    out[key] = value;
  }
  if (id === 'sar') out.fin = Math.min(127, Math.max(1, Math.round(out.fin) | 1));
  if (id === 'opamp' && !Number.isInteger(out.mode)) throw new Error('补偿类型无效');
  for (const key of integerParams[id as LessonId] || []) if (!Number.isInteger(out[key])) throw new Error(`参数 ${key} 必须为整数`);
  return out;
}
const VDD = 1.8, VT = 0.45, KP = 200e-6, LAMBDA = 0.04;
export function drainCurrent(vgs: number, vds: number, width: number): number {
  const ov = vgs - VT, beta = KP * width;
  if (ov <= 0 || vds <= 0) return 0;
  return beta * (vds < ov ? ov * vds - vds * vds / 2 : ov * ov / 2) * (1 + LAMBDA * vds);
}
export function drainVoltage(vgs: number, rd: number, width: number): number {
  let lo = 0, hi = VDD;
  for (let i = 0; i < 64; i++) {
    const vd = (lo + hi) / 2;
    if ((VDD - vd) / (rd * 1000) > drainCurrent(vgs, vd, width)) lo = vd; else hi = vd;
  }
  return (lo + hi) / 2;
}
export function mosModel(p: Params) {
  const vd = drainVoltage(p.vgs, p.rd, p.width), id = (VDD - vd) / (p.rd * 1000), ov = p.vgs - VT;
  const region = ov <= 0 ? '截止区' : vd >= ov ? '饱和区' : '三极管区';
  const e = 1e-6;
  const gm = (drainCurrent(p.vgs + e, vd, p.width) - drainCurrent(p.vgs - e, vd, p.width)) / (2 * e);
  const gds = (drainCurrent(p.vgs, vd + e, p.width) - drainCurrent(p.vgs, Math.max(0, vd - e), p.width)) / (2 * e);
  const rout = 1 / (1 / (p.rd * 1000) + gds);
  const gain = -gm * rout, bandwidth = 1 / (2 * Math.PI * rout * p.cl * 1e-12);
  const sweep: Point[] = Array.from({ length: 201 }, (_, i) => ({ x: i * 1.2 / 200, y: drainVoltage(i * 1.2 / 200, p.rd, p.width) }));
  const input: Point[] = [], output: Point[] = [];
  let v = vd;
  const dt = 20e-6 / 600, alpha = 1 - Math.exp(-dt / (rout * p.cl * 1e-12));
  for (let i = 0; i <= 600; i++) {
    const t = i * dt, vin = p.vgs + p.amplitude * 1e-3 * Math.sin(2 * Math.PI * 100e3 * t);
    v += alpha * (drainVoltage(vin, p.rd, p.width) - v);
    input.push({ x: t * 1e6, y: (vin - p.vgs) * 1000 });
    output.push({ x: t * 1e6, y: (v - vd) * 1000 });
  }
  return { vd, id, ov, gm, rout, gain, bandwidth, region, sweep, input, output, power: VDD * id };
}
export function rng(seed: number) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return (s + .5) / 4294967296; }; }
export function gaussian(random: () => number) { return Math.sqrt(-2 * Math.log(random())) * Math.cos(2 * Math.PI * random()); }
export function dacWeights(mismatch: number): number[] {
  const random = rng(20261009);
  return Array.from({ length: 8 }, (_, i) => 2 ** (7 - i) * (1 + mismatch / 100 * gaussian(random)));
}
export function dacVoltage(code: number, weights: number[]): number {
  let c = 0;
  for (let i = 0; i < 8; i++) if (code & (1 << (7 - i))) c += weights[i];
  return c / (weights.reduce((a, b) => a + b, 0) + 1); // unit dummy capacitor
}
export type SarStep = { bit: number; trial: number; dac: number; residual: number; keep: boolean; code: number };
export function sarConvert(vin: number, offset: number, weights: number[]) {
  let code = 0;
  const steps: SarStep[] = [];
  for (let bit = 7; bit >= 0; bit--) {
    const trial = code | (1 << bit), dac = dacVoltage(trial, weights), keep = vin + offset >= dac;
    if (keep) code = trial;
    steps.push({ bit, trial, dac, residual: vin + offset - dac, keep, code });
  }
  return { code, steps };
}
export function sarModel(p: Params) {
  const weights = dacWeights(p.mismatch), conversion = sarConvert(p.vin, p.offset / 1000, weights);
  const n = 1024, fs = 100e3, bin = Math.min(127, Math.max(1, Math.round(p.fin) | 1)), random = rng(4718);
  const values: number[] = [], input: Point[] = [], output: Point[] = [];
  for (let i = 0; i < n; i++) {
    const v = .5 + .49 * Math.sin(2 * Math.PI * bin * i / n);
    const sample = v + p.noise / 1000 * gaussian(random);
    const code = sarConvert(sample, p.offset / 1000, weights).code;
    values.push(code / 256);
    if (i < 128) { input.push({ x: i / fs * 1e6, y: v }); output.push({ x: i / fs * 1e6, y: code / 256 }); }
  }
  const dynamic=analyzeSpectrum(values,{sampleRate:fs,fundamental:bin*fs/n,window:'rect',harmonics:5,bandwidth:fs/2,fullScalePeak:.5});
  const powers=dynamic.powers,sndr=dynamic.sndr??-Infinity,enob=dynamic.enob??-Infinity;
  const spectrum = powers.slice(1).map((v, i) => ({ x: (i + 1) * fs / n / 1000, y: Math.max(-120, 10 * Math.log10(Math.max(v, 1e-30) / .125)) })); // dBFS relative to full-scale sine power
  const transfer = Array.from({ length: 513 }, (_, i) => ({ x: i / 512, y: sarConvert(i / 512, p.offset / 1000, weights).code }));
  return { ...conversion, weights, sndr, enob, dynamic, samples:values, spectrum, transfer, input, output, bin, frequency: bin * fs / n, fs, lsb: 1 / 256 };
}
export function challenge(id: BaseLessonId, p: Params): { pass: boolean; checks: { label: string; pass: boolean; value: string }[] } {
  let checks;
  if (id === 'mos') {
    const m = mosModel(p);
    checks = [
      { label: 'M1 工作在饱和区', pass: m.region === '饱和区', value: m.region },
      { label: '小信号增益绝对值 ≥ 10 V/V', pass: Math.abs(m.gain) >= 10, value: `${Math.abs(m.gain).toFixed(2)} V/V` },
      { label: '输出工作点 ≥ 0.6 V', pass: m.vd >= .6, value: `${m.vd.toFixed(3)} V` },
      { label: '静态功耗 ≤ 200 μW', pass: m.power <= 200e-6, value: `${(m.power * 1e6).toFixed(1)} μW` },
    ];
  } else if (id === 'opamp') {
    const m = opampModel({ ...p, mode: 0 }), a = opampModel({ ...p, mode: 1 });
    checks = [
      { label: '负载 CL = 10 pF', pass: Math.abs(p.cl - 10) < .001, value: `${p.cl} pF` },
      { label: 'Miller 相位裕度 ≥ 60°', pass: m.pm >= 60 && m.stable, value: `${m.pm.toFixed(1)}°` },
      { label: 'Ahuja 相位裕度 ≥ 60°', pass: a.pm >= 60 && a.stable, value: `${a.pm.toFixed(1)}°` },
      { label: 'Miller 2% 建立时间 ≤ 10 μs', pass: m.settling !== null && m.settling <= 10, value: m.settling === null ? '> 50 μs' : `${m.settling.toFixed(2)} μs` },
      { label: 'Ahuja 2% 建立时间 ≤ 10 μs', pass: a.settling !== null && a.settling <= 10, value: a.settling === null ? '> 50 μs' : `${a.settling.toFixed(2)} μs` },
    ];
  } else {
    const m = sarModel(p);
    checks = [
      { label: '输入噪声 = 1 mV rms', pass: p.noise === 1, value: `${p.noise} mV rms` },
      { label: '比较器失调绝对值 ≤ 1 mV', pass: Math.abs(p.offset) <= 1, value: `${p.offset} mV` },
      { label: '电容权重失配 σ ≥ 0.2%', pass: p.mismatch >= .2, value: `${p.mismatch}%` },
      { label: 'SNDR ≥ 44 dB', pass: m.sndr >= 44, value: `${m.sndr.toFixed(2)} dB` },
    ];
  }
  return { pass: checks.every(c => c.pass), checks };
}
