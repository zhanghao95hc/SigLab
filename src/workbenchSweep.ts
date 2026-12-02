import { validateSimulationProvenance, type SimulationProvenance } from './simulationProvenance.ts';
import { validateBatchMeasurements, type BatchMeasurement } from './batchCalculations.ts';
import { validateSchematic } from './schematic.ts';
import type { Analysis, CircuitResult, Schematic } from './schematic.ts';
import { experimentJobs, nominalGraph, sweepValues, validateExperiment } from './workbenchExperiment.ts';
import type { ExperimentJob, ExperimentSetup, OutputSpec } from './workbenchExperiment.ts';
import type { ComputedOutput } from './workbenchWaveforms.ts';
import { computeOutput, defaultOutput, outputMetricMessage } from './workbenchWaveforms.ts';
import { singlePointTestbench } from './workbenchHistoryModel.ts';

export const maxSweepReports = 6;
export const sweepReportsKey = 'sweep-reports';
const rowStates = ['waiting','running','done','failed','stopped','interrupted'] as const;
const metricStates = ['pass','fail','info','unavailable'] as const;
export const sweepStatusLabels = {waiting:'等待',running:'求解中',done:'完成',failed:'求解失败',stopped:'已停止',interrupted:'中断'};
export const sweepMetricLabels = {pass:'通过',fail:'未通过',info:'未设目标',unavailable:'不可用'};

export type SweepMetric = {
 id: string;
 label: string;
 expression: string;
 measure: OutputSpec['measure'];
 lower: string;
 upper: string;
 value: number | null;
 unit: string;
 status: ComputedOutput['status'];
 message: string;
};
export type SweepRow = {
 jobId: string;
 analysis: Analysis['kind'];
 value: number;
 state: typeof rowStates[number];
 metrics: SweepMetric[];
 calculations?:BatchMeasurement[];
 runId?: string;
 error?: string;
};
export type SweepReport = {
 provenance?: SimulationProvenance;
 version: 1;
 id: string;
 at: string;
 cellId: string | null;
 state: 'running' | 'complete' | 'stopped' | 'interrupted';
 graph: Schematic;
 setup: ExperimentSetup;
 buildId: string;
 courseVersion: string;
 rows: SweepRow[];
};

export function newSweepReport(graph:Schematic,setup:ExperimentSetup,jobs:ExperimentJob[],cellId:string|null,buildId:string,courseVersion:string,provenance?:SimulationProvenance):SweepReport {
 return {...(provenance?{provenance:validateSimulationProvenance(provenance)}:{}),version:1,id:crypto.randomUUID(),at:new Date().toISOString(),cellId,state:'running',graph,setup,buildId,courseVersion,
  rows:jobs.map(job=>({jobId:job.id,analysis:job.analysis,value:job.sweepValue!,state:'waiting',metrics:[]}))};
}

export function sweepPointTestbench(report:SweepReport,row:SweepRow) {
 const job=experimentJobs(report.graph,report.setup).jobs.find(job=>job.id===row.jobId);
 if(!job)throw Error('找不到该扫描点的启动快照');
 return singlePointTestbench(job.graph,job.label,report.setup);
}

export function measureSweepPoint(result:CircuitResult,outputs:OutputSpec[]):SweepMetric[]{
 const specs=outputs.length?outputs:[defaultOutput(result.nodes.at(-1)!)];
 return specs.map(spec=>{
  const {id,label,measure,lower,upper}=spec;
  const output=computeOutput(result,spec);
  const {expression,value,metricUnit,status}=output,message=outputMetricMessage(output);
  return {id,label,measure,lower,upper,expression,value,unit:metricUnit,status,message};
 });
}

export function mergeSweepReports(reports:SweepReport[],incoming:SweepReport[]) {
 return [...new Map([...reports,...incoming].map(report=>[report.id,report])).values()]
  .sort((a,b)=>b.at.localeCompare(a.at)||b.id.localeCompare(a.id)).slice(0,maxSweepReports);
}

function object(raw:unknown) {
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('扫描报告格式无效');
 return raw as Record<string,unknown>;
}
function string(raw:unknown,max=100) {
 if(typeof raw!=='string'||raw.length>max)throw Error('扫描报告文本无效');
 return raw;
}

