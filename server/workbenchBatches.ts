import { gzip, gunzipSync } from 'node:zlib';
import { promisify } from 'node:util';
import { computeOutput } from '../src/workbenchWaveforms.ts';
import { compileNoise } from '../src/noise.ts';
import type { NoiseConfig } from '../src/noise.ts';
import { conditionSampleCounts,extensionTargets,conditionMontePlan,pvtDraw,type PvtArtifact } from '../src/pvtMismatch.ts';
import { pvtConditions, pvtJob, pvtMeasure, pvtModelVersion, validatePvtPlan } from '../src/workbenchPvt.ts';
import type { PvtPlan, PvtRow, PvtReport } from '../src/workbenchPvt.ts';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';
import { buildId, courseVersion } from '../src/buildInfo.ts';
import { monteAlgorithm,monteGraph,createMontePlan, newMonteReport, validateMonteReport } from '../src/monteCarlo.ts';
import type { MonteReport, MonteSample } from '../src/monteCarlo.ts';
import { solveMonteSample } from '../src/monteCarloRunner.ts';
import { compileSchematic, validateSchematic } from '../src/schematic.ts';
import type { CircuitResult, Schematic } from '../src/schematic.ts';
import { runSimulationBatch, validateParallelism } from '../src/simulationBatch.ts';
import { batchIdPattern, retryCount } from '../src/workbenchBatches.ts';
import type { BatchKind, BatchState, BatchSummary, ManagedBatch, RetryMode } from '../src/workbenchBatches.ts';
import { experimentJobs, validateExperiment } from '../src/workbenchExperiment.ts';
import type { WorkbenchRun } from '../src/workbenchExperiment.ts';
import { measureCalculations } from '../src/batchCalculations.ts';
import { measureSweepPoint, newSweepReport, validateSweepReports } from '../src/workbenchSweep.ts';
import type { SweepReport, SweepRow } from '../src/workbenchSweep.ts';
import { QueueFull, SimulationQueue } from './simulationQueue.ts';

// Bump the protocol for numerical changes to the corner mapping, draws or measurement windows.
const samplingProtocol=monteAlgorithm+'/edu-pvt-measure-v1';
const legacyProtocols=new Map([
 ['5871ef7b64da9eeaebd76c57','signal-lab-mc-v1/edu-pvt-measure-v1'],
 ['9f723ee835468390dff3b0df','signal-lab-mc-v1/edu-pvt-measure-v1'],
]);
function compatiblePvt(header:FrozenPvt['header']){
 const protocol=header.samplingProtocol??legacyProtocols.get(header.buildId);
 return header.modelVersion===pvtModelVersion&&(header.buildId===buildId||!!header.sampling&&protocol===samplingProtocol);
}
const compress=promisify(gzip);
type Report = SweepReport | MonteReport;
type Item = SweepRow | MonteSample;
type StoredBatch = {
 id:string; kind:BatchKind; cell_id:string; name:string; at:string; state:BatchState;
 revision:number; attempt:number; parallelism:number; total:number; error:string|null; data:string; updated:number;
};
type StoredItem = { position:number; state:string; data:string };
type FrozenPvt = {plan:PvtPlan; header:Omit<PvtReport,'rows'>};
const isSweep=(report:Report):report is SweepReport=>'rows' in report;
const now=()=>new Date().toISOString();
const finalStates=['done','failed','invalid'];
const reportState=(state:BatchState)=>state==='stopping'?'running':state;
const textError=(error:unknown)=>String(error instanceof Error?error.message:error);

export class WorkbenchBatches {
 private db?:DatabaseSync;
 private readonly active=new Map<string,{stop:boolean}>();
 private readonly filename:string;
 private readonly queue:SimulationQueue;
 private readonly solve:(graph:Schematic,noise?:NoiseConfig)=>Promise<CircuitResult>;

 constructor(filename:string,queue:SimulationQueue,solve:(graph:Schematic,noise?:NoiseConfig)=>Promise<CircuitResult>){
  this.filename=filename;this.queue=queue;this.solve=solve;
 }

