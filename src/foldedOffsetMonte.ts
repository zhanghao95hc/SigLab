import { offsetSpec } from './foldedPerformance.ts';
import { foldedWorkbenchSetup } from './foldedWorkbench.ts';
import { createMontePlan } from './monteCarlo.ts';
import type { MonteReport } from './monteCarlo.ts';
import type { Schematic } from './schematic.ts';

import { validateOffsetMonte } from './foldedSettings.ts';
import type { OffsetMonteConfig } from './foldedSettings.ts';
export { offsetMonteKey,offsetMonteIdPrefix,offsetMonteDefaults,offsetMonteFields,validateOffsetMonte } from './foldedSettings.ts';
export type { OffsetMonteConfig } from './foldedSettings.ts';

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
