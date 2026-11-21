import type { ControlSpec } from './courseSchema.ts';
export const digitalDefaults = { gate: 0, a: 0, b: 1, vdd: 1.8, wn: 2, ratio: 2, load: 50, slew: .1, activity: .25, clock: 2, logic: 1, minlogic: .2, skew: 0 };
export const digitalControls: ControlSpec[] = [
  { key:'vdd', label:'供电电压', symbol:'VDD', min:1, max:2, step:.05, unit:'V', digits:2, group:'CMOS 门 · L = 1 μm' },
  { key:'wn', label:'NMOS 宽度', symbol:'Wn', min:1, max:8, step:.1, unit:'μm', digits:1 },
  { key:'ratio', label:'PMOS / NMOS 宽度比', symbol:'Wp/Wn', min:1, max:4, step:.1, unit:'', digits:1 },
  { key:'load', label:'输出负载电容', symbol:'CL', min:10, max:300, step:10, unit:'fF', digits:0 },
  { key:'slew', label:'SPICE 输入边沿', symbol:'tr = tf', min:.02, max:.5, step:.02, unit:'ns', digits:2 },
  { key:'activity', label:'每周期平均充电次数', symbol:'α₀→₁', min:.05, max:1, step:.05, unit:'', digits:2, group:'负载功耗与寄存器路径预算' },
  { key:'clock', label:'时钟周期', symbol:'T', min:1, max:10, step:.1, unit:'ns', digits:1 },
  { key:'logic', label:'组合路径最大延迟', symbol:'tpd', min:.2, max:8, step:.1, unit:'ns', digits:1 },
  { key:'minlogic', label:'组合路径最小延迟', symbol:'tcd', min:.01, max:.2, step:.01, unit:'ns', digits:2 },
  { key:'skew', label:'捕获时钟相对偏斜', symbol:'s', min:-.5, max:.5, step:.01, unit:'ns', digits:2 },
];
export const digitalRanges = { ...Object.fromEntries(digitalControls.map(c=>[c.key,[c.min,c.max]])), gate:[0,2], a:[0,1], b:[0,1] } as Record<string,[number,number]>;
