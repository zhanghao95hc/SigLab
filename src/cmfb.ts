export type CmfbConfig = { csPf: number; holdPf: number; parasiticPf: number; mismatchPct: number; cmStepMv: number; diffMv: number; gain: number; tauCycles: number; deadPct: number; ronOhm: number; fsKHz: number; chargeFc: number; cmrefV: number };
export const cmfbLectureUrl = 'https://www.eecis.udel.edu/~vsaxena/courses/ece697A/s10/Lecture%20Notes/Switched%20Capacitor%20Design/Switched%20Capacitor%20Circuits%201.pdf';
export const cmfbDefaults: CmfbConfig = { csPf: 1, holdPf: 4, parasiticPf: 0, mismatchPct: 0, cmStepMv: 150, diffMv: 400, gain: 8, tauCycles: 2, deadPct: 5, ronOhm: 1000, fsKHz: 1000, chargeFc: 0, cmrefV: .9 };
export const cmfbRanges: Record<keyof CmfbConfig, [number, number]> = { csPf: [.1, 5], holdPf: [.2, 20], parasiticPf: [0, 5], mismatchPct: [-10, 10], cmStepMv: [-300, 300], diffMv: [0, 600], gain: [.1, 40], tauCycles: [.05, 5], deadPct: [1, 20], ronOhm: [100, 100000], fsKHz: [100, 5000], chargeFc: [-10, 10], cmrefV: [.5, 1.3] };
export const cmfbCycles = 32, cmfbBias = .65;
export function validateCmfb(input: unknown): CmfbConfig {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('SC-CMFB 参数格式无效');
  if (Object.keys(input).some(k => !Object.hasOwn(cmfbRanges, k))) throw new Error('SC-CMFB 存在未知参数');
  const out = { ...cmfbDefaults };
  for (const [key, value] of Object.entries(input)) {
    const [lo, hi] = cmfbRanges[key as keyof CmfbConfig];
    if (typeof value !== 'number' || !Number.isFinite(value) || value < lo || value > hi) throw new Error('SC-CMFB 参数 ' + key + ' 超出范围');
    out[key as keyof CmfbConfig] = value;
  }
  const max = out.cmrefV + out.cmStepMv / 1000 + out.diffMv / 2000, min = out.cmrefV + out.cmStepMv / 1000 - out.diffMv / 2000;
  if (max > 1.7 + 1e-12 || min < .1 - 1e-12) throw new Error('固定输出激励必须保持在 0.1–1.7 V 内；请降低共模阶跃或差模幅度。');
  return out;
}
export function cmfbParameters(c: CmfbConfig) {
  const cp = c.csPf * (1 + c.mismatchPct / 100), cn = c.csPf * (1 - c.mismatchPct / 100), held = c.holdPf + c.parasiticPf;
  const alpha = (cp + cn) / (cp + cn + held), rho = Math.exp(-1 / c.tauCycles), kick = c.chargeFc * .001 / held;
  const trace = rho + 1 - alpha - (1 - rho) * c.gain * alpha, det = rho * (1 - alpha), disc = trace * trace - 4 * det;
  const poles = disc >= 0 ? [{ re: (trace + Math.sqrt(disc)) / 2, im: 0 }, { re: (trace - Math.sqrt(disc)) / 2, im: 0 }] : [{ re: trace / 2, im: Math.sqrt(-disc) / 2 }, { re: trace / 2, im: -Math.sqrt(-disc) / 2 }];
  const radius = Math.max(...poles.map(p => Math.hypot(p.re, p.im)));
  const period = 1 / (c.fsKHz * 1000), dead = period * c.deadPct / 100;
  return { cp, cn, held, alpha, rho, kick, trace, det, poles, radius, period, dead, phaseTime: period / 2 - dead, steadyError: (c.cmStepMv / 1000 - c.gain * kick / alpha) / (1 + c.gain) };
}
export const cmfbDiff = (c: CmfbConfig, cycle: number) => c.diffMv / 1000 * Math.cos(2 * Math.PI * cycle / 8);
export function cmfbSense(c: CmfbConfig, u: number, e: number, vd: number) {
  const { alpha, kick } = cmfbParameters(c);
  return (1 - alpha) * u + alpha * (e + c.mismatchPct / 100 * vd / 2) + kick;
}
export type CmfbPoint = { cycle: number; u: number; e: number; vd: number; vcm: number; vp: number; vn: number; fb: number; clipped: boolean };
export function cmfbBehavior(c: CmfbConfig): CmfbPoint[] {
  const { rho } = cmfbParameters(c); let e = c.cmStepMv / 1000, u = 0;
  const rows: CmfbPoint[] = [{ cycle: 0, u, e, vd: cmfbDiff(c, 0), vcm: c.cmrefV + e, vp: c.cmrefV + e + cmfbDiff(c, 0) / 2, vn: c.cmrefV + e - cmfbDiff(c, 0) / 2, fb: cmfbBias, clipped: false }];
  for (let n = 0; n < cmfbCycles; n++) {
    const vd = cmfbDiff(c, n); u = cmfbSense(c, u, e, vd);
    const candidate = rho * e + (1 - rho) * (c.cmStepMv / 1000 - c.gain * u);
    const lo = .1 + Math.abs(vd) / 2 - c.cmrefV, hi = 1.7 - Math.abs(vd) / 2 - c.cmrefV;
    e = Math.max(lo, Math.min(hi, candidate));
    rows.push({ cycle: n + 1, u, e, vd, vcm: c.cmrefV + e, vp: c.cmrefV + e + vd / 2, vn: c.cmrefV + e - vd / 2, fb: cmfbBias + u, clipped: Math.abs(e - candidate) > 1e-12 });
  }
  return rows;
}
export function cmfbSensorSamples(c: CmfbConfig) {
  let u = 0;
  return Array.from({ length: cmfbCycles }, (_, n) => { const vd = cmfbDiff(c, n); u = cmfbSense(c, u, c.cmStepMv / 1000, vd); return { cycle: n + 1, fb: cmfbBias + u, vd }; });
}
export type CmfbSpiceResult = { measurementWaveform?:number[][]; version: 1; config: CmfbConfig; at: string; engine: string; scope: string; samples: { cycle: number; fb: number; ideal: number }[]; waveform: number[][]; waveformColumns: string[]; waveformNote: string; maxChargeErrorMv: number; maxRefinementMv: number; maxStepNs: number; log: string; netlist: string };
