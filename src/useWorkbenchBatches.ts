import { useCallback, useEffect, useRef, useState } from 'react';
import { saveMonteReport } from './monteCarloStorage';
import { saveSweepReport } from './workbenchHistoryStorage';
import type { BatchKind, BatchSummary, ManagedBatch, RetryMode } from './workbenchBatches';
import type { Schematic } from './schematic';
import type { ExperimentSetup, WorkbenchRun } from './workbenchExperiment';
import type { PvtPlan,SampleTarget } from './workbenchPvt';
import type { SweepReport } from './workbenchSweep';
import type { MonteReport } from './monteCarlo';

const endpoint='/api/workbench/batches';
export const batchRunning=(batch:BatchSummary)=>batch.state==='running'||batch.state==='stopping';

async function request<T>(suffix:string,body?:unknown,signal?:AbortSignal):Promise<T>{
 const timeout=AbortSignal.timeout(12000);
 const response=await fetch(endpoint+suffix,body===undefined?{cache:'no-store',signal:signal?AbortSignal.any([signal,timeout]):timeout}:
  {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:timeout});
 const data=await response.json();
 if(!response.ok)throw Error(data.error||'批次服务暂不可用');
 return data;
}

export function useWorkbenchBatches(cellId:string|null,onRun:(run:WorkbenchRun)=>void){
 const [batches,setBatches]=useState<ManagedBatch[]>([]);
 const [error,setError]=useState('');
 const summaries=useRef(new Map<string,ManagedBatch>());
 const owned=useRef(new Set<string>());
 const synchronized=useRef(new Set<string>());
 const record=useRef(onRun);
 const refresh=useRef<()=>void>(()=>{});
 useEffect(()=>{record.current=onRun;},[onRun]);

 useEffect(()=>{
  const abort=new AbortController();
  let timer:ReturnType<typeof setTimeout>|undefined,polling=false,again=false;
  const poll=async()=>{
   if(abort.signal.aborted)return;
   if(polling){again=true;return;}
   polling=true;clearTimeout(timer);
   let interval=3500;
   try{
    const list=await request<BatchSummary[]>('?cell='+encodeURIComponent(cellId||''),undefined,abort.signal);
    if(list.some(batchRunning))interval=850;
    const loaded=await Promise.all(list.map(summary=>{
     const cached=summaries.current.get(summary.id);
     return cached?.revision===summary.revision?cached:request<ManagedBatch>('/'+summary.id,undefined,abort.signal);
    }));
    if(abort.signal.aborted)return;
    const previous=[...summaries.current.values()];
    if(previous.length!==loaded.length||loaded.some((batch,i)=>batch!==previous[i])){
     summaries.current=new Map(loaded.map(batch=>[batch.id,batch]));
     setBatches(loaded);
    }
    setError('');
    for(const batch of loaded){
     if(batchRunning(batch)||batch.kind==='pvt')continue;
     const key=`${batch.id}/${batch.revision}`;
     if(synchronized.current.has(key))continue;
     synchronized.current.add(key);
     const save=batch.kind==='sweep'?saveSweepReport(batch.report):saveMonteReport(batch.report);
     const runs=owned.current.has(batch.id)&&batch.runIds.length
      ?request<WorkbenchRun[]>('/'+batch.id+'/runs',undefined,abort.signal).then(runs=>{if(!abort.signal.aborted)runs.forEach(item=>record.current(item));})
      :Promise.resolve();
     void Promise.all([save,runs]).catch(error=>{
      synchronized.current.delete(key);
      if(!abort.signal.aborted)setError('批次已保存到服务端，本页同步失败：'+(error as Error).message);
     });
    }
   }catch(error){if(!abort.signal.aborted)setError('批次连接暂不可用，正在重连：'+(error as Error).message);}
   finally{
    polling=false;
    if(!abort.signal.aborted){timer=setTimeout(()=>void poll(),again?0:interval);again=false;}
   }
  };
  refresh.current=()=>void poll();
  const visible=()=>{if(document.visibilityState==='visible')refresh.current();};
  window.addEventListener('focus',visible);
  document.addEventListener('visibilitychange',visible);
  refresh.current();
  return()=>{abort.abort();clearTimeout(timer);window.removeEventListener('focus',visible);document.removeEventListener('visibilitychange',visible);};
 },[cellId]);

 const start=useCallback(async(kind:Exclude<BatchKind,'pvt'>,graph:Schematic,setup:ExperimentSetup,parallelism:number)=>{
  const id=crypto.randomUUID();
  owned.current.add(id);
  const batch=await request<BatchSummary>('',{id,kind,graph,setup,cellId,parallelism});
  refresh.current();return batch;
 },[cellId]);
 const retry=useCallback(async(kind:Exclude<BatchKind,'pvt'>,report:SweepReport|MonteReport,mode:RetryMode,parallelism:number)=>{
  const existing=summaries.current.has(report.id),id=existing?report.id:crypto.randomUUID();
  owned.current.add(id);
  const batch=existing?await request<BatchSummary>('/'+id+'/retry',{mode,parallelism}):
   await request<BatchSummary>('',{id,kind,report,retry:mode,cellId,parallelism});
  refresh.current();return batch;
 },[cellId]);
 const stop=useCallback(async(id:string)=>{
  await request('/'+id+'/stop',{});
  refresh.current();
 },[]);
 const run=useCallback(async(batchId:string,runId:string)=>{
  const [item]=await request<WorkbenchRun[]>('/'+batchId+'/runs/'+runId);
  if(!item)throw Error('原始结果已从近期波形中移除，可载入单点重新仿真。');
  return item;
 },[]);
 const startPvt=useCallback(async(plan:PvtPlan,parallelism:number)=>{
  if(plan.sampling){
   const health=await fetch('/api/health',{cache:'no-store',signal:AbortSignal.timeout(12000)});
   if(!health.ok)throw Error('无法连接本地仿真服务。');
   if(!(await health.json()).pvtMismatch)throw Error('当前端口的仿真服务仅支持标称 PVT。请打开新版工作台或重新启动新版 SignalLab，再运行 PVT × 失配。');
  }
  const batch=await request<BatchSummary>('',{id:crypto.randomUUID(),kind:'pvt',cellId,plan,parallelism});
  refresh.current();return batch;
 },[cellId]);
 const retryPvt=useCallback(async(id:string,mode:RetryMode,parallelism:number)=>{
  await request('/'+id+'/retry',{mode,parallelism});refresh.current();
 },[]);
 const appendPvt=useCallback(async(id:string,targets:SampleTarget[],parallelism:number)=>{
  const summary=await request<BatchSummary>('/'+id+'/append',{targets,parallelism});
  refresh.current();return summary;
 },[]);
 return {batches,error,start,retry,stop,run,startPvt,retryPvt,appendPvt};
}
