export type MosNumerics = { maxStepNs: number };
export const defaultMosNumerics: MosNumerics = { maxStepNs: .5 };
export const mosPrecisionLevels = [.5, .25, .125] as const;
export function validateMosNumerics(value: unknown): MosNumerics {
  if (value === undefined) return { ...defaultMosNumerics };
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('MOS 瞬态精度格式无效');
  const r = value as MosNumerics;
  if (Object.keys(r).length !== 1 || !Object.hasOwn(r, 'maxStepNs') || !mosPrecisionLevels.some(v => v === r.maxStepNs)) throw new Error('MOS 最大步长仅支持 0.5、0.25、0.125 ns');
  return { maxStepNs: r.maxStepNs };
}
export function sameMosNumerics(a: MosNumerics | undefined, b: MosNumerics) { return (a ?? defaultMosNumerics).maxStepNs === b.maxStepNs; }
export function numericsText(n: MosNumerics = defaultMosNumerics) { return `${n.maxStepNs} / ${n.maxStepNs / 2} ns`; }
export function finerMosNumerics(n: MosNumerics): MosNumerics | null {
  const index = mosPrecisionLevels.findIndex(v => v === n.maxStepNs);
  return index >= 0 && index < mosPrecisionLevels.length - 1 ? { maxStepNs: mosPrecisionLevels[index + 1] } : null;
}
