export const defaultMosDesign = { win: 20, wmirror: 10, wtail: 20, w6: 40, w7: 40, w8: 10, w9: 10, w10: 10, length: 1, vbp: 2.71, vbn: .55, vbc: .75 };
export type MosDesign = typeof defaultMosDesign;
export const mosDesignFields: { key: keyof MosDesign; label: string; unit: string; min: number; max: number; step: number }[] = [
  ...([['win', 'M1 / M2 输入对 W'], ['wmirror', 'M3 / M4 电流镜 W'], ['wtail', 'M5 尾电流 W'], ['w6', 'M6 第二级 W'], ['w7', 'M7 输出负载 W'], ['w8', 'M8 共栅缓冲 W'], ['w9', 'M9 缓冲下拉 W'], ['w10', 'M10 支路补偿 W']] as const).map(([key, label]) => ({ key, label, unit: 'μm', min: 1, max: 160, step: 1 })),
  { key: 'length', label: '公共沟道长度 L', unit: 'μm', min: .5, max: 3, step: .1 },
  { key: 'vbp', label: 'VBP · PMOS 偏置', unit: 'V', min: 2.3, max: 3.1, step: .01 },
  { key: 'vbn', label: 'VBN · M9 偏置', unit: 'V', min: .46, max: .9, step: .01 },
  { key: 'vbc', label: 'VBC · M8 偏置', unit: 'V', min: .5, max: 1.2, step: .01 },
];
export function validateMosDesign(value: unknown): MosDesign {
  if (value === undefined) return { ...defaultMosDesign };
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('MOS 设计参数格式无效');
  const raw = value as Record<string, unknown>;
  if (Object.keys(raw).some(key => !Object.hasOwn(defaultMosDesign, key))) throw new Error('包含未知 MOS 设计参数');
  const design = { ...defaultMosDesign };
  for (const f of mosDesignFields) {
    const v = Object.hasOwn(raw, f.key) ? raw[f.key] : design[f.key];
    if (typeof v !== 'number' || !Number.isFinite(v) || v < f.min || v > f.max) throw new Error(`${f.label} 应在 ${f.min}–${f.max} ${f.unit} 内`);
    design[f.key] = v;
  }
  return design;
}
export function sameMosDesign(a: MosDesign | undefined, b: MosDesign) { return mosDesignFields.every(f => (a ?? defaultMosDesign)[f.key] === b[f.key]); }
export const mosPresets = [
  { name: '参考起点', detail: 'Cc 2 / CL 10 pF；原始尺寸与偏置。', cc: 2, cl: 10, design: defaultMosDesign },
  { name: '重负载探索', detail: 'Cc 6 / CL 50 pF；观察速度与裕度的取舍。', cc: 6, cl: 50, design: defaultMosDesign },
  { name: '半尺寸省电探索', detail: '所有 W 减半，L / 偏置不变；比较功耗与寄生。', cc: 2, cl: 10, design: { ...defaultMosDesign, win: 10, wmirror: 5, wtail: 10, w6: 20, w7: 20, w8: 5, w9: 5, w10: 5 } },
  { name: '缓冲尺寸探索', detail: 'M8 W 加倍；观察其 gm、源端电位及高频极点。', cc: 3.6, cl: 4, design: { ...defaultMosDesign, w8: 20 } },
];
