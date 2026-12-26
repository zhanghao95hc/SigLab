import { archiveStores, writeArchiveSnapshot, resultDatabase, replaceResultArchive, validateArchive } from './resultArchive.ts';
import type { SimulationArchive } from './resultArchive.ts';
import { emptyWorkbenchHistory, validateWorkbenchHistory } from './workbenchHistoryModel.ts';
import type { WorkbenchHistory } from './workbenchHistoryModel.ts';
import { boundedRuns } from './workbenchExperiment.ts';
import { validateMonteReports } from './monteCarlo.ts';
import type { MonteReport } from './monteCarlo.ts';
import { setMonteFallback } from './monteCarloStorage.ts';
import { mergeSweepReports, sweepReportsKey, validateSweepReports } from './workbenchSweep.ts';
import type { SweepReport } from './workbenchSweep.ts';
let fallback=emptyWorkbenchHistory(),pending=Promise.resolve(),lastFailure:unknown=null;
let sweepFallback:SweepReport[]=[],sweepPending=Promise.resolve(),sweepFailure:unknown=null;
function memoryOnly(){if(typeof indexedDB!=='undefined')return false;if(typeof window!=='undefined')throw Error('浏览器未提供 IndexedDB，运行历史仅能在本次会话使用');return true;}
export async function readWorkbenchHistory():Promise<WorkbenchHistory>{
 if(memoryOnly())return structuredClone(fallback);
 const db=await resultDatabase();try{const raw=await new Promise<unknown>((resolve,reject)=>{const r=db.transaction('workbench').objectStore('workbench').get('history');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});return raw===undefined?emptyWorkbenchHistory():validateWorkbenchHistory(raw);}finally{db.close();}
}
export async function replaceWorkbenchHistory(history:WorkbenchHistory){
 const data=validateWorkbenchHistory(history);if(memoryOnly()){fallback=structuredClone(data);lastFailure=null;return;}
 const db=await resultDatabase();try{await new Promise<void>((resolve,reject)=>{const tx=db.transaction('workbench','readwrite');tx.objectStore('workbench').put(data,'history');tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error??Error('工作台历史保存失败'));tx.onerror=()=>reject(tx.error??Error('运行历史数据库写入失败'));});}finally{db.close();}
}
export function mergeWorkbenchHistory(prior:WorkbenchHistory,incoming:WorkbenchHistory):WorkbenchHistory{
 const byId=new Map(prior.runs.map(r=>[r.id,r]));
 for(const run of incoming.runs){
  const previousNotes=byId.get(run.id)?.calculatorNotes;
  byId.set(run.id,previousNotes&&previousNotes.at>(run.calculatorNotes?.at??-1)?{...run,calculatorNotes:previousNotes}:run);
 }
 const runs=boundedRuns([...byId.values()].sort((a,b)=>b.at.localeCompare(a.at)));
 return{version:1,runs,activeId:runs.some(r=>r.id===incoming.activeId)?incoming.activeId:null,referenceId:runs.some(r=>r.id===incoming.referenceId&&r.result)?incoming.referenceId:null};
}
async function mergePersistentHistory(history:WorkbenchHistory){
 const data=validateWorkbenchHistory(history);if(memoryOnly()){fallback=mergeWorkbenchHistory(fallback,data);return;}
 const db=await resultDatabase();try{await new Promise<void>((resolve,reject)=>{const tx=db.transaction('workbench','readwrite'),store=tx.objectStore('workbench'),request=store.get('history');request.onsuccess=()=>{try{const prior=request.result===undefined?emptyWorkbenchHistory():validateWorkbenchHistory(request.result);store.put(mergeWorkbenchHistory(prior,data),'history');}catch(e){tx.abort();reject(e);}};tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error??Error('运行历史合并失败'));tx.onerror=()=>reject(tx.error??Error('运行历史数据库写入失败'));});}finally{db.close();}
}
// Merge under the IDB write lock, so another tab's newer run cannot be erased by an old selection.
export function persistWorkbenchHistory(history:WorkbenchHistory){const next=pending.then(()=>mergePersistentHistory(history));pending=next.then(()=>{lastFailure=null;},error=>{lastFailure=error;});return next;}
export async function flushWorkbenchHistory(requireSuccess=false){await pending;if(requireSuccess&&lastFailure)throw Error('工作台历史尚未完整保存，请先重试保存再导出项目');}
export async function readSweepReports():Promise<SweepReport[]>{
 if(memoryOnly())return validateSweepReports(structuredClone(sweepFallback));
 const db=await resultDatabase();
 try{
  const raw=await new Promise<unknown>((resolve,reject)=>{
   const r=db.transaction('workbench').objectStore('workbench').get(sweepReportsKey);
   r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
  });
  return validateSweepReports(raw??[]);
 }finally{db.close();}
}

async function writeSweepReport(report:SweepReport){
 if(memoryOnly()){sweepFallback=mergeSweepReports(sweepFallback,[structuredClone(report)]);return;}
 const db=await resultDatabase();
 try{
  await new Promise<void>((resolve,reject)=>{
   const tx=db.transaction('workbench','readwrite'),store=tx.objectStore('workbench'),r=store.get(sweepReportsKey);
   r.onsuccess=()=>store.put(mergeSweepReports(r.result??[],[report]),sweepReportsKey);
   tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error??Error('扫描报告保存失败'));
  });
 }finally{db.close();}
}

export function saveSweepReport(report:SweepReport){
 const next=sweepPending.then(()=>writeSweepReport(report));
 sweepPending=next.then(()=>{sweepFailure=null;},error=>{sweepFailure=error;});
 return next;
}
export async function flushSweepReports(requireSuccess=false){
 await sweepPending;
 if(requireSuccess&&sweepFailure)throw Error('扫描报告尚未完整保存，请先导出当前扫描 CSV 或重试保存');
}

// Project restore writes all simulation stores in one transaction.
export async function replaceSimulationBackup(rows:SimulationArchive[],history:WorkbenchHistory,reports?:MonteReport[],sweeps?:SweepReport[]){
 const archive=validateArchive(rows),data=validateWorkbenchHistory(history),monte=reports===undefined?undefined:validateMonteReports(reports);
 const sweepData=sweeps===undefined?undefined:validateSweepReports(sweeps);
 await Promise.all([flushWorkbenchHistory(),flushSweepReports()]);
 if(memoryOnly()){
  await replaceResultArchive(archive);fallback=structuredClone(data);
  if(monte)setMonteFallback(monte);
  if(sweepData){sweepFallback=structuredClone(sweepData);sweepFailure=null;}
  lastFailure=null;return;
 }
 const db=await resultDatabase();
 try{
  await new Promise<void>((resolve,reject)=>{
   const tx=db.transaction([...archiveStores,'workbench',...(monte?['monte-carlo']:[])],'readwrite');
   tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error??Error('仿真工程恢复失败'));
   try{
    const workbench=tx.objectStore('workbench');
    writeArchiveSnapshot(tx,archive);
    workbench.put(data,'history');if(sweepData)workbench.put(sweepData,sweepReportsKey);
    if(monte){const m=tx.objectStore('monte-carlo');m.clear();for(const row of monte)m.put(row);}
   }catch(error){
    // DataCloneError is synchronous. Cancel the clears and puts already queued.
    tx.abort();
    reject(error);
   }
  });
  lastFailure=null;if(sweepData)sweepFailure=null;
 }finally{db.close();}
}