 close(){
  if(this.active.size)throw Error('仍有后台批次正在求解');
  this.db?.close();this.db=undefined;
 }

 private store(){
  if(this.db)return this.db;
  mkdirSync(path.dirname(this.filename),{recursive:true});
  const db=new DatabaseSync(this.filename);
  try{
   db.exec(`PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS batches (id TEXT PRIMARY KEY, kind TEXT NOT NULL, cell_id TEXT NOT NULL, name TEXT NOT NULL,
     at TEXT NOT NULL, state TEXT NOT NULL, revision INTEGER NOT NULL, attempt INTEGER NOT NULL, parallelism INTEGER NOT NULL,
     total INTEGER NOT NULL, error TEXT, data TEXT NOT NULL, updated INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS batch_items (batch_id TEXT NOT NULL REFERENCES batches(id) ON DELETE CASCADE,
     position INTEGER NOT NULL, state TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY(batch_id,position));
    CREATE TABLE IF NOT EXISTS batch_runs (sequence INTEGER PRIMARY KEY, batch_id TEXT NOT NULL REFERENCES batches(id) ON DELETE CASCADE,
     id TEXT NOT NULL UNIQUE, cells INTEGER NOT NULL, data TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS batch_runs_order ON batch_runs(batch_id,sequence);
    CREATE INDEX IF NOT EXISTS batches_scope ON batches(cell_id,kind,updated);
    UPDATE batches SET state='interrupted', revision=revision+1 WHERE state IN ('running','stopping');`);
  }catch(error){db.close();throw error;}
  this.db=db;
  return db;
 }

 private transaction<T>(work:(db:DatabaseSync)=>T):T{
  const db=this.store();
  db.exec('BEGIN IMMEDIATE');
  try{const result=work(db);db.exec('COMMIT');return result;}
  catch(error){db.exec('ROLLBACK');throw error;}
 }

 private record(id:string){
  return this.store().prepare('SELECT * FROM batches WHERE id=?').get(id) as StoredBatch|undefined;
 }

 private summary(batch:StoredBatch):BatchSummary{
  const counts=this.store().prepare("SELECT SUM(state IN ('done','failed','invalid')) AS done, SUM(state='failed') AS failed FROM batch_items WHERE batch_id=?").get(batch.id)!;
  const done=Number(counts.done),failed=Number(counts.failed);
  return {id:batch.id,kind:batch.kind,cellId:batch.cell_id||null,name:batch.name,at:batch.at,state:batch.state,revision:batch.revision,
   attempt:batch.attempt,parallelism:batch.parallelism,total:batch.total,done,failed,unfinished:batch.total-done,error:batch.error};
 }

 list(cellId:string|null){
  const db=this.store(),scope=cellId||'';
  const active=db.prepare("SELECT * FROM batches WHERE cell_id=? AND state IN ('running','stopping') ORDER BY updated DESC").all(scope) as StoredBatch[];
  const recent=db.prepare("SELECT * FROM batches WHERE cell_id=? AND kind=? AND state NOT IN ('running','stopping') ORDER BY updated DESC,rowid DESC LIMIT ?");
  return [...active,...(['sweep','monte','pvt'] as const).flatMap(kind=>recent.all(scope,kind,kind==='sweep'?6:3) as StoredBatch[])].map(batch=>this.summary(batch));
 }

