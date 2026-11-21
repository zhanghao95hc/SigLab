import { validateParams } from './models.ts';
import type { Params } from './models.ts';
import { validateMosDesign } from './mosDesign.ts';
import type { MosDesign } from './mosDesign.ts';
import { validateMosStimulus } from './mosStimulus.ts';
import type { MosStimulus } from './mosStimulus.ts';
import { validateMosNumerics } from './mosNumerics.ts';
import type { MosNumerics } from './mosNumerics.ts';
import type { SpiceResult } from './spiceTypes.ts';
import { adcSettling, loopMetrics, settlingTime } from './spiceAnalysis.ts';
export type AdcConfig = { bits: number; fullScaleV: number; acquisitionUs: number };
export const defaultAdcConfig: AdcConfig = { bits: 12, fullScaleV: 1, acquisitionUs: .2 };
export function validateAdcConfig(value: unknown): AdcConfig {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('ADC 条件格式无效');
  const r = value as AdcConfig;
  if (Object.keys(r).some(k => !['bits', 'fullScaleV', 'acquisitionUs'].includes(k)) || !Number.isInteger(r.bits) || r.bits < 8 || r.bits > 16 || !Number.isFinite(r.fullScaleV) || r.fullScaleV < .1 || r.fullScaleV > 3.3 || !Number.isFinite(r.acquisitionUs) || r.acquisitionUs < 0 || r.acquisitionUs > 20) throw new Error('ADC 条件超出范围');
  return { bits: r.bits, fullScaleV: r.fullScaleV, acquisitionUs: r.acquisitionUs };
}
export function parseSweepAxis(text: string, min: number, max: number) {
  const parts = text.split(/[,，\s]+/).filter(Boolean), values = parts.map(Number);
  if (!values.length || values.length > 3 || values.some(v => !Number.isFinite(v) || v < min || v > max)) throw new Error(`每轴填写 1–3 个 ${min}–${max} pF 数值，用逗号分隔`);
  return [...new Set(values)].sort((a, b) => a - b);
}
export function summarizeMos(r: SpiceResult, adc: AdcConfig) {
  const rows = r.linear ? r.linear.ac.map(row => [row[0], row[5], row[6]]) : r.ac;
  const loop = loopMetrics(rows), step = r.step, fine = r.convergence?.fineStep;
  const a = step ? adcSettling(step, adc.bits, adc.fullScaleV, adc.acquisitionUs) : null;
  const b = fine ? adcSettling(fine, adc.bits, adc.fullScaleV, adc.acquisitionUs) : null;
  const worst = (x: number | null | undefined, y: number | null | undefined) => x == null || y == null ? null : Math.max(x, y);
  return { at: r.at, pm: loop?.pm ?? null, unityMHz: loop ? loop.unity / 1e6 : null, powerMw: 3.3 * r.op.idd * 1000,
    saturated: Boolean(r.devices?.length && r.devices.every(m => m.region === '饱和')),
    stable: r.linear?.poles.length ? r.linear.poles.every(p => p.re < 0) : null,
    overshootPct: step?.overshootPct ?? null, settling2Us: step && fine ? worst(settlingTime(step, Math.abs(step.deltaV) * .02), settlingTime(fine, Math.abs(fine.deltaV) * .02)) : null,
    dynamicUs: worst(a?.dynamicUs, b?.dynamicUs), totalUs: worst(a?.totalUs, b?.totalUs), dynamicLsb: worst(a?.dynamicLsb, b?.dynamicLsb), totalLsb: worst(a?.totalLsb, b?.totalLsb) };
}
export type MosSummary = ReturnType<typeof summarizeMos>;
export type MosCheckpoint = { version: 3; params: Params; design: MosDesign; stimulus: MosStimulus; numerics: MosNumerics; adc: AdcConfig; note: string };
export type MosRecord = MosCheckpoint & { id: string; at: string; summary: MosSummary | null };
export function validateMosCheckpoint(value: unknown): MosCheckpoint {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('实验配置格式无效');
  const r = value as Omit<MosCheckpoint, 'version'> & { version: number };
  if (![1, 2, 3].includes(r.version) || Object.keys(r).some(k => !['version', 'params', 'design', 'stimulus', 'numerics', 'adc', 'note'].includes(k)) || (r.version >= 2 && !r.stimulus) || (r.version === 1 && r.stimulus !== undefined) || (r.version === 3 ? !r.numerics : r.numerics !== undefined) || typeof r.note !== 'string' || r.note.length > 2000 || !r.params || !r.design) throw new Error('实验配置版本或字段无效');
  return { version: 3, params: validateParams('opamp', r.params), design: validateMosDesign(r.design), stimulus: validateMosStimulus(r.stimulus), numerics: validateMosNumerics(r.numerics), adc: validateAdcConfig(r.adc), note: r.note };
}
export function validateMosRecords(value: unknown): MosRecord[] {
  if (!Array.isArray(value) || value.length > 20) throw new Error('最多保存 20 条 MOS 记录');
  const ids = new Set<string>();
  return value.map(r => {
    if (!r || typeof r.id !== 'string' || !r.id || r.id.length > 100 || ids.has(r.id) || typeof r.at !== 'string' || !Number.isFinite(Date.parse(r.at))) throw new Error('MOS 记录字段无效');
    ids.add(r.id);
    // Persist reproducible configurations only; historical summaries are display-only and discarded on reload.
    const config = validateMosCheckpoint({ version: r.version, params: r.params, design: r.design, ...(r.stimulus === undefined ? {} : { stimulus: r.stimulus }), ...(r.numerics === undefined ? {} : { numerics: r.numerics }), adc: r.adc, note: r.note });
    return { ...config, id: r.id, at: r.at, summary: null };
  });
}
export type NoiseBudget = { thermalV: number; analogRmsV: number; quantRmsV: number; totalRmsV: number; sndrDb: number; enob: number };
export function acquisitionNoise(bits: number, fullScaleV: number, samplePf: number, frontUv: number, comparatorUv: number, referenceUv: number): NoiseBudget {
  if (!Number.isInteger(bits) || bits < 8 || bits > 16 || !Number.isFinite(fullScaleV) || fullScaleV < .1 || fullScaleV > 3.3 || !Number.isFinite(samplePf) || samplePf < .1 || samplePf > 50 || [frontUv, comparatorUv, referenceUv].some(v => !Number.isFinite(v) || v < 0 || v > 500)) throw new Error('噪声预算参数超出范围');
  const thermalV = Math.sqrt(1.380649e-23 * 300 / (samplePf * 1e-12));
  const analogRmsV = Math.hypot(thermalV, frontUv * 1e-6, comparatorUv * 1e-6, referenceUv * 1e-6);
  const quantRmsV = fullScaleV / 2 ** bits / Math.sqrt(12), totalRmsV = Math.hypot(analogRmsV, quantRmsV);
  const sndrDb = 20 * Math.log10(fullScaleV / Math.sqrt(8) / totalRmsV);
  return { thermalV, analogRmsV, quantRmsV, totalRmsV, sndrDb, enob: (sndrDb - 1.76) / 6.02 };
}
