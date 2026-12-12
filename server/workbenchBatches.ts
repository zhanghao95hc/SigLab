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
import { DatabaseSync, backup } from 'node:sqlite';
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
import { QueueFull, SimulationQueue, type SimulationJob } from './simulationQueue.ts';
import { validateWorkbenchBatchArchive, maxWorkbenchBatchArchiveBytes } from '../src/workbenchBatchArchive.ts';
import type { WorkbenchBatchArchive } from '../src/workbenchBatchArchive.ts';
import { batchArchiveFingerprint, openBatchArchiveDatabase, openValidatedBatchDatabase, validateArchivedRun, validateBatchRecord } from './workbenchBatchArchive.ts';
import { compatibleSimulationProvenance, validateSimulationProvenance } from '../src/simulationProvenance.ts';
import type { SimulationProvenance } from '../src/simulationProvenance.ts';
import { physicalPvtDraw, physicalSampleProtocol } from '../src/physicalSamples.ts';
import { estimateSchematicMemory } from './simulationResources.ts';

// Bump the protocol for numerical changes to the corner mapping, draws or measurement windows.
const samplingProtocol=monteAlgorithm+'/edu-pvt-measure-v1';
const physicalSamplingProtocol=physicalSampleProtocol+'/edu-pvt-measure-v1';
const pvtProtocol=(plan:Pick<PvtPlan,'physicalSamples'>)=>plan.physicalSamples?physicalSamplingProtocol:samplingProtocol;
const pvtProvenance=(current:SimulationProvenance,physical:boolean)=>({...current,modelVersion:pvtModelVersion,...(physical&&{samplingVersion:physicalSampleProtocol})});
const legacyProtocols=new Map([
 ['5871ef7b64da9eeaebd76c57','signal-lab-mc-v1/edu-pvt-measure-v1'],
 ['9f723ee835468390dff3b0df','signal-lab-mc-v1/edu-pvt-measure-v1'],
]);
function compatiblePvt(header:FrozenPvt['header'],current?:SimulationProvenance){
 const protocol=header.samplingProtocol??legacyProtocols.get(header.buildId);
 if(current)return header.modelVersion===pvtModelVersion&&(!header.sampling||protocol===pvtProtocol(header)||!protocol&&header.buildId===current.buildId)&&
  compatibleSimulationProvenance(header.provenance,pvtProvenance(current,!!header.physicalSamples),header.buildId);
 return header.modelVersion===pvtModelVersion&&(header.buildId===buildId||!!header.sampling&&protocol===pvtProtocol(header));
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
const GiB=1024**3;
export class BatchStorageQuota extends Error {
 constructor(used:number,limit:number){super('本地批次存储配额不足（已用 '+(used/1024/1024).toFixed(1)+' MiB，上限 '+(limit/1024/1024).toFixed(1)+' MiB）。已完成样本保留；可归档后提高 SIGNAL_LAB_STORAGE_MB 并补跑未完成项。');this.name='BatchStorageQuota';}
}
function storageLimit(input?:number){
 const mb=Number(process.env.SIGNAL_LAB_STORAGE_MB),limit=input??(Number.isFinite(mb)&&mb>0?Math.floor(mb*1024*1024):8*GiB);
 if(!Number.isSafeInteger(limit)||limit<1)throw Error('本地存储配额需为正整数字节数');
 return limit;
}

export class WorkbenchBatches {
 private db?:DatabaseSync;
 private readonly active=new Map<string,AbortController>();
 private readonly filename:string;
 private readonly queue:SimulationQueue;
 private readonly solve:(graph:Schematic,noise?:NoiseConfig)=>Promise<CircuitResult>;
 private readonly provenance?:SimulationProvenance;
 private readonly storageLimitBytes:number;

 constructor(filename:string,queue:SimulationQueue,solve:(graph:Schematic,noise?:NoiseConfig)=>Promise<CircuitResult>,provenance?:SimulationProvenance,storageLimitBytes?:number){
  this.filename=filename;this.queue=queue;this.solve=solve;
  this.provenance=provenance&&validateSimulationProvenance(provenance);
  this.storageLimitBytes=storageLimit(storageLimitBytes);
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

 private usedStorageBytes(){
  const db=this.store(),pages=Number(db.prepare('PRAGMA page_count').get()!.page_count),pageSize=Number(db.prepare('PRAGMA page_size').get()!.page_size),freePages=Number(db.prepare('PRAGMA freelist_count').get()!.freelist_count);
  return (pages-freePages)*pageSize;
 }

 private requireStorage(additional=1){
  const used=this.usedStorageBytes();
  if(used+additional>this.storageLimitBytes)throw new BatchStorageQuota(used,this.storageLimitBytes);
 }

 private storageTransaction<T>(work:(db:DatabaseSync)=>T,metadataOnly=false):T{
  const before=this.usedStorageBytes();
  if(!metadataOnly)this.requireStorage();
  return this.transaction(db=>{
   const result=work(db);
   const after=this.usedStorageBytes();
   if(after>this.storageLimitBytes&&(!metadataOnly||after>before))throw new BatchStorageQuota(after,this.storageLimitBytes);
   return result;
  });
 }

 private batchPayloadBytes(db:DatabaseSync,id:string,schema='main'){
  if(!['main','batch_archive_import'].includes(schema))throw Error('数据库范围无效');
  const row=db.prepare(`SELECT (SELECT COALESCE(SUM(length(CAST(data AS BLOB))),0) FROM ${schema}.batches WHERE id=?)+
   (SELECT COALESCE(SUM(length(CAST(data AS BLOB))),0) FROM ${schema}.batch_items WHERE batch_id=?)+
   (SELECT COALESCE(SUM(length(CAST(data AS BLOB))),0) FROM ${schema}.batch_runs WHERE batch_id=?) AS bytes`).get(id,id,id)!;
  return Number(row.bytes);
 }

 private record(id:string){
  return this.store().prepare('SELECT * FROM batches WHERE id=?').get(id) as StoredBatch|undefined;
 }

 storageUsage(){
  const db=this.store(),pages=Number(db.prepare('PRAGMA page_count').get()!.page_count),pageSize=Number(db.prepare('PRAGMA page_size').get()!.page_size),freePages=Number(db.prepare('PRAGMA freelist_count').get()!.freelist_count);
  const count=db.prepare('SELECT (SELECT COUNT(*) FROM batches) AS batches,(SELECT COUNT(*) FROM batch_runs) AS runs').get()!;
  return {bytes:pages*pageSize,reusableBytes:freePages*pageSize,usedBytes:(pages-freePages)*pageSize,limitBytes:this.storageLimitBytes,batches:Number(count.batches),runs:Number(count.runs)};
 }

 async snapshotDatabase(destination:string){
  if(path.resolve(destination)===path.resolve(this.filename))throw Error('归档目标应与运行数据库不同');
  mkdirSync(path.dirname(destination),{recursive:true});
  await backup(this.store(),destination);
 }

 validateDatabaseArchive(filename:string){
  const {db,summary}=openValidatedBatchDatabase(filename);db.close();return summary;
 }

 importDatabaseArchive(filename:string){
  this.validateDatabaseArchive(filename);
  return this.importValidatedDatabaseArchive(filename);
 }

 // Only call after deep validation of the service-owned, immutable staging file.
 importValidatedDatabaseArchive(filename:string){
  const checked=openBatchArchiveDatabase(filename);checked.close();
  const db=this.store();
  db.exec('PRAGMA trusted_schema=OFF');
  db.prepare('ATTACH DATABASE ? AS batch_archive_import').run(filename);
  try{
   return this.transaction(db=>{
    const importedIds:string[]=[],existingIds:string[]=[];
    const source=db.prepare('SELECT id FROM batch_archive_import.batches ORDER BY rowid').all();
    const newIds=source.map(row=>String(row.id)).filter(id=>!this.record(id));
    if(newIds.length)this.requireStorage(newIds.reduce((n,id)=>n+this.batchPayloadBytes(db,id,'batch_archive_import'),0));
    for(const row of source){
     const id=String(row.id);
     if(this.record(id)){
      if(this.active.has(id)||batchArchiveFingerprint(db,id)!==batchArchiveFingerprint(db,id,'batch_archive_import'))throw Error('同编号批次已有不同内容，请使用独立数据目录恢复：'+id);
      existingIds.push(id);continue;
     }
     db.prepare(`INSERT INTO batches SELECT id,kind,cell_id,name,at,
      CASE WHEN state IN ('running','stopping') THEN 'interrupted' ELSE state END,
      revision,attempt,parallelism,total,error,data,updated FROM batch_archive_import.batches WHERE id=?`).run(id);
     db.prepare('INSERT INTO batch_items SELECT * FROM batch_archive_import.batch_items WHERE batch_id=?').run(id);
     db.prepare('INSERT INTO batch_runs(batch_id,id,cells,data) SELECT batch_id,id,cells,data FROM batch_archive_import.batch_runs WHERE batch_id=? ORDER BY sequence').run(id);
     importedIds.push(id);
    }
    if(importedIds.length)this.requireStorage(0);
    return {importedIds,existingIds};
   });
  }finally{db.exec('DETACH DATABASE batch_archive_import');}
 }

 exportArchive():WorkbenchBatchArchive{
  const result=this.transaction(db=>{
   const size=db.prepare(`SELECT (SELECT COALESCE(SUM(length(data)),0) FROM batches)+
    (SELECT COALESCE(SUM(length(data)),0) FROM batch_items)+
    (SELECT COALESCE(SUM(CASE WHEN typeof(data)='text' THEN length(data) ELSE 4*((length(data)+2)/3) END),0) FROM batch_runs) AS bytes`).get()!;
   if(Number(size.bytes)>maxWorkbenchBatchArchiveBytes)throw Error('JSON 批次归档超过 64 MiB，请使用完整项目归档');
   return {format:'signal-lab-batch-archive' as const,version:1 as const,at:now(),
   batches:(db.prepare('SELECT * FROM batches ORDER BY rowid').all() as StoredBatch[]).map(batch=>({batch,
    items:db.prepare('SELECT position,state,data FROM batch_items WHERE batch_id=? ORDER BY position').all(batch.id) as StoredItem[],
    runs:db.prepare('SELECT id,cells,data FROM batch_runs WHERE batch_id=? ORDER BY sequence').all(batch.id).map(run=>({id:String(run.id),cells:Number(run.cells),
     encoding:typeof run.data==='string'?'json' as const:'gzip-base64' as const,data:typeof run.data==='string'?run.data:Buffer.from(run.data as Uint8Array).toString('base64')})),
   }))};});
  if(Buffer.byteLength(JSON.stringify(result))>maxWorkbenchBatchArchiveBytes)throw Error('JSON 批次归档超过 64 MiB，请使用完整项目归档');
  return result;
 }

 validateArchive(raw:unknown){
  const archive=validateWorkbenchBatchArchive(raw);
  for(const entry of archive.batches){
   const context=validateBatchRecord(entry.batch,entry.items),ids=new Set<string>();
   for(const run of entry.runs){
    const data=run.encoding==='json'?run.data:Buffer.from(run.data,'base64');
    if(run.encoding==='gzip-base64'&&Buffer.from(data).toString('base64')!==run.data)throw Error('原始波形编码无效');
    validateArchivedRun(run.id,run.cells,data,context);ids.add(run.id);
   }
   if(context.rows?.some(row=>row.runId&&!ids.has(row.runId)))throw Error('PVT 归档缺少所引用的原始运行');
  }
  return archive;
 }

 importArchive(raw:unknown){
  const archive=this.validateArchive(raw);
  // The same database import path supplies collision detection and atomicity for both formats.
  const temporary=new WorkbenchBatches(':memory:',this.queue,this.solve,this.provenance);
  try{
   temporary.transaction(db=>{
    for(const {batch,items,runs}of archive.batches){
     db.prepare('INSERT INTO batches VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)').run(batch.id,batch.kind,batch.cell_id,batch.name,batch.at,batch.state,batch.revision,batch.attempt,batch.parallelism,batch.total,batch.error,batch.data,batch.updated);
     for(const item of items)db.prepare('INSERT INTO batch_items VALUES (?,?,?,?)').run(batch.id,item.position,item.state,item.data);
     for(const run of runs)db.prepare('INSERT INTO batch_runs(batch_id,id,cells,data) VALUES (?,?,?,?)').run(batch.id,run.id,run.cells,run.encoding==='json'?run.data:Buffer.from(run.data,'base64'));
    }
   });
   return this.transaction(db=>{
    const importedIds:string[]=[],existingIds:string[]=[];
    const newIds=archive.batches.map(e=>e.batch.id).filter(id=>!this.record(id));
    if(newIds.length)this.requireStorage(newIds.reduce((n,id)=>n+this.batchPayloadBytes(temporary.store(),id),0));
    for(const {batch,items,runs}of archive.batches){
     if(this.record(batch.id)){
      if(this.active.has(batch.id)||batchArchiveFingerprint(db,batch.id)!==batchArchiveFingerprint(temporary.store(),batch.id))throw Error('同编号批次已有不同内容，请使用独立数据目录恢复：'+batch.id);
      existingIds.push(batch.id);continue;
     }
     const state=batch.state==='running'||batch.state==='stopping'?'interrupted':batch.state;
     db.prepare('INSERT INTO batches VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)').run(batch.id,batch.kind,batch.cell_id,batch.name,batch.at,state,batch.revision,batch.attempt,batch.parallelism,batch.total,batch.error,batch.data,batch.updated);
     for(const item of items)db.prepare('INSERT INTO batch_items VALUES (?,?,?,?)').run(batch.id,item.position,item.state,item.data);
     for(const run of runs)db.prepare('INSERT INTO batch_runs(batch_id,id,cells,data) VALUES (?,?,?,?)').run(batch.id,run.id,run.cells,run.encoding==='json'?run.data:Buffer.from(run.data,'base64'));
     importedIds.push(batch.id);
    }
    if(importedIds.length)this.requireStorage(0);
    return {importedIds,existingIds};
   });
  }finally{temporary.close();}
 }

 private assertCompatible(report:{buildId:string;provenance?:SimulationProvenance}){
  const compatible=this.provenance?compatibleSimulationProvenance(report.provenance,this.provenance,report.buildId):report.buildId===buildId;
  if(!compatible)throw Error('求解、模型或测量版本已变化，请新建批次；原结果仍可回放。');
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
   this.assertCompatible(report);
   retry=validateRetryMode(input.retry);
   if(!retryCount(report,retry))throw Error('没有符合条件的补跑项');
  }else{
   const graph=validateSchematic(input.graph),setup=validateExperiment(input.setup);
   if(kind==='sweep'){
    if(!setup.sweep.enabled)throw Error('请先启用参数扫描');
    const plan=experimentJobs(graph,setup);
    report=newSweepReport(plan.nominal,setup,plan.jobs,cellId,buildId,courseVersion,this.provenance);
   }else report=newMonteReport(createMontePlan(graph,setup),id,now(),buildId,courseVersion,this.provenance);
  }
  // Validate the frozen plan before accepting the job, including imported historical reports.
  const plan=isSweep(report)?experimentJobs(report.graph,report.setup):createMontePlan(report.graph,report.setup);
  const items=isSweep(report)?report.rows:report.samples;
  const data={...report,id,...(isSweep(report)?{cellId,rows:undefined}:{samples:undefined})};
  this.storageTransaction(db=>{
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
   if(!compatiblePvt(frozen.header,this.provenance))throw Error('求解版本已变化，请新建矩阵；原批次仍可回放。');
   const rows=batch.report.rows.map((row,i)=>({row,i})).filter(({row})=>mode==='failed'?row.state==='failed':!finalStates.includes(row.state));
   if(!parallelism||!rows.length)throw Error('没有符合条件的补跑项');
   this.storageTransaction(db=>{
    db.prepare("UPDATE batches SET state='running',attempt=attempt+1,parallelism=?,error=NULL,revision=revision+1,updated=? WHERE id=?").run(parallelism,Date.now(),id);
    for(const {row,i} of rows){const next:PvtRow={bench:row.bench,condition:row.condition,...(row.sample!==undefined&&{sample:row.sample}),state:'waiting'};
     db.prepare('UPDATE batch_items SET state=?,data=? WHERE batch_id=? AND position=?').run(next.state,JSON.stringify(next),id,i);}
   });
   this.dispatchPvt(id,parallelism,frozen,rows);
   return this.summary(this.record(id)!);
  }
  this.assertCompatible(batch.report);
  if(!parallelism||!retryCount(batch.report,mode))throw Error('没有符合条件的补跑项');
  const plan=batch.kind==='sweep'?experimentJobs(batch.report.graph,batch.report.setup):createMontePlan(batch.report.graph,batch.report.setup);
  this.storageTransaction(db=>db.prepare("UPDATE batches SET state='running',attempt=attempt+1,parallelism=?,error=NULL,revision=revision+1,updated=? WHERE id=?")
   .run(parallelism,Date.now(),id));
  this.dispatch({...batch,parallelism},mode,plan);
  return this.summary(this.record(id)!);
 }

 stop(id:string){
  const batch=this.record(id);if(!batch)return null;
  const control=this.active.get(id);
  if(control&&!control.signal.aborted){
   this.store().prepare("UPDATE batches SET state='stopping',revision=revision+1,updated=? WHERE id=?").run(Date.now(),id);
   control.abort();
  }
  return this.summary(this.record(id)!);
 }

 private async saveMeasuredItem(id:string,position:number,item:Item,run:WorkbenchRun|undefined,durable:boolean){
  const payload=run&&durable&&run.result?await compress(JSON.stringify({...run,setup:undefined,buildId,courseVersion,...(this.provenance&&{provenance:this.provenance})}),{level:1}):undefined;
  this.saveItem(id,position,item,run,payload);
 }
 private saveItem(id:string,position:number,item:Item,run?:WorkbenchRun,payload?:Buffer){
  this.storageTransaction(db=>{
   db.prepare('UPDATE batch_items SET state=?,data=? WHERE batch_id=? AND position=?').run(item.state,JSON.stringify(item),id,position);
   db.prepare('UPDATE batches SET revision=revision+1,updated=? WHERE id=?').run(Date.now(),id);
   if(!run)return;
   const r=run.result,cells=r?r.rows.length*r.columns.length+
    (r.branchCurrents?.rows.length??0)*(r.branchCurrents?.rows[0]?.length??0):0;
   db.prepare('INSERT INTO batch_runs(batch_id,id,cells,data) VALUES (?,?,?,?)')
    .run(id,run.id,cells,payload??JSON.stringify({...run,setup:undefined,log:run.log?.slice(0,1048576),buildId,courseVersion,...(this.provenance&&{provenance:this.provenance})}));
  },!run);
 }

 private startPvt(id:string,cellId:string|null,parallelism:number,plan:PvtPlan){
  const header={name:plan.name,...(plan.physicalSamples&&{physicalSamples:plan.physicalSamples}),...(plan.sampling&&{sampling:plan.sampling,samplingProtocol:pvtProtocol(plan)}),modelVersion:pvtModelVersion,buildId,
   ...(this.provenance&&{provenance:pvtProvenance(this.provenance,!!plan.physicalSamples)}),conditions:pvtConditions(plan),
   tests:plan.benches.map(({graph,...test})=>({...test,circuit:graph.title}))};
  const frozen={plan,header},rows=header.conditions.flatMap((_,condition)=>header.tests.flatMap((_,bench)=>Array.from({length:plan.sampling?.count??1},(_,i):PvtRow=>({condition,bench,...(plan.sampling&&{sample:i+1}),state:'waiting'}))));
  this.storageTransaction(db=>{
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
   this.requireStorage();
   if(!compatiblePvt(header,this.provenance))throw Error('求解版本已变化，请新建矩阵；原批次仍可回放。');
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
   header.samplingProtocol=pvtProtocol(header);
   (header.rounds??=[]).push({at:now(),targets:added});
   db.prepare("UPDATE batches SET data=?,total=?,state='running',attempt=attempt+1,revision=revision+1,parallelism=?,error=NULL,updated=? WHERE id=?")
    .run(JSON.stringify(frozen),batch.total+items.length,parallelism,Date.now(),id);
   this.requireStorage(0);
   return {frozen,items};
  });
  if(reservation)this.dispatchPvt(id,parallelism,reservation.frozen,reservation.items);
  return this.summary(this.record(id)!);
 }

 private dispatchPvt(id:string,parallelism:number,{plan,header}:FrozenPvt,items:{row:PvtRow;i:number}[]){
  const sampleCounts=conditionSampleCounts(header);
  const control=new AbortController(),drawPlans=new Map<string,{plan:ReturnType<typeof conditionMontePlan>;noise?:NoiseConfig}>();
  const physicalBases=new Map<string,ReturnType<typeof pvtJob>>();
  this.active.set(id,control);
  void (async()=>{
   try{
    await runSimulationBatch(items,parallelism,()=>control.signal.aborted,async({row,i})=>{
     const bench=plan.benches[row.bench],condition=header.conditions[row.condition];
     const next:PvtRow={condition:row.condition,bench:row.bench,...(row.sample!==undefined&&{sample:row.sample}),state:'running'};
     this.storageTransaction(db=>{
      db.prepare('UPDATE batch_items SET state=?,data=? WHERE batch_id=? AND position=?').run('running',JSON.stringify(next),id,i);
      db.prepare('UPDATE batches SET revision=revision+1 WHERE id=?').run(id);
     },true);
     const point=[condition.corner,condition.voltage+' V',condition.temperature+' °C'].join(' · ');
     const run:PvtArtifact={id:crypto.randomUUID(),state:'failed',point:plan.sampling?point+' · 样本 #'+row.sample+' · seed '+plan.sampling.seed:point,label:bench.name,at:now(),buildId,courseVersion,
      ...(this.provenance&&{provenance:pvtProvenance(this.provenance,!!plan.physicalSamples)})};
     let job:ReturnType<typeof pvtJob>|undefined;
     try{
      if(plan.sampling&&plan.physicalSamples){
       const key=row.condition+'/'+row.bench;
       let base=physicalBases.get(key);
       if(!base){base=pvtJob(bench,condition);physicalBases.set(key,base);}
       const sampled=physicalPvtDraw(base.graph,plan.physicalSamples,bench.physicalMapping!,{...plan.sampling,count:sampleCounts[row.condition]},row.sample!);
       run.draw=sampled.draw;job={graph:sampled.graph,noise:base.noise};
      }else if(plan.sampling){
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
      run.result=await this.queuedSolve(job.graph,control.signal,job.noise);
      if(run.provenance)run.result={...run.result,provenance:run.provenance};
      run.state='done';run.at=run.result.at;
      if(bench.calculations?.length)next.calculations=measureCalculations(run.result,bench.calculations);
      try{next.value=pvtMeasure(run.result,bench);if(bench.configured)next.unit=computeOutput(run.result,bench.configured.output).metricUnit;next.state='done';}
      catch(error){next.state='invalid';next.error=textError(error);}
     }catch(error){
      if(control.signal.aborted&&error===control.signal.reason)return;
      next.state='failed';next.error=textError(error);
      run.error=next.error;run.log=(error as {log?:string}).log??next.error;
      if(job)try{run.netlist=(job.noise?compileNoise(job.graph,job.noise):compileSchematic(job.graph)).netlist;}catch{/* Validation failed before a deck was generated. */}
     }
     next.runId=run.id;
     const blob=await compress(JSON.stringify(run),{level:1});
     this.storageTransaction(db=>{
      db.prepare('INSERT INTO batch_runs(batch_id,id,cells,data) VALUES (?,?,?,?)').run(id,run.id,0,blob);
      db.prepare('UPDATE batch_items SET state=?,data=? WHERE batch_id=? AND position=?').run(next.state,JSON.stringify(next),id,i);
      db.prepare('UPDATE batches SET revision=revision+1,updated=? WHERE id=?').run(Date.now(),id);
     });
    });
    const summary=this.summary(this.record(id)!);
    this.finish(id,control.signal.aborted?'stopped':summary.unfinished?'interrupted':'complete',null);
   }catch(error){this.finish(id,'interrupted',textError(error));}
   finally{this.active.delete(id);}
  })();
 }

 private async queuedSolve(graph:Schematic,signal:AbortSignal,noise?:NoiseConfig,finishDraw=false){
  const bytes=estimateSchematicMemory(graph);
  for(;;){
   // Finish an in-flight Monte Carlo draw only when its next analysis can
   // start immediately. A stop must never wait for more memory or a slot.
   const finishNow=finishDraw&&signal.aborted;
   if(!finishNow)signal.throwIfAborted();
   this.requireStorage();
   let job:SimulationJob<CircuitResult>;
   try{
    job=this.queue.submit(async()=>{
     // Cancelling a queued sibling can free a slot before this job's listener runs.
     if(!finishNow)signal.throwIfAborted();
     return this.solve(graph,noise);
    },1,bytes);
   }catch(error){
    if(!(error instanceof QueueFull))throw error;
    signal.throwIfAborted();
    await delay(100);
    continue;
   }
   // Let ngspice finish a started analysis and persist its actual outcome.
   const cancelWaiting=()=>this.queue.cancel(job,true);
   if(signal.aborted)cancelWaiting();
   else signal.addEventListener('abort',cancelWaiting,{once:true});
   try{
    const result=await job.completion;
    return this.provenance&&!result.provenance?{...result,provenance:this.provenance}:result;
   }catch(error){
    if(job.state==='cancelled')signal.throwIfAborted();
    throw error;
   }finally{signal.removeEventListener('abort',cancelWaiting);}
  }
 }

 private dispatch(batch:Exclude<ManagedBatch,{kind:'pvt'}>,retry:RetryMode|'all',plan:ReturnType<typeof experimentJobs>|ReturnType<typeof createMontePlan>){
  const {id,parallelism}=batch,control=new AbortController();
  this.active.set(id,control);
  const selected=(item:Item)=>retry==='all'||(retry==='failed'?item.state==='failed':!finalStates.includes(item.state));
  const items=batch.kind==='sweep'?batch.report.rows:batch.report.samples;
  let logBudget=200000-(batch.kind==='monte'?batch.report.samples.reduce((sum,sample)=>sum+sample.jobs.reduce((n,job)=>n+(job.log?.length??0),0),0):0);
  const keepLog=(raw:string)=>{
   const log=raw.slice(0,Math.max(0,Math.min(8192,logBudget)));logBudget-=log.length;return log;
  };
  void (async()=>{
   try{
    await runSimulationBatch(items.map((item,position)=>({item,position})).filter(({item})=>selected(item)),parallelism,()=>control.signal.aborted,async ({item,position})=>{
     if('jobId' in item){
      if(!('jobs' in plan))throw Error('扫描计划与任务不匹配');
      const job=plan.jobs[position],base={id:crypto.randomUUID(),label:job.label,point:job.point};
      this.saveItem(id,position,{...item,state:'running',runId:undefined,error:undefined});
      let run:WorkbenchRun, row:SweepRow;
      try{
       const result=await this.queuedSolve(job.graph,control.signal);
       const calculations=measureCalculations(result,batch.report.setup.calculations);
       row={...item,...(calculations.length>0&&{calculations}),state:'done',metrics:measureSweepPoint(result,batch.report.setup.outputs),runId:base.id,error:undefined};
       run={...base,state:'done',at:result.at,result};
      }catch(error){
       if(control.signal.aborted&&error===control.signal.reason)return;
       const message=textError(error).slice(0,2000);
       row={...item,state:'failed',metrics:[],runId:base.id,error:message};
       run={...base,state:'failed',at:now(),error:message,log:(error as {log?:string})?.log??message};
      }
      await this.saveMeasuredItem(id,position,row,run,!!row.calculations?.length);
     }else{
      if('jobs' in plan)throw Error('蒙特卡洛计划与任务不匹配');
      logBudget+=item.jobs.filter(job=>job.state==='failed').reduce((sum,job)=>sum+(job.log?.length??0),0);
      let drawStarted=false;
      const sample=await solveMonteSample(plan,item,{
       signal:control.signal,provenance:this.provenance,solve:graph=>this.queuedSolve(graph,control.signal,undefined,drawStarted),keepLog,
       onProgress:(progress,run)=>{
        if(run)drawStarted=true;
        return this.saveMeasuredItem(id,position,progress,run,!!run?.result&&!!plan.setup.calculations?.some(d=>d.analysis===run.result!.analysis.kind));
       },
      });
      this.saveItem(id,position,sample);
     }
    });
    const summary=this.summary(this.record(id)!);
    const partial=batch.state==='stopped'?'stopped':'interrupted';
    this.finish(id,control.signal.aborted?'stopped':summary.unfinished?partial:'complete',null);
   }catch(error){
    try{this.finish(id,'interrupted',textError(error).slice(0,2000));}
    catch(failure){console.error('Workbench batch checkpoint failure',failure);}
   }finally{this.active.delete(id);}
  })();
 }

 private finish(id:string,state:BatchState,error:string|null){
  this.transaction(db=>{
   db.prepare('UPDATE batches SET state=?,error=?,revision=revision+1,updated=? WHERE id=?').run(state,error,Date.now(),id);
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