 get(id:string):ManagedBatch|null{
  const batch=this.record(id);if(!batch)return null;
  const entries=this.store().prepare('SELECT position,state,data FROM batch_items WHERE batch_id=? ORDER BY position').all(id) as StoredItem[];
  const summary=this.summary(batch),state=reportState(summary.state);
  const runIds=this.store().prepare('SELECT id FROM batch_runs WHERE batch_id=?').all(id).map(row=>String(row.id));
  if(batch.kind==='pvt'){
   const {header}=JSON.parse(batch.data) as FrozenPvt;
   const rows=entries.map(e=>{
    const row=JSON.parse(e.data) as PvtRow;
    if(!finalStates.includes(row.state)&&(state==='stopped'||state==='interrupted'))row.state=state;
    return row;
   });
   return {...summary,kind:'pvt',runIds,report:{...header,rows}};
  }
  if(batch.kind==='sweep'){
   const base=JSON.parse(batch.data) as Omit<SweepReport,'rows'>;
   const rows=entries.map(entry=>{
    const row=JSON.parse(entry.data) as SweepRow;
    return finalStates.includes(row.state)||state==='running'?row:{...row,state:state==='stopped'?'stopped' as const:'interrupted' as const};
   });
   return {...summary,kind:'sweep',runIds,report:{...base,state,rows}};
  }
  const base=JSON.parse(batch.data) as Omit<MonteReport,'samples'>;
  const samples=entries.map(entry=>{
   const sample=JSON.parse(entry.data) as MonteSample;
   return sample.state==='running'&&state!=='running'?{...sample,state:'stopped' as const}:sample;
  });
  return {...summary,kind:'monte',runIds,report:{...base,state,updatedAt:new Date(batch.updated).toISOString(),samples}};
 }

 runs(id:string,runId?:string):WorkbenchRun[]|null{
  const batch=this.record(id);if(!batch)return null;
  const db=this.store();
  if(batch.kind==='pvt'&&!runId)throw Error('请选择矩阵中的一个测试点');
  // Automatic synchronization only loads the bounded recent history. An explicit ID can
  // retrieve any durable calculator artifact, including the first point of a long batch.
  const args=runId?[id,runId]:[id];
  const recent=runId?[]:db.prepare('SELECT sequence,cells FROM batch_runs WHERE batch_id=? ORDER BY sequence DESC LIMIT 8').all(id);
  let cells=0,oldest=Infinity;
  for(const row of recent){cells+=Number(row.cells);if(Number.isFinite(oldest)&&cells>500000)break;oldest=Number(row.sequence);}
  const rows=runId?db.prepare('SELECT data FROM batch_runs WHERE batch_id=? AND id=?').all(...args):
   recent.length?db.prepare('SELECT data FROM batch_runs WHERE batch_id=? AND sequence>=? ORDER BY sequence').all(id,oldest):[];
  if(batch.kind==='pvt'){
   return rows.map(row=>JSON.parse(gunzipSync(row.data as Uint8Array).toString('utf8')));
  }
  const {setup}=JSON.parse(batch.data) as Report;
  return rows.map(row=>({...JSON.parse(typeof row.data==='string'?row.data:gunzipSync(row.data as Uint8Array).toString('utf8')),setup}));
 }

 start(input:Record<string,unknown>):BatchSummary{
  const {id,kind}=input,cellId=validateBatchCell(input.cellId);
  if(typeof id!=='string'||!batchIdPattern.test(id)||kind!=='sweep'&&kind!=='monte'&&kind!=='pvt')throw Error('批次标识无效');
  const parallelism=validateParallelism(input.parallelism);
  if(!parallelism)throw Error('批次需要明确的并行数');
  const existing=this.record(id);
  if(existing){
   if(existing.kind!==kind||existing.cell_id!==(cellId||''))throw Error('批次编号已经用于其他测试');
   return this.summary(existing);
  }
  if(kind==='pvt')return this.startPvt(id,cellId,parallelism,validatePvtPlan(input.plan));
  let report:Report;
  let retry:RetryMode|'all'='all';
  if(input.report!==undefined){
   report=kind==='sweep'?validateSweepReports([input.report])[0]:validateMonteReport(input.report);
   retry=validateRetryMode(input.retry);
   if(!retryCount(report,retry))throw Error('没有符合条件的补跑项');
  }else{
   const graph=validateSchematic(input.graph),setup=validateExperiment(input.setup);
   if(kind==='sweep'){
    if(!setup.sweep.enabled)throw Error('请先启用参数扫描');
    const plan=experimentJobs(graph,setup);
    report=newSweepReport(plan.nominal,setup,plan.jobs,cellId,buildId,courseVersion);
   }else report=newMonteReport(createMontePlan(graph,setup),id,now(),buildId,courseVersion);
  }
  // Validate the frozen plan before accepting the job, including imported historical reports.
  const plan=isSweep(report)?experimentJobs(report.graph,report.setup):createMontePlan(report.graph,report.setup);
  const items=isSweep(report)?report.rows:report.samples;
  const data={...report,id,...(isSweep(report)?{cellId,rows:undefined}:{samples:undefined})};
  this.transaction(db=>{
   db.prepare('INSERT INTO batches VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)').run(id,kind,cellId||'',report.setup.name,report.at,'running',1,1,
    parallelism,items.length,null,JSON.stringify(data),Date.now());
   const insert=db.prepare('INSERT INTO batch_items VALUES (?,?,?,?)');
   items.forEach((item,index)=>insert.run(id,index,item.state,JSON.stringify(item)));
  });
  const batch=this.get(id)!;
  if(batch.kind==='pvt')throw Error('批次类型不匹配');
  this.dispatch(batch,retry,plan);
  return this.summary(this.record(id)!);
 }