export function validateSweepReports(raw:unknown):SweepReport[] {
 if(!Array.isArray(raw)||raw.length>maxSweepReports)throw Error('扫描报告数量超限');
 const ids=new Set<string>();
 return raw.map(item=>{
  const report=object(item),id=string(report.id),at=string(report.at);
  const graph=validateSchematic(report.graph),setup=validateExperiment(report.setup);
  if(report.version!==1||!id||ids.has(id)||!Number.isFinite(Date.parse(at))||!setup.sweep.enabled||setup.monteCarlo?.enabled||
    !['running','complete','stopped','interrupted'].includes(String(report.state)))throw Error('扫描报告启动快照无效');
  if(setup.sweep.target!=='temperature'&&!setup.variables.some(variable=>variable.name===setup.sweep.target))throw Error('扫描报告缺少扫描变量');
  nominalGraph(graph,setup);
  ids.add(id);
  const state=report.state==='running'?'interrupted':report.state as SweepReport['state'];
  const planned=sweepValues(setup.sweep).flatMap((value,index)=>setup.analyses.filter(a=>a.enabled).map(({analysis})=>({
   jobId:`${index}-${analysis.kind}`,analysis:analysis.kind,value,
  })));
  if(!planned.length||!Array.isArray(report.rows)||report.rows.length!==planned.length)throw Error('扫描报告任务数量不匹配');
  const rows=report.rows.map((item,index):SweepRow=>{
   const row=object(item),job=planned[index],savedState=row.state as SweepRow['state'];
   if(row.jobId!==job.jobId||row.analysis!==job.analysis||row.value!==job.value||!rowStates.includes(savedState)||
    !Array.isArray(row.metrics)||row.metrics.length>12||((savedState==='done')!==(row.metrics.length>0))||
    (state==='complete'&&savedState!=='done'&&savedState!=='failed')||(['waiting','running'].includes(savedState)&&state!=='interrupted'))throw Error('扫描报告任务状态无效');
   const metrics=row.metrics.map(item=>{
    const m=object(item),id=string(m.id),spec=setup.outputs.find(o=>o.id===id);
    const value=m.value,status=m.status as SweepMetric['status'],measure=m.measure as SweepMetric['measure'];
    if((value!==null&&(typeof value!=='number'||!Number.isFinite(value)))||!metricStates.includes(status)||
     (setup.outputs.length ? !spec||spec.label!==m.label||spec.measure!==measure||spec.lower!==m.lower||spec.upper!==m.upper : id!=='probe'||measure!=='last'))
     throw Error('扫描报告指标无效');
    return {id,label:string(m.label),expression:string(m.expression,512),measure,value:value as number|null,unit:string(m.unit,32),
     lower:string(m.lower,40),upper:string(m.upper,40),status,message:string(m.message,512)};
   });
   if(savedState==='done'&&(metrics.length!==(setup.outputs.length||1)||new Set(metrics.map(m=>m.id)).size!==metrics.length))throw Error('扫描报告指标缺失');
   const defs=setup.calculations?.filter(d=>d.analysis===job.analysis)??[];
   const calculations=row.calculations===undefined?undefined:validateBatchMeasurements(row.calculations,defs);
   if(calculations&&savedState==='done'&&calculations.length!==defs.length)throw Error('扫描点表达式测量不完整');
   return {...job,...(calculations&&{calculations}),state:savedState==='waiting'||savedState==='running'?'interrupted':savedState,metrics,
    ...(row.runId===undefined?{}:{runId:string(row.runId)}),...(row.error===undefined?{}:{error:string(row.error,2000)})};
  });
  return {version:1,id,at,state,graph,setup,cellId:report.cellId===null?null:string(report.cellId),
   buildId:string(report.buildId),courseVersion:string(report.courseVersion),...(report.provenance===undefined?{}:{provenance:validateSimulationProvenance(report.provenance)}),rows};
 });
}

export function sweepReportCsv(report:SweepReport) {
 const quote=(value:unknown)=>'"'+String(typeof value==='string'&&/^[\s]*[=+@\-]/.test(value)?"'"+value:value??'').replaceAll('"','""')+'"';
 const rows=report.rows.flatMap(row=>row.metrics.length?row.metrics.map(metric=>[
  report.setup.sweep.target,row.value,row.analysis,row.state,metric.id,metric.label,metric.expression,metric.measure,metric.value,metric.unit,metric.lower,metric.upper,metric.status,metric.message,
 ]):[[report.setup.sweep.target,row.value,row.analysis,row.state,'','','','','','','','','',row.error??'']]);
 for(const row of report.rows)for(const metric of row.calculations??[]){
  const d=report.setup.calculations!.find(d=>d.id===metric.id)!;
  rows.push([report.setup.sweep.target,row.value,row.analysis,row.state,'calc:'+d.id,d.name,d.formula,d.metric,metric.value,metric.unit,d.lower??'',d.upper??'',metric.status,metric.message,metric.window?.start??'',metric.window?.stop??'',metric.margin??'']);
 }
 return [['sweep_target','sweep_value_si','analysis','task_status','output_id','output','expression','measure','value','unit','lower','upper','goal_status','diagnostic','window_start','window_stop','margin'],
  ...rows.map(row=>row.length===14?[...row,'','','']:row)].map(row=>row.map(quote).join(',')).join('\r\n');
}
