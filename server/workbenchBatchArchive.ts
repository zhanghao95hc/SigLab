import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { DatabaseSync } from 'node:sqlite';
import { validateArchivedBatch, validateArchivedBatchItem } from '../src/workbenchBatchArchive.ts';
import type { ArchivedBatch, ArchivedBatchItem } from '../src/workbenchBatchArchive.ts';
import { validateMonteReport, monteValues, monteGraph } from '../src/monteCarlo.ts';
import { conditionSampleCounts, extensionTargets, conditionMontePlan, pvtDraw } from '../src/pvtMismatch.ts';
import { pvtConditions, pvtJob, validatePvtPlan } from '../src/workbenchPvt.ts';
import type { PvtPlan, PvtReport, PvtRow } from '../src/workbenchPvt.ts';
import { validateSweepReports } from '../src/workbenchSweep.ts';
import { validateCircuitResult } from '../src/workbenchHistoryModel.ts';
import { validateExperiment } from '../src/workbenchExperiment.ts';
import { validateBatchMeasurements } from '../src/batchCalculations.ts';
import { validateSimulationProvenance } from '../src/simulationProvenance.ts';
import { batchIdPattern } from '../src/workbenchBatches.ts';
import { physicalPvtDraw, physicalSampleProtocol } from '../src/physicalSamples.ts';

export const maxArchivedRunBytes=256*1024*1024;
export type FrozenPvt={plan:PvtPlan;header:Omit<PvtReport,'rows'>};
type Context={batch:ArchivedBatch;items:ArchivedBatchItem[];frozen?:FrozenPvt;rows?:PvtRow[]};
const record=(v:unknown)=>{if(!v||typeof v!=='object'||Array.isArray(v))throw Error('批次冻结快照无效');return v as Record<string,any>;};
const finite=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);
const date=(v:unknown)=>typeof v==='string'&&v.length<=40&&Number.isFinite(Date.parse(v));
const text=(v:unknown,max=1048576)=>typeof v==='string'&&v.length<=max;
const canonical=(v:unknown)=>JSON.stringify(v,(_key,value)=>value&&typeof value==='object'&&!Array.isArray(value)?Object.fromEntries(Object.entries(value).sort(([a],[b])=>a.localeCompare(b))):value);
const finalStates=['done','failed','invalid'];

export function validateBatchRecord(raw:unknown,rawItems:unknown[]):Context{
 const batch=validateArchivedBatch(raw),items=rawItems.map(validateArchivedBatchItem);
 if(items.length!==batch.total)throw Error('批次归档缺少任务');
 const data=record(JSON.parse(batch.data)),rows=items.map(item=>{
  const row=record(JSON.parse(item.data));
  if(row.state!==item.state)throw Error('批次任务状态与索引不一致');
  if(batch.state==='complete'&&!finalStates.includes(row.state))throw Error('已完成批次仍含未完成任务');
  return row;
 });
 if(batch.kind==='sweep'){
  if(data.id!==batch.id||data.cellId!==(batch.cell_id||null))throw Error('扫描批次标识不一致');
  // SQLite keeps the last per-row checkpoint when the batch stops, as get() does on replay.
  const restoredRows=batch.state==='stopped'
   ? rows.map(row=>row.state==='waiting'||row.state==='running'?{...row,state:'stopped'}:row)
   : rows;
  validateSweepReports([{...data,state:batch.state==='running'||batch.state==='stopping'?'interrupted':batch.state,rows:restoredRows}]);
  return {batch,items};
 }
 if(batch.kind==='monte'){
  if(data.id!==batch.id)throw Error('蒙特卡洛批次标识不一致');
  validateMonteReport({...data,state:batch.state==='stopping'?'running':batch.state,samples:rows});
  return {batch,items};
 }
 const plan=validatePvtPlan(data.plan),header=record(data.header) as FrozenPvt['header'];
 if(header.provenance!==undefined)validateSimulationProvenance(header.provenance);
 const expectedTests=plan.benches.map(({graph,...test})=>({...test,circuit:graph.title}));
 if(!text(header.buildId,100)||!header.buildId||!text(header.modelVersion,256)||!header.modelVersion||header.name!==plan.name||
    canonical(header.conditions)!==canonical(pvtConditions(plan))||canonical(header.tests)!==canonical(expectedTests)||canonical(header.sampling)!==canonical(plan.sampling)||canonical(header.physicalSamples)!==canonical(plan.physicalSamples)||
    header.samplingProtocol!==undefined&&!text(header.samplingProtocol,256))throw Error('PVT 冻结计划与报告不一致');
 const counts=header.conditions.map(()=>plan.sampling?.count??1);
 const expected=header.conditions.flatMap((_,condition)=>plan.benches.flatMap((_,bench)=>Array.from({length:plan.sampling?.count??1},(_,i)=>({condition,bench,...(plan.sampling&&{sample:i+1})}))));
 if(header.rounds!==undefined){
  if(!plan.sampling||!Array.isArray(header.rounds))throw Error('PVT 追加轮次无效');
  for(const round of header.rounds){
   if(!date(round.at))throw Error('PVT 追加时间无效');
   const targets=extensionTargets(round.targets,counts,plan.benches.length,expected.length);
   if(!targets.length||canonical(targets)!==canonical(round.targets))throw Error('PVT 追加编号无效');
   for(const {condition,through} of targets){
    for(let sample=counts[condition]+1;sample<=through;sample++)for(let bench=0;bench<plan.benches.length;bench++)expected.push({condition,bench,sample});
    counts[condition]=through;
   }
  }
 }
 if(expected.length!==rows.length||canonical(counts)!==canonical(conditionSampleCounts(header)))throw Error('PVT 样本水位与任务数量不一致');
 const referenced=new Set<string>();
 rows.forEach((row,i)=>{
  const expectedRow=expected[i];
  if(row.condition!==expectedRow.condition||row.bench!==expectedRow.bench||row.sample!==expectedRow.sample||row.state==='planned'||
     row.value!==undefined&&!finite(row.value)||row.state==='done'&&!finite(row.value)||row.error!==undefined&&!text(row.error)||row.unit!==undefined&&!text(row.unit,160))throw Error('PVT 样本任务无效');
  if(row.runId!==undefined){if(typeof row.runId!=='string'||!batchIdPattern.test(row.runId)||referenced.has(row.runId))throw Error('PVT 样本运行编号无效');referenced.add(row.runId);}
  if(finalStates.includes(row.state)&&!row.runId)throw Error('PVT 已完成任务缺少原始运行');
  const definitions=plan.benches[row.bench].calculations??[];
  if(row.calculations!==undefined)validateBatchMeasurements(row.calculations,definitions);
  if(row.state==='done'&&definitions.length&&(row.calculations?.length??0)!==definitions.length)throw Error('PVT 样本缺少表达式测量');
 });
 return {batch,items,frozen:{plan,header},rows:rows as PvtRow[]};
}