 retry(id:string,mode:RetryMode,parallelism:number){
  const batch=this.get(id);if(!batch)return null;
  if(this.active.has(id))throw Error('批次仍在运行或停止中');
  if(batch.kind==='pvt'){
   const frozen=JSON.parse(this.record(id)!.data) as FrozenPvt;
   if(!compatiblePvt(frozen.header))throw Error('求解版本已变化，请新建矩阵；原批次仍可回放。');
   const rows=batch.report.rows.map((row,i)=>({row,i})).filter(({row})=>mode==='failed'?row.state==='failed':!finalStates.includes(row.state));
   if(!parallelism||!rows.length)throw Error('没有符合条件的补跑项');
   this.transaction(db=>{
    db.prepare("UPDATE batches SET state='running',attempt=attempt+1,parallelism=?,error=NULL,revision=revision+1,updated=? WHERE id=?").run(parallelism,Date.now(),id);
    for(const {row,i} of rows){const next:PvtRow={bench:row.bench,condition:row.condition,...(row.sample!==undefined&&{sample:row.sample}),state:'waiting'};
     db.prepare('UPDATE batch_items SET state=?,data=? WHERE batch_id=? AND position=?').run(next.state,JSON.stringify(next),id,i);}
   });
   this.dispatchPvt(id,parallelism,frozen,rows);
   return this.summary(this.record(id)!);
  }
  if(!parallelism||!retryCount(batch.report,mode))throw Error('没有符合条件的补跑项');
  const plan=batch.kind==='sweep'?experimentJobs(batch.report.graph,batch.report.setup):createMontePlan(batch.report.graph,batch.report.setup);
  this.store().prepare("UPDATE batches SET state='running',attempt=attempt+1,parallelism=?,error=NULL,revision=revision+1,updated=? WHERE id=?")
   .run(parallelism,Date.now(),id);
  this.dispatch({...batch,parallelism},mode,plan);
  return this.summary(this.record(id)!);
 }

 stop(id:string){
  const batch=this.record(id);if(!batch)return null;
  const control=this.active.get(id);
  if(control&&!control.stop){
   this.store().prepare("UPDATE batches SET state='stopping',revision=revision+1,updated=? WHERE id=?").run(Date.now(),id);
   control.stop=true;
  }
  return this.summary(this.record(id)!);
 }

 private async saveMeasuredItem(id:string,position:number,item:Item,run:WorkbenchRun|undefined,durable:boolean){
  const payload=run&&durable&&run.result?await compress(JSON.stringify({...run,setup:undefined,buildId,courseVersion}),{level:1}):undefined;
  this.saveItem(id,position,item,run,payload);
 }
 private saveItem(id:string,position:number,item:Item,run?:WorkbenchRun,payload?:Buffer){
  this.transaction(db=>{
   db.prepare('UPDATE batch_items SET state=?,data=? WHERE batch_id=? AND position=?').run(item.state,JSON.stringify(item),id,position);
   db.prepare('UPDATE batches SET revision=revision+1,updated=? WHERE id=?').run(Date.now(),id);
   if(!run)return;
   const r=run.result,cells=r?r.rows.length*r.columns.length+
    (r.branchCurrents?.rows.length??0)*(r.branchCurrents?.rows[0]?.length??0):0;
   db.prepare('INSERT INTO batch_runs(batch_id,id,cells,data) VALUES (?,?,?,?)')
    .run(id,run.id,cells,payload??JSON.stringify({...run,setup:undefined,log:run.log?.slice(0,1048576),buildId,courseVersion}));
   const latest=db.prepare('SELECT sequence,cells FROM batch_runs WHERE batch_id=? ORDER BY sequence DESC LIMIT 9').all(id);
   let total=0;
   const evict=latest.findIndex((row,index)=>{total+=Number(row.cells);return index>=8||index>0&&total>500000;});
   if(evict>=0)db.prepare("DELETE FROM batch_runs WHERE batch_id=? AND sequence<=? AND typeof(data)='text'").run(id,latest[evict].sequence);
  });
 }

