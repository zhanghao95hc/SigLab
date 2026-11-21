export type MosStimulus = { baselineV: number; stepMv: number; riseNs: number };
export const defaultMosStimulus: MosStimulus = { baselineV: 1.65, stepMv: 10, riseNs: 1 };
export function validateMosStimulus(value: unknown): MosStimulus {
  if (value === undefined) return { ...defaultMosStimulus };
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('MOS 输入激励格式无效');
  const r = value as MosStimulus;
  if (Object.keys(r).some(k => !['baselineV', 'stepMv', 'riseNs'].includes(k)) || ![r.baselineV, r.stepMv, r.riseNs].every(Number.isFinite) || r.baselineV < .2 || r.baselineV > 3.1 || Math.abs(r.stepMv) < 1 || Math.abs(r.stepMv) > 1000 || r.riseNs < 1 || r.riseNs > 1000) throw new Error('输入基线须为 0.2–3.1 V，阶跃幅度 1–1000 mV，边沿时间 1–1000 ns');
  const end = r.baselineV + r.stepMv / 1000;
  if (end < .2 - 1e-12 || end > 3.1 + 1e-12) throw new Error('阶跃终点须在 0.2–3.1 V 内；请调整基线或幅度');
  return { baselineV: r.baselineV, stepMv: r.stepMv, riseNs: r.riseNs };
}
export function sameMosStimulus(a: MosStimulus | undefined, b: MosStimulus) {
  const s = a ?? defaultMosStimulus;
  return s.baselineV === b.baselineV && s.stepMv === b.stepMv && s.riseNs === b.riseNs;
}
export function stimulusText(value?: MosStimulus) {
  const s = value ?? defaultMosStimulus;
  return `Vin ${s.baselineV.toFixed(3)}→${(s.baselineV + s.stepMv / 1000).toFixed(3)} V · ${s.stepMv > 0 ? '+' : ''}${s.stepMv} mV · 边沿 ${s.riseNs} ns`;
}