export function decodeArchivedRun(data:string|Uint8Array){
 if(typeof data==='string'){
  if(Buffer.byteLength(data)>maxArchivedRunBytes)throw Error('原始运行超过归档解压限制');
  return data;
 }
 return gunzipSync(data,{maxOutputLength:maxArchivedRunBytes}).toString('utf8');
}

export function validateArchivedRun(id:string,cells:number,data:string|Uint8Array,context:Context){
 if(!batchIdPattern.test(id)||!Number.isSafeInteger(cells)||cells<0)throw Error('批次运行索引无效');
 if(context.frozen&&typeof data==='string')throw Error('PVT 原始运行需要压缩存储');
 const run=record(JSON.parse(decodeArchivedRun(data)));
 if(run.id!==id||!date(run.at)||!text(run.label,200)||!text(run.point,512)||!['done','failed'].includes(run.state))throw Error('批次原始运行无效');
 if(run.buildId!==undefined&&!text(run.buildId,100)||run.courseVersion!==undefined&&!text(run.courseVersion,100))throw Error('批次原始运行版本无效');
 if(run.provenance!==undefined)validateSimulationProvenance(run.provenance);
 if(run.setup!==undefined)validateExperiment(run.setup);
 if(run.state==='done')validateCircuitResult(run.result);
 else if(!text(run.error,1048576)||run.log!==undefined&&!text(run.log))throw Error('失败运行日志无效');
 if(run.netlist!==undefined&&!text(run.netlist))throw Error('失败运行网表无效');
 if(context.frozen){
  const {plan,header}=context.frozen;
  const row=context.rows!.find(row=>row.runId===id);
  if(row&&((row.state==='done'||row.state==='invalid')!==(run.state==='done')))throw Error('PVT 任务与原始运行状态不一致');
  const condition=row?.condition??header.conditions.findIndex(c=>run.point.startsWith([c.corner,c.voltage+' V',c.temperature+' °C'].join(' · ')));
  const bench=row?.bench??plan.benches.findIndex(b=>b.name===run.label);
  if(condition<0||bench<0)throw Error('PVT 运行未对应测试条件');
  if(plan.sampling){
   const draw=record(run.draw),sample=row?.sample??draw.sample;
   if(draw.seed!==plan.sampling.seed||draw.sample!==sample||!Number.isInteger(sample)||sample<1||sample>conditionSampleCounts(header)[condition]||!Array.isArray(draw.parameters))throw Error('PVT 样本编号或种子无效');
   // v1 draws are validated against their frozen rules; unknown future protocols remain readable.
   if(plan.physicalSamples){
    if(header.samplingProtocol!==physicalSampleProtocol+'/edu-pvt-measure-v1')throw Error('共享物理样本协议与归档不一致');
    const base=pvtJob(plan.benches[bench],header.conditions[condition]);
    const expected=physicalPvtDraw(base.graph,plan.physicalSamples,plan.benches[bench].physicalMapping!,{...plan.sampling,count:conditionSampleCounts(header)[condition]},sample);
    if(canonical(draw)!==canonical(expected.draw)||run.result&&canonical(run.result.snapshot)!==canonical(expected.graph))throw Error('共享物理样本与冻结映射、种子不一致');
   }else if(!header.samplingProtocol||header.samplingProtocol.startsWith('signal-lab-mc-v1/')){
    const base=pvtJob(plan.benches[bench],header.conditions[condition]);
    const mc=conditionMontePlan(base.graph,{...plan.sampling,count:conditionSampleCounts(header)[condition]},plan.benches[bench].mismatchRules!);
    const expectedDraw=pvtDraw(mc,sample);
    if(canonical(draw)!==canonical(expectedDraw))throw Error('PVT 样本实际参数与冻结种子不一致');
    if(run.result){
     const graph=monteGraph(mc.graph,mc.setup,mc.parameters,monteValues(mc,sample));
     if(canonical(run.result.snapshot)!==canonical(graph))throw Error('PVT 波形电路与样本参数不一致');
    }
   }else if(draw.parameters.some((p:any)=>!p||!text(p.key,256)||!text(p.unit,100)||!finite(p.nominal)||!finite(p.value)))throw Error('PVT 历史抽样参数无效');
  }
 }
}