 private startPvt(id:string,cellId:string|null,parallelism:number,plan:PvtPlan){
  const header={name:plan.name,...(plan.sampling&&{sampling:plan.sampling,samplingProtocol}),modelVersion:pvtModelVersion,buildId,conditions:pvtConditions(plan),
   tests:plan.benches.map(({graph,...test})=>({...test,circuit:graph.title}))};
  const frozen={plan,header},rows=header.conditions.flatMap((_,condition)=>header.tests.flatMap((_,bench)=>Array.from({length:plan.sampling?.count??1},(_,i):PvtRow=>({condition,bench,...(plan.sampling&&{sample:i+1}),state:'waiting'}))));
  this.transaction(db=>{
   db.prepare('INSERT INTO batches VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)').run(id,'pvt',cellId??'',plan.name,now(),'running',1,1,parallelism,rows.length,null,JSON.stringify(frozen),Date.now());
   const insert=db.prepare('INSERT INTO batch_items VALUES (?,?,?,?)');
   rows.forEach((r,i)=>insert.run(id,i,r.state,JSON.stringify(r)));
  });
  this.dispatchPvt(id,parallelism,frozen,rows.map((row,i)=>({row,i})));
  return this.summary(this.record(id)!);
 }

 appendPvt(id:string,targets:unknown,parallelism:number){
  const stored=this.record(id);
  if(!stored)return null;
  if(stored.kind!=='pvt')throw Error('请选择 PVT × 失配批次。');
  if(!validateParallelism(parallelism))throw Error('请选择有效的并行数。');
  const reservation=this.transaction(db=>{
   const batch=this.record(id)!;
   const frozen=JSON.parse(batch.data) as FrozenPvt;
   const {header}=frozen;
   if(!header.sampling)throw Error('标称 PVT 矩阵无法追加失配样本。');
   const counts=conditionSampleCounts(header);
   const added=extensionTargets(targets,counts,header.tests.length,batch.total);
   if(!added.length)return null;
   if(!compatiblePvt(header))throw Error('求解版本已变化，请新建矩阵；原批次仍可回放。');
   if(this.active.has(id)||['running','stopping'].includes(batch.state))throw Error('请等待当前批次结束，再追加样本。');
   if(this.summary(batch).unfinished)throw Error('请先补跑未完成的样本，再追加新的编号。');
   const items:{row:PvtRow;i:number}[]=[];
   const insert=db.prepare('INSERT INTO batch_items VALUES (?,?,?,?)');
   for(const {condition,through} of added){
    for(let sample=counts[condition]+1;sample<=through;sample++){
     for(let bench=0;bench<header.tests.length;bench++){
      const row:PvtRow={condition,sample,bench,state:'waiting'},i=batch.total+items.length;
      insert.run(id,i,row.state,JSON.stringify(row));
      items.push({row,i});
     }
    }
   }
   header.samplingProtocol=samplingProtocol;
   (header.rounds??=[]).push({at:now(),targets:added});
   db.prepare("UPDATE batches SET data=?,total=?,state='running',attempt=attempt+1,revision=revision+1,parallelism=?,error=NULL,updated=? WHERE id=?")
    .run(JSON.stringify(frozen),batch.total+items.length,parallelism,Date.now(),id);
   return {frozen,items};
  });
  if(reservation)this.dispatchPvt(id,parallelism,reservation.frozen,reservation.items);
  return this.summary(this.record(id)!);
 }

