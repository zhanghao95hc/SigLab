import { useCallback, useEffect } from 'react';
import { useSessionState } from './useSessionState';
import { emptyWorkbenchHistory } from './workbenchHistoryModel';
import type { WorkbenchHistory } from './workbenchHistoryModel';
import { persistWorkbenchHistory, readWorkbenchHistory } from './workbenchHistoryStorage';
import { boundedRuns } from './workbenchExperiment';
import type { WorkbenchRun } from './workbenchExperiment';
let hydration:Promise<WorkbenchHistory>|null=null;
export function useWorkbenchHistory(){
 const [history,setHistory]=useSessionState<WorkbenchHistory>('@workbench-history',emptyWorkbenchHistory),[loaded,setLoaded]=useSessionState('@workbench-history-loaded',false),[status,setStatus]=useSessionState('@workbench-history-status','正在读取运行历史…');
 useEffect(()=>{if(loaded)return;let active=true;hydration??=readWorkbenchHistory();hydration.then(data=>{if(!active)return;setHistory(prior=>prior.runs.length?prior:data);setLoaded(true);setStatus('运行历史已从本机恢复。');}).catch(e=>{if(!active)return;setLoaded(true);setStatus('历史读取失败，本次仍可运行：'+(e as Error).message);hydration=null;});return()=>{active=false;};},[loaded,setHistory,setLoaded,setStatus]);
 const update=useCallback((fn:(v:WorkbenchHistory)=>WorkbenchHistory)=>{setHistory(prior=>{const next=fn(prior);setStatus('正在保存运行历史…');void persistWorkbenchHistory(next).then(()=>setStatus('运行历史已保存到本机。')).catch(e=>setStatus('本次结果可用，但历史保存失败：'+(e as Error).message));return next;});},[setHistory,setStatus]);
 const record=useCallback((run:WorkbenchRun)=>update(v=>{const runs=boundedRuns([run,...v.runs.filter(prior=>prior.id!==run.id)]);return{...v,runs,activeId:run.id,referenceId:runs.some(r=>r.id===v.referenceId)?v.referenceId:null};}),[update]);
 return{history,loaded,status,record,
  saveCalculations:(id:string,definitions:NonNullable<WorkbenchRun['calculatorNotes']>['definitions'])=>update(v=>({...v,runs:v.runs.map(r=>r.id===id&&r.result?{...r,calculatorNotes:{at:Math.max(Date.now(),(r.calculatorNotes?.at??0)+1),definitions}}:r)})),
  select:(id:string|null)=>update(v=>({...v,activeId:id})),compare:(id:string|null)=>update(v=>({...v,referenceId:id}))};
}