function archivedSchema(db:DatabaseSync){
 const expected:Record<string,string[]>={
  batches:['id','kind','cell_id','name','at','state','revision','attempt','parallelism','total','error','data','updated'],
  batch_items:['batch_id','position','state','data'],batch_runs:['sequence','batch_id','id','cells','data'],
 };
 const objects=db.prepare("SELECT type,name,tbl_name,sql FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%'").all();
 for(const obj of objects){
  if(obj.type==='table'&&Object.hasOwn(expected,String(obj.name))&&/^CREATE TABLE /i.test(String(obj.sql)))continue;
  if(obj.type==='index'&&['batch_runs_order','batches_scope'].includes(String(obj.name)))continue;
  throw Error('批次数据库包含未知表、视图或触发器');
 }
 for(const [table,columns]of Object.entries(expected)){
  const info=db.prepare('PRAGMA table_info('+table+')').all();
  if(canonical(info.map(c=>c.name))!==canonical(columns))throw Error('批次数据库结构不兼容');
 }
 const check=db.prepare('PRAGMA quick_check').all();
 if(check.length!==1||Object.values(check[0])[0]!=='ok')throw Error('批次数据库损坏');
 if(db.prepare('PRAGMA foreign_key_check').all().length)throw Error('批次数据库存在孤立任务');
 for(const table of ['batches','batch_runs']){
  if(db.prepare('SELECT 1 FROM '+table+' GROUP BY id HAVING COUNT(*)>1 LIMIT 1').get())throw Error('批次数据库存在重复标识');
 }
 for(const table of ['batch_items','batch_runs']){
  if(db.prepare('SELECT 1 FROM '+table+' AS child LEFT JOIN batches AS parent ON child.batch_id=parent.id WHERE parent.id IS NULL LIMIT 1').get())throw Error('批次数据库存在孤立任务');
 }
}

export function openBatchArchiveDatabase(filename:string){
 const db=new DatabaseSync(filename,{readOnly:true});
 try{
  db.exec('PRAGMA trusted_schema=OFF; PRAGMA query_only=ON;');archivedSchema(db);return db;
 }catch(error){db.close();throw error;}
}

export function openValidatedBatchDatabase(filename:string){
 const db=openBatchArchiveDatabase(filename);
 try{
  let batches=0,runs=0;
  const items=db.prepare('SELECT position,state,data FROM batch_items WHERE batch_id=? ORDER BY position');
  const storedRuns=db.prepare('SELECT id,cells,data FROM batch_runs WHERE batch_id=? ORDER BY sequence');
  for(const raw of db.prepare('SELECT * FROM batches ORDER BY rowid').iterate()){
   const context=validateBatchRecord(raw,items.all(String(raw.id)));
   const ids=new Set<string>();
   for(const run of storedRuns.iterate(context.batch.id)){
    validateArchivedRun(String(run.id),Number(run.cells),run.data as string|Uint8Array,context);ids.add(String(run.id));runs++;
   }
   if(context.rows?.some(row=>row.runId&&!ids.has(row.runId)))throw Error('PVT 归档缺少所引用的原始波形或日志');
   batches++;
  }
  return {db,summary:{batches,runs}};
 }catch(error){db.close();throw error;}
}

export function batchArchiveFingerprint(db:DatabaseSync,id:string,schema='main'){
 if(!['main','batch_archive_import'].includes(schema))throw Error('数据库范围无效');
 const hash=createHash('sha256'),batch=record(db.prepare('SELECT * FROM '+schema+'.batches WHERE id=?').get(id));
 hash.update(canonical({...batch,state:batch.state==='running'||batch.state==='stopping'?'interrupted':batch.state}));
 for(const item of db.prepare('SELECT position,state,data FROM '+schema+'.batch_items WHERE batch_id=? ORDER BY position').iterate(id))hash.update(canonical(item));
 for(const run of db.prepare('SELECT id,cells,data FROM '+schema+'.batch_runs WHERE batch_id=? ORDER BY sequence').iterate(id)){
  hash.update(canonical({id:run.id,cells:run.cells,encoding:typeof run.data==='string'?'json':'gzip'}));
  hash.update(run.data as string|Uint8Array);
 }
 return hash.digest('hex');
}
