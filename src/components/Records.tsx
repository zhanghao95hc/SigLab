import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Archive, Download, NotebookPen, Save, Search, Undo2, Upload, X } from 'lucide-react';
import { lessons } from '../content';
import { describeParameter } from '../courseControls';
import { storedNotes } from '../courseWrites';
import { lessonIds } from '../courseSchema';
import { coursePages, courseTabs } from '../coursePages';
import type { LessonId, Params } from '../models';
import { download, isLegacyOpamp, maxExperimentBackupBytes, maxExperimentRecords, validateExperiments } from '../storage';
import type { Experiment } from '../storage';
import type { useCourseNotebook } from '../useCourseNotebook';
import { Dialog } from './Dialogs';
import '../records.css';

const ProjectBackup=lazy(()=>import('./ProjectBackup').then(m=>({default:m.ProjectBackup})));
type Props={
 notebook:ReturnType<typeof useCourseNotebook>;
 lesson:LessonId;
 allParams:Record<LessonId,Params>;
 message:string;
 onClose:()=>void;
 onSave:()=>void;
 onLoad:(record:Experiment)=>void;
 onCompare:(lesson:LessonId,params:Params)=>void;
};
const pageSize=6;
const dateFormat=new Intl.DateTimeFormat('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});
function describe(record:Experiment){
 const {lesson,params,note,snapshot}=record;
 const route=snapshot?.route;
 const title=lessons[lesson].title+(lesson==='opamp'?' · 模型 v'+record.modelVersion:'');
 const location=route?[courseTabs.find(t=>t.id===route.tab)?.title,coursePages(lesson,route.tab).find(p=>p.id===route.page)?.title].filter(Boolean).join(' / '):'参数与笔记';
 const fields=Object.entries(params).map(([key,value])=>describeParameter(lesson,key,value));
 const values=fields.map(({name,key,symbol,display})=>[name,key+'='+params[key],symbol+'='+display].join(' ')).join(' ');
 const date=dateFormat.format(new Date(record.at));
 return {record,title,location,fields,date,searchText:[title,location,values,note,date].join(' ').toLowerCase()};
}

// A malformed value is left untouched by the writer. Make the original text
// recoverable even when normal JSON export cannot parse it.
function readDamagedData(){
 const damaged:{key:string;name:string;raw:string}[]=[];
 for(const [key,name] of [['records','实验记录'],['notes','课程笔记']]){
  let raw:string|null;
  try{raw=localStorage.getItem('signal-lab:'+key);}catch{return null;}
  if(raw===null)continue;
  try{
   if(key==='records')validateExperiments(JSON.parse(raw));
   else storedNotes(localStorage);
  }catch{damaged.push({key,name,raw});}
 }
 return damaged;
}
function StorageWarning(){
 const [damaged,setDamaged]=useState(readDamagedData);
 useEffect(()=>{
  function refresh(event:StorageEvent){
   if(!event.key||event.key==='signal-lab:records'||event.key==='signal-lab:notes')setDamaged(readDamagedData());
  }
  window.addEventListener('storage',refresh);
  return()=>window.removeEventListener('storage',refresh);
 },[]);
 if(!damaged)return <p className="notice" role="alert">无法读取浏览器存储。请保留本页，检查浏览器设置后重试。</p>;
 return <>{damaged.map(({key,name,raw})=><div key={key} className="notice" role="alert">
  <p>本机的{name}无法解析，已保留原文。恢复其他项目之前，请先下载原始数据。</p>
  <button onClick={()=>download('signal-lab-'+key+'-original.txt',raw,'text/plain;charset=utf-8')}>下载{name}原文</button>
 </div>)}</>;
}

export default function Records({notebook,lesson,allParams,message,onClose,onSave,onLoad,onCompare}:Props){
 const {records,saving,blocked,feedback,undo,edit}=notebook;
 const note=notebook.notes[lesson]??'';
 const [restoring,setRestoring]=useState(false);
 const [review,setReview]=useState<{record:Experiment;note:string}|null>(null);
 function load(record:Experiment){
  const current=notebook.notes[record.lesson]??'';
  if(current&&current!==record.note)setReview({record,note:current});
  else onLoad(record);
 }
 const [query,setQuery]=useState(''),[chapter,setChapter]=useState(''),[page,setPage]=useState(0);
 const [error,setError]=useState(''),[preview,setPreview]=useState(false),[copied,setCopied]=useState(false);
 const exportText=useMemo(()=>preview&&records.length?JSON.stringify(records,null,2):'',[preview,records]);
 useEffect(()=>setCopied(false),[records]);
 const file=useRef<HTMLInputElement>(null),list=useRef<HTMLDivElement>(null);
 const entries=useMemo(()=>records.map(describe),[records]);
 const matches=useMemo(()=>{
  const terms=query.toLowerCase().trim().split(/\s+/);
  return entries.filter(item=>(!chapter||chapter===item.record.lesson)&&terms.every(term=>item.searchText.includes(term)));
 },[entries,chapter,query]);
 const pages=Math.ceil(matches.length/pageSize),current=Math.max(0,Math.min(page,pages-1));
 const visible=matches.slice(current*pageSize,(current+1)*pageSize);
 function changePage(next:number){
  setPage(next);
  if(list.current)list.current.scrollTop=0;
 }
 function showAll(){setQuery('');setChapter('');changePage(0);}
 async function readFile(selected:File){
  try{
   if(selected.size>maxExperimentBackupBytes)throw Error('备份文件不得超过 16 MiB');
   const incoming=validateExperiments(JSON.parse(await selected.text()));
   edit({add:incoming},'已合并 '+incoming.length+' 条实验记录。');
   setError('');showAll();
  }catch(err){setError(err instanceof Error?err.message:'导入失败');}
 }
 const status=saving?'保存中…':blocked?'有未保存的更改':note?'笔记已自动保存':'笔记自动保存在本机';
 const canReplace=!blocked&&!saving&&!restoring;
 return <Dialog title="实验记录与笔记" className="notebook-dialog" locked={restoring} onClose={onClose}>
  <StorageWarning/>
  {notebook.warnings}
  <div className="notebook-grid">
   <section className="notebook-editor">
    <label htmlFor="notebook"><NotebookPen size={17}/>{lessons[lesson].title} · 我的笔记</label>
    <textarea id="notebook" data-lesson={lesson} value={note} readOnly={restoring} maxLength={20000}
     placeholder="先写预测，再记录测量结果和解释。" onBlur={notebook.refreshNotes} onChange={e=>notebook.updateNote(lesson,e.target.value)}/>
    <div className="note-status"><span data-warning={blocked}>{status}</span><span>{note.length.toLocaleString('en-US')} / 20,000</span></div>
    <button className="primary" disabled={restoring||saving} onClick={()=>{showAll();onSave();}}><Save size={15}/>保存当前实验</button>
    <p className="note-feedback" role="status">{message||feedback||'保存本页参数、笔记和测量设置，方便下次恢复或对照。'}</p>
   </section>
   <section className="record-library" aria-label="已保存的实验">
    <div className="record-toolbar">
     <h3><Archive size={16}/>已保存 {records.length} 条</h3>
     <div className="button-row">
      <button disabled={!records.length||restoring} onClick={()=>{setPreview(true);setCopied(false);setError('');}}><Download size={14}/>导出</button>
      <button disabled={restoring||saving} onClick={()=>file.current?.click()}><Upload size={14}/>导入</button>
      <input type="file" aria-label="实验记录 JSON 文件" accept=".json,application/json" ref={file} hidden onChange={e=>{
       const selected=e.target.files?.[0];e.target.value='';if(selected)void readFile(selected);
      }}/>
     </div>
    </div>
    {undo&&<div className="record-undo"><span>已删除一条记录</span><button disabled={saving||restoring} onClick={undo}><Undo2 size={14}/>撤销删除</button></div>}
    {records.length>=maxExperimentRecords&&<p className="notice">已达 {maxExperimentRecords} 条上限。请先导出备份，再删除不需要的记录。</p>}
    {exportText&&<div className="backup-preview">
     <label className="note-label" htmlFor="backup-json">全部已保存记录 · 备份 JSON</label>
     <textarea id="backup-json" readOnly value={exportText}/>
     <div className="button-row">
      <button onClick={()=>download('signal-lab-experiments.json',exportText,'application/json')}>下载 JSON</button>
      <button onClick={async()=>{try{await navigator.clipboard.writeText(exportText);setCopied(true);}catch{setError('请在上方文本框中全选并复制备份内容。');}}}>{copied?'已复制':'复制 JSON'}</button>
      <button className="text-button" onClick={()=>setPreview(false)}>收起</button>
     </div>
    </div>}
    {error&&<p role="alert" className="error-message">{error}</p>}
    {!!records.length&&<div className="record-filters">
     <div><Search size={15}/><input type="search" aria-label="搜索实验记录" placeholder="搜索笔记、参数或章节" value={query} onChange={e=>{setQuery(e.target.value);changePage(0);}}
       onKeyDown={e=>{if(e.key==='Escape'&&query){e.preventDefault();setQuery('');changePage(0);}}}/>
      {query&&<button aria-label="清除搜索" onClick={()=>{setQuery('');changePage(0);}}><X size={14}/></button>}</div>
     <select aria-label="按章节筛选实验" value={chapter} onChange={e=>{setChapter(e.target.value);changePage(0);}}>
      <option value="">全部章节</option>
      {lessonIds.filter(id=>records.some(row=>row.lesson===id)).map(id=><option key={id} value={id}>{lessons[id].title}</option>)}
     </select>
    </div>}
    <div className="record-results" ref={list}>
     {!records.length?<div className="empty-state"><h3>还没有实验记录</h3><p>保存一次实验，就可以在这里找回当时的参数和笔记。</p></div>:
      !matches.length?<div className="empty-state"><p>没有匹配的实验记录</p><button onClick={showAll}>清除筛选</button></div>:null}
     {visible.map(({record:r,title,date,location,fields})=><section className="record" key={r.id}>
      <div className="record-heading"><strong>{title}</strong><time dateTime={r.at}>{date}</time></div>
      <div className="record-route">{location}</div>
      {r.note&&<p className="record-note">{r.note}</p>}
      <dl className="record-values">
       {fields.map(({key,name,symbol,display})=>{
        const current=allParams[r.lesson][key];
        const differs=current!==undefined&&current!==r.params[key];
        return <div key={key} data-changed={differs}>
         <dt title={name+' · '+key}>{symbol}</dt>
         <dd>{display}{differs&&<small>当前 {describeParameter(r.lesson,key,current).display}</small>}</dd>
        </div>;
       })}
      </dl>
      {r.snapshot&&<details><summary>完整实验 · {Object.keys(r.snapshot.settings).length} 项配置与版本信息</summary>
       <p>恢复当前子页、课程参数、MOS 尺寸与激励、数值精度及该章测量配置，笔记不同时可选择保留版本。</p>
       <pre>{JSON.stringify(r.snapshot.versions,null,2)}</pre></details>}
      {isLegacyOpamp(r)&&<p className="notice">此记录使用旧双极点模型，可查看笔记与导出。当前 Miller / Ahuja 电路无法载入或叠加该记录。</p>}
      <div className="button-row">
       <button disabled={!canReplace||isLegacyOpamp(r)} onClick={()=>load(r)}>{r.snapshot?'恢复完整实验':'载入参数'}</button>
       <button disabled={restoring||isLegacyOpamp(r)} onClick={()=>onCompare(r.lesson,r.params)}>设为对照</button>
       <button disabled={saving||restoring} className="text-button danger" onClick={()=>edit({remove:r.id,expected:r},'已删除实验记录。')}>删除</button>
      </div>
      {review?.record===r&&<div className="notice" role="alert">
       {review.note!==(notebook.notes[r.lesson]??'')?<p>本章笔记已再次变更，请重新选择恢复。</p>:<>
        <p>本章已有不同的笔记。恢复参数时要保留哪一版？</p>
        <div className="button-row">
         <button disabled={!canReplace} onClick={()=>onLoad({...r,note:review.note})}>保留当前笔记</button>
         <button disabled={!canReplace} onClick={()=>onLoad(r)}>{r.note?'用记录中的笔记替换':'清空本章笔记'}</button>
        </div>
       </>}
       <button onClick={()=>setReview(null)}>取消</button>
      </div>}
     </section>)}
    </div>
    {!!records.length&&<div className="record-pages">
     <span role="status">{matches.length} 条{chapter||query?'匹配':'记录'}{pages>1?' · 第 '+(current+1)+' / '+pages+' 页':''}</span>
     {pages>1&&<><button disabled={!current} onClick={()=>changePage(current-1)}>上一页</button>
      <button disabled={current+1>=pages} onClick={()=>changePage(current+1)}>下一页</button></>}
    </div>}
   </section>
   <Suspense fallback={<p>正在加载学习项目备份…</p>}>
    <ProjectBackup canReplace={canReplace} onRestoring={setRestoring}/>
   </Suspense>
  </div>
 </Dialog>;
}