 private dispatchPvt(id:string,parallelism:number,{plan,header}:FrozenPvt,items:{row:PvtRow;i:number}[]){
  const sampleCounts=conditionSampleCounts(header);
  const control={stop:false},drawPlans=new Map<string,{plan:ReturnType<typeof conditionMontePlan>;noise?:NoiseConfig}>();
  this.active.set(id,control);
  void (async()=>{
   try{
    await runSimulationBatch(items,parallelism,()=>control.stop,async({row,i})=>{
     const bench=plan.benches[row.bench],condition=header.conditions[row.condition];
     const next:PvtRow={condition:row.condition,bench:row.bench,...(row.sample!==undefined&&{sample:row.sample}),state:'running'};
     this.transaction(db=>{
      db.prepare('UPDATE batch_items SET state=?,data=? WHERE batch_id=? AND position=?').run('running',JSON.stringify(next),id,i);
      db.prepare('UPDATE batches SET revision=revision+1 WHERE id=?').run(id);
     });
     const point=[condition.corner,condition.voltage+' V',condition.temperature+' °C'].join(' · ');
     const run:PvtArtifact={id:crypto.randomUUID(),state:'failed',point:plan.sampling?point+' · 样本 #'+row.sample+' · seed '+plan.sampling.seed:point,label:bench.name,at:now(),buildId,courseVersion};
     let job:ReturnType<typeof pvtJob>|undefined;
     try{
      if(plan.sampling){
       const key=row.condition+'/'+row.bench;
       let cached=drawPlans.get(key);
       if(!cached){
        const base=pvtJob(bench,condition);
        cached={plan:conditionMontePlan(base.graph,{...plan.sampling,count:sampleCounts[row.condition]},bench.mismatchRules!),noise:base.noise};
        drawPlans.set(key,cached);
       }
       const mc=cached.plan;
       run.draw=pvtDraw(mc,row.sample!);
       job={graph:monteGraph(mc.graph,mc.setup,mc.parameters,run.draw.parameters.map(p=>p.value)),noise:cached.noise};
      }else job=pvtJob(bench,condition);
      run.result=await this.queuedSolve(job.graph,job.noise);
      run.state='done';run.at=run.result.at;
      if(bench.calculations?.length)next.calculations=measureCalculations(run.result,bench.calculations);
      try{next.value=pvtMeasure(run.result,bench);if(bench.configured)next.unit=computeOutput(run.result,bench.configured.output).metricUnit;next.state='done';}
      catch(error){next.state='invalid';next.error=textError(error);}
     }catch(error){
      next.state='failed';next.error=textError(error);
      run.error=next.error;run.log=(error as {log?:string}).log??next.error;
      if(job)try{run.netlist=(job.noise?compileNoise(job.graph,job.noise):compileSchematic(job.graph)).netlist;}catch{/* Validation failed before a deck was generated. */}
     }
     next.runId=run.id;
     const blob=await compress(JSON.stringify(run),{level:1});
     this.transaction(db=>{
      db.prepare('INSERT INTO batch_runs(batch_id,id,cells,data) VALUES (?,?,?,?)').run(id,run.id,0,blob);
      db.prepare('UPDATE batch_items SET state=?,data=? WHERE batch_id=? AND position=?').run(next.state,JSON.stringify(next),id,i);
      db.prepare('UPDATE batches SET revision=revision+1,updated=? WHERE id=?').run(Date.now(),id);
     });
    });
    const summary=this.summary(this.record(id)!);
    this.finish(id,control.stop?'stopped':summary.unfinished?'interrupted':'complete',null);
   }catch(error){this.finish(id,'interrupted',textError(error));}
   finally{this.active.delete(id);}
  })();
 }

 private async queuedSolve(graph:Schematic,noise?:NoiseConfig){
  for(;;){
   try{return await this.queue.submit(()=>this.solve(graph,noise)).completion;}
   catch(error){if(!(error instanceof QueueFull))throw error;await delay(100);}
  }
 }

