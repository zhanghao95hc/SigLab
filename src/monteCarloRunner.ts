import { attemptEvidence } from './attemptEvidence.ts';
import { validateSimulationProvenance, type SimulationProvenance } from './simulationProvenance.ts';
import { measureCalculations } from './batchCalculations.ts';
import { compileSchematic } from './schematic.ts';
import type { CircuitResult, Schematic } from './schematic.ts';
import type { WorkbenchRun } from './workbenchExperiment.ts';
import { monteGraph, monteMetric, monteValues } from './monteCarlo.ts';
import type { MontePlan, MonteReport, MonteSample } from './monteCarlo.ts';
import { runSimulationBatch } from './simulationBatch.ts';

export async function solveMonteSample(plan:MontePlan,prior:MonteSample,options:{
 solve:(graph:Schematic)=>Promise<CircuitResult>;
 signal?:AbortSignal;
 keepLog:(raw:string)=>string;
 provenance?:SimulationProvenance;
 onProgress?:(sample:MonteSample,run?:WorkbenchRun)=>void|Promise<void>;
}):Promise<MonteSample>{
 const jobs=prior.jobs.filter(job=>job.state==='done');
 const sample:MonteSample={index:prior.index,state:'running',values:prior.values.length?prior.values:monteValues(plan,prior.index),jobs,
  metrics:plan.criteria.map((criterion,i)=>jobs.some(job=>job.analysis===criterion.analysis)?prior.metrics[i]:
   {value:null,unit:'',status:'unavailable',message:'分析未完成'})};
 if(plan.setup.calculations?.length){
  const finished=plan.setup.calculations.filter(d=>jobs.some(j=>j.analysis===d.analysis));
  sample.calculations=finished.map(d=>prior.calculations?.find(m=>m.id===d.id)??{id:d.id,value:null,unit:'',margin:null,status:'unavailable',message:'原批次未记录此表达式'});
 }
 await options.onProgress?.(sample);
 let graph:Schematic;
 try{
  graph=monteGraph(plan.graph,plan.setup,plan.parameters,sample.values);
  for(const analysis of plan.analyses){
   const circuit=compileSchematic({...graph,analysis});
   if(circuit.errors.length)throw Error(circuit.errors.join('；'));
  }
 }catch(e){return {...sample,state:'invalid',error:String(e instanceof Error?e.message:e).slice(0,512)};}
 for(const analysis of plan.analyses){
  if(sample.jobs.some(job=>job.analysis===analysis.kind))continue;
  const base={id:crypto.randomUUID(),label:`MC #${sample.index} · ${analysis.kind.toUpperCase()}`,
   point:`MC #${sample.index} · seed ${plan.setup.monteCarlo!.seed}`,setup:plan.setup,...(options.provenance?{provenance:options.provenance}:{})};
  let run:WorkbenchRun;
  try{
   const result=await options.solve({...graph,analysis});
   plan.criteria.forEach((criterion,i)=>{if(criterion.analysis===analysis.kind)sample.metrics[i]=monteMetric(result,criterion);});
   sample.calculations?.push(...measureCalculations(result,plan.setup.calculations));
   const log=options.keepLog(result.log);
   sample.jobs.push({analysis:analysis.kind,state:'done',log,truncated:log.length<result.log.length,runId:base.id});
   run={...base,...(result.provenance?{provenance:result.provenance}:{}),at:result.at,state:'done',result};
  }catch(e){
   if(options.signal?.aborted&&e===options.signal.reason)return {...sample,state:'stopped'};
   const error=String(e instanceof Error?e.message:e).slice(0,512),raw=String((e as {log?:string})?.log||error),log=options.keepLog(raw);
   sample.jobs.push({analysis:analysis.kind,state:'failed',error,log,truncated:log.length<raw.length,runId:base.id});
   const provenance=(e as {provenance?:unknown})?.provenance;
   run={...base,...(provenance===undefined?{}:{provenance:validateSimulationProvenance(provenance)}),at:new Date().toISOString(),state:'failed',...attemptEvidence(e,{...graph,analysis}),error,log:raw.slice(0,1048576)};
  }
  await options.onProgress?.(sample,run);
 }
 sample.state=sample.jobs.some(job=>job.state==='failed')?'failed':'done';
 return sample;
}

/** Each lane finishes all analyses for its current draw before taking another sample. */
export async function runMonteBatch(plan:MontePlan, initial:MonteReport, options:{
 solve:(graph:Schematic)=>Promise<CircuitResult>;
 parallelism?:number;
 stopped:()=>boolean;
 onProgress:(report:MonteReport)=>void|Promise<void>;
 onRun?:(run:WorkbenchRun)=>void;
}){
 const report=structuredClone(initial);let logBudget=200000;
 const publish=async()=>{report.updatedAt=new Date().toISOString();await options.onProgress(structuredClone(report));};
 await publish();
 await runSimulationBatch(report.samples,options.parallelism??1,options.stopped,async sample=>{
  report.samples[sample.index-1]=await solveMonteSample(plan,sample,{
   solve:options.solve,
   provenance:report.provenance,
   keepLog:raw=>{const log=raw.slice(0,Math.min(8192,logBudget));logBudget-=log.length;return log;},
   onProgress:async(next,run)=>{
    report.samples[next.index-1]=next;
    if(run){
     if(run.provenance&&!report.provenance){report.provenance=run.provenance;report.engineVersion=run.provenance.solver.version??'unknown';}
     options.onRun?.(run);
    }
    else await publish();
   },
  });
  await publish();
 });
 report.state=report.samples.every(s=>!['planned','running'].includes(s.state))?'complete':'stopped';await publish();return report;
}

export function monteSampleTestbench(report:MonteReport,sample:MonteSample,kind=report.criteria[0]?.analysis){
 if(!sample.values.length)throw Error('该样本尚未抽样');
 const graph=monteGraph(report.graph,report.setup,report.parameters,sample.values),setup=structuredClone(report.setup);
 setup.variables.forEach(v=>{const i=report.parameters.findIndex(p=>p.key==='var:'+v.name);if(i>=0)v.value=String(sample.values[i]);});
 setup.monteCarlo!.enabled=false;setup.sweep.enabled=false;
 setup.analyses=setup.analyses.map(a=>({...a,enabled:a.analysis.kind===kind}));
 graph.analysis={...setup.analyses.find(a=>a.enabled)!.analysis};return{graph,setup};
}
