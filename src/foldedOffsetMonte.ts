import { offsetSpec } from './foldedPerformance.ts';
import { foldedWorkbenchSetup } from './foldedWorkbench.ts';
import { createMontePlan } from './monteCarlo.ts';
import type { MonteReport } from './monteCarlo.ts';
import type { Schematic } from './schematic.ts';

export const offsetMonteKey = 'folded-offset-monte-v1';
export const offsetMonteIdPrefix = 'course-offset-';
export type OffsetMonteConfig = { version: 1; count: number; seed: number; sigmaMv: number; limitMv: number };
export const offsetMonteDefaults: OffsetMonteConfig = { version:1, count:50, seed:7, sigmaMv:3, limitMv:5 };
export const offsetMonteFields = [
 {key:'count', label:'失调样本数', min:8, max:100, integer:true},
 {key:'seed', label:'失调随机种子', min:0, max:4294967295, integer:true},
 {key:'sigmaMv', label:'单管 σVTO / mV', min:0, max:15, integer:false},
 {key:'limitMv', label:'失调限值 |VOS| / mV', min:.1, max:20, integer:false},
] as const;

export function validateOffsetMonte(raw: unknown): OffsetMonteConfig {
 const input = raw as OffsetMonteConfig;
 if (input?.version !== 1) throw Error('失调蒙特卡洛配置版本无效');
 const config = {...offsetMonteDefaults};
 for (const {key,label,min,max,integer} of offsetMonteFields) {
  const value = input[key];
  if (!Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) throw Error(`${label}超出范围`);
  config[key] = value;
 }
 return config;
}

export function createOffsetMontePlan(graph: Schematic, raw: OffsetMonteConfig) {
 const config = validateOffsetMonte(raw);
 const setup = foldedWorkbenchSetup(graph,true);
 const spec = {...offsetSpec(),lower:String(-config.limitMv/1000),upper:String(config.limitMv/1000)};
 setup.name = '课程 05 · 输入失调蒙特卡洛';
 setup.outputs = [spec];
 const monte = setup.monteCarlo!;
 setup.monteCarlo = {...monte,count:config.count,seed:config.seed,
  rules:monte.rules.map(rule=>({...rule,spread:String(config.sigmaMv/1000)})),
  assignments:[{outputId:spec.id,analysis:'dc'}]};
 return createMontePlan(graph,setup);
}

export function offsetBatchMatches(report: MonteReport, graph: Schematic, config: OffsetMonteConfig) {
 try {
  const plan = createOffsetMontePlan(graph,config);
  return JSON.stringify([plan.graph,plan.setup]) === JSON.stringify([report.graph,report.setup]);
 } catch { return false; }
}
