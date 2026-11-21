import type { ControlSpec } from './courseSchema.ts';
export const foldedDefaults = { vdd: 3.3, tail: 100, branch: 100, ov: .2, vcm: 1.2, cmref: 1.65, cl: 5, rsense: 1000, csense: .05, cmgain: .1, cmpole: 10000, disturb: .1 };
export const foldedControls: ControlSpec[] = [
  { key:'vdd',label:'供电电压',symbol:'VDD',min:2.5,max:3.6,step:.1,unit:'V',digits:2,group:'偏置与电压余量' },
  { key:'tail',label:'输入尾电流',symbol:'Itail',min:40,max:200,step:10,unit:'μA',digits:0 },
  { key:'branch',label:'每支上拉电流',symbol:'IB',min:40,max:200,step:10,unit:'μA',digits:0 },
  { key:'ov',label:'目标过驱动',symbol:'VOV',min:.1,max:.35,step:.01,unit:'V',digits:2 },
  { key:'vcm',label:'输入共模',symbol:'VICM',min:.6,max:2.4,step:.05,unit:'V',digits:2 },
  { key:'cmref',label:'输出共模参考',symbol:'VCMref',min:.4,max:2.6,step:.05,unit:'V',digits:2 },
  { key:'cl',label:'每端负载',symbol:'CL',min:1,max:20,step:1,unit:'pF',digits:0,group:'连续时间 CMFB' },
  { key:'rsense',label:'每只检测电阻',symbol:'Rs',min:500,max:2000,step:100,unit:'kΩ',digits:0 },
  { key:'csense',label:'检测节点电容',symbol:'Csense',min:.02,max:.2,step:.01,unit:'pF',digits:2 },
  { key:'cmgain',label:'误差放大器增益',symbol:'Acm',min:.02,max:1,step:.02,unit:'V/V',digits:2 },
  { key:'cmpole',label:'误差放大器极点',symbol:'fEA',min:100,max:50000,step:100,unit:'kHz',digits:0 },
  { key:'disturb',label:'每端共模注入电流',symbol:'ΔI',min:.02,max:1,step:.02,unit:'μA',digits:2 },
];
export const foldedRanges = Object.fromEntries(foldedControls.map(c=>[c.key,[c.min,c.max]])) as Record<string,[number,number]>;
