import type { ControlSpec } from './courseSchema.ts';

export const sramDefaults = { vdd: 1.8, pd: 2, pg: 1, pu: 1, cbl: 100, pulse: 1, sense: 50, mode: 1, initial: 1, data: 0 };
export const sramControls: ControlSpec[] = [
  { key: 'vdd', label: '供电电压', symbol: 'VDD', min: 1, max: 2, step: .05, unit: 'V', digits: 2 },
  { key: 'pd', label: '下拉 NMOS 宽度', symbol: 'WPD', min: .5, max: 6, step: .1, unit: 'μm', digits: 1, group: '6T 单元 · L 固定为 1 μm' },
  { key: 'pg', label: '访问 NMOS 宽度', symbol: 'WPG', min: .5, max: 4, step: .1, unit: 'μm', digits: 1 },
  { key: 'pu', label: '上拉 PMOS 宽度', symbol: 'WPU', min: .5, max: 4, step: .1, unit: 'μm', digits: 1 },
  { key: 'cbl', label: '单根位线电容', symbol: 'CBL', min: 20, max: 500, step: 10, unit: 'fF', digits: 0, group: '访问时序' },
  { key: 'pulse', label: '字线高电平宽度', symbol: 'tWL', min: .2, max: 4, step: .1, unit: 'ns', digits: 1 },
  { key: 'sense', label: '读差分检测门限', symbol: 'ΔVsense', min: 20, max: 150, step: 10, unit: 'mV', digits: 0 },
];
export const sramRanges = { ...Object.fromEntries(sramControls.map(c => [c.key, [c.min, c.max]])), mode: [0, 2], initial: [0, 1], data: [0, 1] } as Record<string, [number, number]>;
