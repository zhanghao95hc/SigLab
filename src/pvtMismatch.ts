import type { Schematic } from './schematic.ts';
import { defaultExperiment } from './workbenchExperiment.ts';
import { createMontePlan, monteValues, summaryStatistics, wilsonInterval } from './monteCarlo.ts';
import type { MontePlan } from './monteCarlo.ts';
import { validateMonteCarlo, type MonteRule } from './monteCarloConfig.ts';
import type { PvtReport,PvtRow,PvtTest,SampleTarget } from './workbenchPvt.ts';
import { gradeCalculation, type BatchMeasurement } from './batchCalculations.ts';
import type { WorkbenchRun } from './workbenchExperiment.ts';

export type MismatchSampling={count:number;seed:number};
export type PvtDraw={sample:number;seed:number;parameters:{key:string;unit:string;nominal:number;value:number}[]};
export type PvtArtifact=WorkbenchRun & {draw?:PvtDraw;netlist?:string};
export const maxMismatchJobs=4096;

export function checkedMismatchRules(sampling:MismatchSampling,rules:MonteRule[]|undefined){
 const config=validateMonteCarlo({version:1,enabled:true,...sampling,rules,assignments:[]});
 if(!config.rules.length||config.rules.some(r=>r.parameter==='variable'||r.scope!=='local'))throw Error('每个失配测试台至少需要一条 MOS 实例局部 VTO 或 KP 规则。');
 return config.rules;
}
export function conditionMontePlan(graph:Schematic,sampling:MismatchSampling,rules:MonteRule[]){
 const setup=defaultExperiment(graph);
 setup.version=4;
 setup.monteCarlo={version:1,enabled:true,...sampling,rules,assignments:[]};
 return createMontePlan(graph,setup);
}
export function pvtDraw(plan:MontePlan,sample:number):PvtDraw{
 const values=monteValues(plan,sample);
 return {sample,seed:plan.setup.monteCarlo!.seed,parameters:plan.parameters.map(({key,unit,nominal},i)=>({key,unit,nominal,value:values[i]}))};
}

// Endpoints are absolute so replaying a request reserves no additional samples.
export function conditionSampleCounts(report:Pick<PvtReport,'conditions'|'rounds'|'sampling'>){
 const counts=report.conditions.map(()=>report.sampling?.count??0);
 for(const round of report.rounds??[])for(const t of round.targets)counts[t.condition]=t.through;
 return counts;
}
export function extensionTargets(raw:unknown,counts:number[],benches:number,total:number):SampleTarget[]{
 if(!Array.isArray(raw)||!raw.length||raw.length>counts.length)throw Error('请选择有效的追加条件。');
 const seen=new Set<number>(),targets:SampleTarget[]=[];
 let jobs=0;
 for(const t of raw){
  if(!t||!Number.isInteger(t.condition)||t.condition<0||t.condition>=counts.length||seen.has(t.condition))throw Error('追加条件无效或重复。');
  seen.add(t.condition);
  if(!Number.isInteger(t.through)||t.through<1||t.through>1000)throw Error('每个条件最多 1000 个样本。');
  const delta=t.through-counts[t.condition];
  if(delta>0){targets.push({condition:t.condition,through:t.through});jobs+=delta*benches;}
 }
 if(total+jobs>maxMismatchJobs)throw Error('追加后超出联合批次上限 '+maxMismatchJobs+' 次求解。');
 return targets;
}

export const primaryMetric='@primary';
export function conditionMeasurements(row:PvtRow,bench:PvtTest,metricId:string):BatchMeasurement|undefined{
 if(metricId!==primaryMetric)return row.calculations?.find(m=>m.id===metricId);
 const value=row.value??null,limits=bench.limits??bench.configured?.output??{};
 return {id:primaryMetric,value,unit:row.unit??({gain:'dB',offset:'mV',noise:'µV RMS',configured:''})[bench.kind],message:row.error??'',...gradeCalculation(value,limits)};
}
export function conditionStatistics(report:PvtReport,benchIndex:number,metricId:string){
 const test=report.tests[benchIndex];
 const groups=report.conditions.map(()=>[] as PvtRow[]);
 for(const row of report.rows)if(row.bench===benchIndex)groups[row.condition].push(row);
 return groups.map((rows,condition)=>summarizeCondition(rows,condition,test,metricId));
}

export function summarizeCondition(rows:PvtRow[],condition:number,test:PvtTest,metricId:string){
  const goal=metricId===primaryMetric?test.limits??test.configured?.output:test.calculations?.find(d=>d.id===metricId);
  const scored=!!(goal?.lower||goal?.upper);
  const attempted=rows.filter(r=>['done','failed','invalid'].includes(r.state));
  const values:number[]=[];
  const gates=[...(test.calculations??[]).filter(d=>d.lower||d.upper).map(d=>d.id)];
  const primaryGoal=test.limits??test.configured?.output;
  if(primaryGoal?.lower||primaryGoal?.upper)gates.push(primaryMetric);
  let allPass=0,allUnknown=0;
  let pass=0,fail=0,unknown=0,minMargin:number|null=null,worst:PvtRow|undefined;
  for(const row of attempted){
   if(gates.length){
    const states=gates.map(id=>conditionMeasurements(row,test,id)?.status);
    if(states.every(s=>s==='pass'))allPass++;
    else if(!states.includes('fail'))allUnknown++;
   }
   const m=conditionMeasurements(row,test,metricId);
   if(!m||m.value===null){unknown++;continue;}
   values.push(m.value);
   if(m.status==='pass')pass++;
   if(m.status==='fail')fail++;
   if(m.margin!==null&&(minMargin===null||m.margin<minMargin)){minMargin=m.margin;worst=row;}
  }
  const n=attempted.length,rate=scored&&n?pass/n:null;
  return {condition,rows,allPass,allUnknown,hasGates:!!gates.length,planned:rows.length,attempted:n,complete:n===rows.length,pass,fail,unknown,rate,
   interval:scored&&n&&!unknown?wilsonInterval(pass,n):null,stats:summaryStatistics(values),minMargin,worst};
}
export function lowestYieldCondition(groups:ReturnType<typeof conditionStatistics>){
 // Partial conditions may have different coverage. A failed-only condition has no measurable witness.
 return groups.filter(g=>g.complete&&g.rate!==null&&g.worst).sort((a,b)=>a.rate!-b.rate!||a.minMargin!-b.minMargin!||a.condition-b.condition)[0];
}

