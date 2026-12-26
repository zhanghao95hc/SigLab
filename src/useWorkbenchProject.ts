import { draftKey,recoverCell } from './projectDraft';
import { useRef, useState } from 'react';
import type { Schematic } from './schematic';
import type { ExperimentSetup } from './workbenchExperiment';
import type { Update } from './sessionStore';
import { serializeWorkbenchProject, validateWorkbenchProject, validateWorkbenchCell, workbenchProjectKey } from './workbenchProject';
import type { WorkbenchCell, WorkbenchProject } from './workbenchProject';

const key = 'signal-lab:' + workbenchProjectKey;
const activeCell = (project: WorkbenchProject) => project.cells.find(cell => cell.id === project.active)!;
function read() {
 const raw = localStorage.getItem(key);
 return { raw, project: raw === null ? null : validateWorkbenchProject(JSON.parse(raw)) };
}

export function useWorkbenchProject() {
 const [initial] = useState(() => {
  try { return { ...read(), error: '' }; }
  catch (error) { return { raw: null, project: null, error: (error as Error).message }; }
 });
 const [project,setProject] = useState<WorkbenchProject|null>(initial.project);
 const [recovery]=useState(()=>{
  let raw:string|null=null;
  try {
   raw=sessionStorage.getItem(draftKey);
   if(raw&&!initial.project)throw Error('原工程不可用，无法应用草稿。');
   if(raw&&initial.project)return {draft:recoverCell(raw,initial.raw,activeCell(initial.project)),message:'已恢复此标签页的工程草稿，请修正参数或重试保存。',orphan:null};
  }catch(error){
   if(raw)return {draft:null,message:(error as Error).message,orphan:raw};
  }
  return {draft:null,message:'',orphan:null};
 });
 const [draft,setDraft] = useState<WorkbenchCell|null>(recovery.draft);
 const [orphan,setOrphan]=useState(recovery.orphan);
 const [error,setError] = useState(initial.error||(recovery.draft?recovery.message:''));
 const latest = useRef({ raw: initial.raw, project: initial.project, draft: recovery.draft });
 // A draft based on another revision must survive later saves and reloads.
 function clearRecovery(){
  if(!orphan)try{sessionStorage.removeItem(draftKey);}catch{/* unavailable */}
 }
 function discardOrphan(){
  if(!orphan)return;
  try{
   if(sessionStorage.getItem(draftKey)!==orphan)throw Error('草稿已变化');
   const {draft,raw}=latest.current;
   if(draft)sessionStorage.setItem(draftKey,JSON.stringify({base:raw,cell:draft}));
   else sessionStorage.removeItem(draftKey);
   setOrphan(null);
   if(draft)setError('已暂存本标签页的当前草稿，请修正参数或重试保存。');
  }catch{setError('未能移除原草稿，请先导出备份。');}
 }
 const working = draft ?? (project ? activeCell(project) : null);

 function save(next: WorkbenchProject) {
  const raw = serializeWorkbenchProject(next);
  if (localStorage.getItem(key) !== latest.current.raw) throw Error('本机工程已在其他页面变更。请先导出当前副本，再重新读取本机工程。');
  try { localStorage.setItem(key,raw); }
  catch { throw Error('浏览器未能保存工作台工程。请检查存储空间，或导出当前副本。'); }
  clearRecovery();
  latest.current = { raw, project: next, draft: null };
  setProject(next);
  setDraft(null);
  setError('');
 }
 function edit(patch: (cell: WorkbenchCell) => WorkbenchCell) {
  const current = latest.current.project!;
  const changed = patch(latest.current.draft ?? activeCell(current));
  try {
   const checked = validateWorkbenchCell(changed);
   save({ ...current, cells: current.cells.map(cell => cell.id === checked.id ? checked : cell) });
  } catch (err) {
   latest.current.draft = changed;
   setDraft(changed);
   let saved=false;
   if(!orphan)try {
    sessionStorage.setItem(draftKey,JSON.stringify({base:latest.current.raw,cell:changed}));
    saved=true;
   }catch{/* Keep the last usable recovery copy if storage is full. */}
   setError((err as Error).message+(saved?' 已暂存本标签页草稿。':' 未能暂存，请先导出草稿。'));
  }
 }
 function reload() {
  const state = read();
  clearRecovery();
  latest.current = { ...state, draft: null };
  setProject(state.project);
  setDraft(null);
  setError('');
  return state.project ? activeCell(state.project) : null;
 }
 function discardDraft() {
  clearRecovery();
  latest.current.draft = null;
  setDraft(null);
  setError('');
  return latest.current.project ? activeCell(latest.current.project) : null;
 }
 function exportSnapshot() {
  const {project,draft}=latest.current;
  if (!project) throw Error('尚未创建工作台工程');
  if (!draft) return project;
  const checked=validateWorkbenchCell(draft);
  return { ...project, cells: project.cells.map(cell=>cell.id===checked.id?checked:cell) };
 }
 return {
  project, working, error, orphan,discardOrphan,retry:()=>edit(cell=>cell),dirty: draft !== null, save, reload, discardDraft, exportSnapshot,
  setGraph: (graph: Schematic) => edit(cell => ({ ...cell, graph })),
  setSetup: (change: Update<ExperimentSetup>) => edit(cell => ({ ...cell, setup: typeof change === 'function' ? change(cell.setup) : change })),
  setTests: (change: (tests: ExperimentSetup[]) => ExperimentSetup[]) => edit(cell => ({ ...cell, tests: change(cell.tests ?? []) })),
 };
}
