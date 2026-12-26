import { useEffect,useRef,useState } from 'react';
import { readStored,validateExperiments,download } from './storage';
import type { Experiment } from './storage';
import { commitRecords,commitNote,storedNotes,courseTransaction,RecordConflict,RecordCapacityError } from './courseWrites';
import type { RecordEdit } from './courseWrites';
import { lessonIds } from './courseSchema';
import type { LessonId } from './models';
import { lessons } from './content';

type NoteIssue={remote?:string;local:string};
export function useCourseNotebook(notify:(message:string)=>void){
 const [records,setRecords]=useState(()=>readStored('records',[],validateExperiments));
 const [pending,setPending]=useState<{edit:RecordEdit;message:string}[]>([]);
 const [undo,setUndo]=useState<Experiment|null>(null);
 const [saving,setSaving]=useState(false);
 const [feedback,setFeedback]=useState('');
 const busyEdits=useRef(new Set<RecordEdit>());
 const [notes,setNotes]=useState<Record<string,string>>(()=>{try{return storedNotes(localStorage);}catch{return {};}});
 const base=useRef({...notes}),local=useRef({...notes}),inFlight=useRef(0);
 const [issues,setIssues]=useState<Partial<Record<LessonId,NoteIssue>>>({});
 const unresolved=useRef(new Set<string>());
 const writing=useRef(new Map<LessonId,number>());
 function begin(){
  inFlight.current++;
  setSaving(true);
  setFeedback('');
 }
 function finish(){
  inFlight.current--;
  if(inFlight.current===0)setSaving(false);
 }
 function syncNotes(){
  const next=storedNotes(localStorage);
  const focused=document.activeElement;
  const patch:Record<string,string>={};
  for(const id of lessonIds){
   const value=next[id]??'';
   if((base.current[id]??'')===value||unresolved.current.has(id)||writing.current.has(id))continue;
   if((focused?.id==='notebook'||focused?.id==='reasoning')&&focused.getAttribute('data-lesson')===id)continue;
   base.current[id]=local.current[id]=patch[id]=value;
  }
  if(Object.keys(patch).length)setNotes(old=>({...old,...patch}));
 }
 function refreshNotes(){
  try{syncNotes();}catch{notify('其他页面的笔记无法读取，已保留当前内容。');}
 }
 function clear(id:LessonId){
  unresolved.current.delete(id);
  setIssues(old=>{if(!old[id])return old;const copy={...old};delete copy[id];return copy;});
 }
 function updateNote(id:LessonId,value:string,expected?:string){
  local.current[id]=value;
  setNotes(old=>({...old,[id]:value}));
  begin();
  writing.current.set(id,(writing.current.get(id)??0)+1);
  void courseTransaction(()=>{
   const saved=commitNote(localStorage,id,expected??base.current[id]??'',value);
   if(!saved.conflict)base.current[id]=value;
   if(local.current[id]!==value)return;
   if(saved.conflict){
    unresolved.current.add(id);
    setIssues(old=>({...old,[id]:{local:value,remote:saved.remote}}));
   }else clear(id);
  }).catch(()=>{
   if(local.current[id]!==value)return;
   unresolved.current.add(id);
   setIssues(old=>({...old,[id]:{local:local.current[id]}}));
   notify('浏览器存储不可用。笔记仍在本页，请重试或导出。');
  }).finally(()=>{
   const left=(writing.current.get(id)??1)-1;
   if(left)writing.current.set(id,left);else writing.current.delete(id);
   finish();
  });
 }
 function acceptRemote(id:LessonId,issue:NoteIssue){
  begin();
  void courseTransaction(()=>{
   const remote=storedNotes(localStorage)[id]??'';
   if(local.current[id]!==issue.local)return;
   if(remote!==issue.remote){
    setIssues(old=>({...old,[id]:{local:issue.local,remote}}));
    notify('另一页的笔记再次更新，请核对最新内容。');
    return;
   }
   base.current[id]=local.current[id]=remote;
   setNotes(old=>({...old,[id]:remote}));
   clear(id);
  }).catch(()=>notify('无法读取另一页的笔记，已保留本页内容。')).finally(finish);
 }
 function edit(operation:RecordEdit,success:string){
  if(busyEdits.current.has(operation))return;
  busyEdits.current.add(operation);
  begin();
  const clearPending=()=>setPending(list=>list.filter(item=>item.edit!==operation));
  void courseTransaction(()=>commitRecords(localStorage,operation)).then(rows=>{
   setRecords(rows);
   clearPending();
   if('remove' in operation)setUndo(operation.expected??null);
   else setUndo(last=>last&&rows.some(row=>row.id===last.id)?null:last);
   setFeedback(success);notify(success);
  }).catch(error=>{
   if(error instanceof RecordConflict){
    clearPending();
    setRecords(readStored('records',[],validateExperiments));
    setFeedback(error.message);notify(error.message);
    return;
   }
   const message=error instanceof RecordCapacityError?error.message:'实验记录未保存。请检查存储空间或原始记录，重试或导出副本。';
   setPending(list=>[...list.filter(x=>x.edit!==operation),{edit:operation,message}]);
   notify(message);
  }).finally(()=>{busyEdits.current.delete(operation);finish();});
 }
 useEffect(()=>{
  function sync(event:StorageEvent){
   try{
    if(event.key===null||event.key==='signal-lab:records')setRecords(validateExperiments(JSON.parse(localStorage.getItem('signal-lab:records')??'[]')));
    if(event.key===null||event.key==='signal-lab:notes')syncNotes();
   }catch{notify('其他页面的课程数据无法读取，已保留当前内容。');}
  }
  function warn(event:BeforeUnloadEvent){
   if(inFlight.current||unresolved.current.size||pending.length){event.preventDefault();event.returnValue='';}
  }
  function leave(event:Event){
   if((inFlight.current||unresolved.current.size||pending.length)&&!window.confirm('课程有未保存的笔记或记录，确定离开吗？'))event.preventDefault();
  }
  window.addEventListener('signal-lab:leave-workspace',leave);
  window.addEventListener('storage',sync);window.addEventListener('beforeunload',warn);
  return()=>{window.removeEventListener('signal-lab:leave-workspace',leave);window.removeEventListener('storage',sync);window.removeEventListener('beforeunload',warn);};
 },[notify,pending]);
 const warnings=<>
  {pending.map(({edit:item,message},i)=><div className="notice" role="alert" key={i}>
   <p>{message}</p>
   <div className="button-row">
    <button disabled={saving} onClick={()=>edit(item,'实验记录已保存。')}>重试保存</button>
    {'add' in item&&<button onClick={()=>download('unsaved-experiments.json',JSON.stringify(item.add),'application/json')}>导出未保存记录</button>}
    <button onClick={()=>setPending(v=>v.filter(x=>x.edit!==item))}>放弃本次操作</button>
   </div>
  </div>)}
  {lessonIds.map(id=>{
   const issue=issues[id];if(!issue)return null;
   return <section className="notice" role="alert" key={id}>
    <strong>{lessons[id].title} · {issue.remote===undefined?'浏览器存储不可用，笔记未保存':'另一页修改了同章笔记，请选择保留版本'}</strong>
    <details><summary>查看未保存的笔记</summary><pre>{issue.local}</pre></details>
    {issue.remote!==undefined&&<><details><summary>查看另一页版本</summary><pre>{issue.remote}</pre></details>
     <button onClick={()=>acceptRemote(id,issue)}>采用另一页版本</button></>}
    <button onClick={()=>updateNote(id,issue.local,issue.remote)}>{issue.remote===undefined?'重试保存':'保留本页版本'}</button>
    <button onClick={()=>download(id+'-notes.json',JSON.stringify(issue,null,2),'application/json')}>导出笔记副本</button>
   </section>;
  })}
 </>;
 return {records,notes,updateNote,edit,warnings,refreshNotes,saving,feedback,
  undo:undo?()=>edit({add:[undo]},'已恢复删除的记录。'):undefined,
  canRestore:()=>!inFlight.current&&!unresolved.current.size&&!pending.length,blocked:pending.length>0||Object.keys(issues).length>0};
}