 private dispatch(batch:Exclude<ManagedBatch,{kind:'pvt'}>,retry:RetryMode|'all',plan:ReturnType<typeof experimentJobs>|ReturnType<typeof createMontePlan>){
  const {id,parallelism}=batch,control={stop:false};
  this.active.set(id,control);
  const selected=(item:Item)=>retry==='all'||(retry==='failed'?item.state==='failed':!finalStates.includes(item.state));
  const items=batch.kind==='sweep'?batch.report.rows:batch.report.samples;
  let logBudget=200000-(batch.kind==='monte'?batch.report.samples.reduce((sum,sample)=>sum+sample.jobs.reduce((n,job)=>n+(job.log?.length??0),0),0):0);
  const keepLog=(raw:string)=>{
   const log=raw.slice(0,Math.max(0,Math.min(8192,logBudget)));logBudget-=log.length;return log;
  };
  void (async()=>{
   try{
    await runSimulationBatch(items.map((item,position)=>({item,position})).filter(({item})=>selected(item)),parallelism,()=>control.stop,async ({item,position})=>{
     if('jobId' in item){
      if(!('jobs' in plan))throw Error('扫描计划与任务不匹配');
      const job=plan.jobs[position],base={id:crypto.randomUUID(),label:job.label,point:job.point};
      this.saveItem(id,position,{...item,state:'running',runId:undefined,error:undefined});
      let run:WorkbenchRun, row:SweepRow;
      try{
       const result=await this.queuedSolve(job.graph);
       const calculations=measureCalculations(result,batch.report.setup.calculations);
       row={...item,...(calculations.length>0&&{calculations}),state:'done',metrics:measureSweepPoint(result,batch.report.setup.outputs),runId:base.id,error:undefined};
       run={...base,state:'done',at:result.at,result};
      }catch(error){
       const message=textError(error).slice(0,2000);
       row={...item,state:'failed',metrics:[],runId:base.id,error:message};
       run={...base,state:'failed',at:now(),error:message,log:(error as {log?:string})?.log??message};
      }
      await this.saveMeasuredItem(id,position,row,run,!!row.calculations?.length);
     }else{
      if('jobs' in plan)throw Error('蒙特卡洛计划与任务不匹配');
      logBudget+=item.jobs.filter(job=>job.state==='failed').reduce((sum,job)=>sum+(job.log?.length??0),0);
      const sample=await solveMonteSample(plan,item,{solve:graph=>this.queuedSolve(graph),keepLog,onProgress:(progress,run)=>this.saveMeasuredItem(id,position,progress,run,!!run?.result&&!!plan.setup.calculations?.some(d=>d.analysis===run.result!.analysis.kind))});
      this.saveItem(id,position,sample);
     }
    });
    const summary=this.summary(this.record(id)!);
    const partial=batch.state==='stopped'?'stopped':'interrupted';
    this.finish(id,control.stop?'stopped':summary.unfinished?partial:'complete',null);
   }catch(error){
    try{this.finish(id,'interrupted',textError(error).slice(0,2000));}
    catch(failure){console.error('Workbench batch checkpoint failure',failure);}
   }finally{this.active.delete(id);}
  })();
 }

 private finish(id:string,state:BatchState,error:string|null){
  this.transaction(db=>{
   db.prepare('UPDATE batches SET state=?,error=?,revision=revision+1,updated=? WHERE id=?').run(state,error,Date.now(),id);
   const batch=this.record(id)!;
   db.prepare(`DELETE FROM batches WHERE id IN (SELECT id FROM batches WHERE cell_id=? AND kind=?
    AND state NOT IN ('running','stopping') ORDER BY updated DESC,rowid DESC LIMIT -1 OFFSET ?)`)
    .run(batch.cell_id,batch.kind,batch.kind==='sweep'?6:3);
  });
 }
}

export function validateBatchCell(value:unknown){
 if(value===null||value===undefined||value==='')return null;
 if(typeof value!=='string'||!/^[\w-]{1,100}$/.test(value))throw Error('工程单元标识无效');
 return value;
}

export function validateRetryMode(value:unknown):RetryMode{
 if(value==='failed'||value==='unfinished')return value;
 throw Error('请选择补跑求解失败项或未完成项');
}
