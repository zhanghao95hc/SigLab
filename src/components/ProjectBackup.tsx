import { useEffect,useRef,useState } from 'react';
import { exportProjectBackup,importProjectBackup,validateProjectBackup,prepareCompleteProjectBackup,previewCompleteProjectBackup,restoreCompleteProjectBackup } from '../projectBackup';
import { DatabaseBackup } from 'lucide-react';
import { ArchiveUpgradeBlocked,readArchiveDirectory,readArchiveEntry,flushArchive,setSimulationArchivePinned,maxPinnedSimulationArchives } from '../resultArchive';
import type { ProjectBackup as Backup } from '../projectBackup';
import type { ProjectArchivePreview } from '../projectArchive';
import type { ArchiveSummary } from '../resultArchive';
import { download } from '../storage';

type Pending={project:Backup;token?:string;batches:number;runs:number};
export function ProjectBackup({canReplace,onRestoring}:{canReplace:boolean;onRestoring:(active:boolean)=>void}){
 const file=useRef<HTMLInputElement>(null);
 const [withResults,setWithResults]=useState(false),[pending,setPending]=useState<Pending|null>(null);
 const [message,setMessage]=useState(''),[runs,setRuns]=useState<ArchiveSummary[]>([]),[busy,setBusy]=useState(false);
 const [directory,setDirectory]=useState<'reading'|'ready'|'blocked'|'failed'>('reading');
 const [retry,setRetry]=useState(0);
 useEffect(()=>{
  let request=0;
  function refresh(){
   const current=++request;
   void flushArchive().then(readArchiveDirectory).then(rows=>{
    if(current===request){setRuns(rows);setDirectory('ready');}
   }).catch(error=>{
    if(current===request)setDirectory(error instanceof ArchiveUpgradeBlocked?'blocked':'failed');
   });
  }
  refresh();
  window.addEventListener('signal-lab:archive-updated',refresh);
  return()=>{request++;window.removeEventListener('signal-lab:archive-updated',refresh);};
 },[retry]);
 const ready=directory==='ready';
 async function downloadRun(summary:ArchiveSummary){
  try{
   const row=await readArchiveEntry(summary.id);
   if(!row||row.at!==summary.at||row.endpoint!==summary.endpoint){
    setRuns(await readArchiveDirectory());
    throw Error('此存档已变更，请在刷新后的列表中重新选择。');
   }
   download('spice-run-'+row.id+'.json',JSON.stringify(row,null,2),'application/json');
  }catch(error){setMessage('下载失败，'+(error as Error).message);}
 }
 async function pin(summary:ArchiveSummary){
  setBusy(true);setMessage('');
  try{await setSimulationArchivePinned(summary.id,!summary.pinned,summary);}
  catch(error){
   setMessage((error as Error).message);
   try{setRuns(await readArchiveDirectory());}catch{/* Keep the original error visible. */}
  }
  finally{setBusy(false);}
 }
 async function save(){
  setBusy(true);setMessage(withResults?'正在打包课程记录与全部服务端批次，较大归档需要一些时间。':'正在导出课程设置…');
  try{
   if(withResults){
    const archive=await prepareCompleteProjectBackup(localStorage);
    const link=document.createElement('a');
    link.href='/api/project-archive/'+encodeURIComponent(archive.token);
    link.download='signal-lab-project.siglab';document.body.append(link);link.click();link.remove();
    setMessage('已准备完整归档 · '+archive.batches+' 个后台批次 · '+archive.runs+' 次运行 · '+(archive.bytes/1024/1024).toFixed(1)+' MiB。请保留下载的 .siglab 文件。');
   }else{
    const data=await exportProjectBackup(localStorage,false);
    download('signal-lab-project.json',JSON.stringify(data,null,2),'application/json');
    setMessage('已导出课程设置 · '+Object.keys(data.settings).length+' 项。');
   }
  }catch(error){setMessage('导出失败：'+(error as Error).message);}
  finally{setBusy(false);}
 }
 async function inspect(selected:File){
  setBusy(true);setPending(null);setMessage('正在校验归档内容与波形…');
  try{
   const signature=new Uint8Array(await selected.slice(0,2).arrayBuffer());
   if(signature[0]===31&&signature[1]===139){
    const preview=await previewCompleteProjectBackup(selected);
    setPending(preview);
   }else{
    if(selected.size>64*1024*1024)throw Error('JSON 项目超过 64 MiB，请使用完整 .siglab 归档');
    setPending({project:validateProjectBackup(JSON.parse(await selected.text())),batches:0,runs:0});
   }
   setMessage('校验完成，可确认恢复。运行中的归档批次恢复为中断状态，可继续补跑。');
  }catch(error){setMessage('导入失败：'+(error as Error).message);}
  finally{setBusy(false);}
 }
 async function restore(){
  if(!pending||!canReplace)return;
  onRestoring(true);
  setBusy(true);setMessage('正在恢复课程与实验档案…');
  try{
   if(pending.token)await restoreCompleteProjectBackup(pending as ProjectArchivePreview,localStorage);
   else await importProjectBackup(pending.project,localStorage);
   window.location.reload();
  }catch(error){setMessage('恢复未完成，'+(error as Error).message);setBusy(false);onRestoring(false);}
 }
 return <section className="project-backup"><h3><DatabaseBackup size={17}/>整个学习项目</h3>
  <p>JSON 备份含课程进度、笔记、实验和波形布局。勾选下方选项后，另存为含原始波形及后台批次的 .siglab 文件。</p>
  <label><input type="checkbox" checked={withResults} disabled={busy||(!ready&&!withResults)} onChange={e=>setWithResults(e.target.checked)}/>附带仿真结果、完整日志与蒙特卡洛批次</label>
  <div className="button-row"><button disabled={busy||!canReplace||(withResults&&!ready)} onClick={()=>void save()}>导出整个学习项目</button><button disabled={busy} onClick={()=>file.current?.click()}>导入学习项目</button></div>
  <input ref={file} type="file" accept=".json,.siglab,application/json,application/octet-stream,application/gzip" hidden aria-label="学习项目备份文件" onChange={e=>{const selected=e.target.files?.[0];e.target.value='';if(selected)void inspect(selected);}}/>
  {pending&&<div className="notice"><p>待恢复 · {new Date(pending.project.at).toLocaleString('zh-CN')} · {Object.keys(pending.project.settings).length} 项设置 · {pending.project.results.length} 项课程存档 · {pending.batches} 个后台批次 · {pending.runs} 次批次运行。</p>
   <p>恢复会替换浏览器中的项目设置和记录。后台批次按原编号合并，相同归档可重复导入；编号相同而内容不同会提示冲突。</p>
   <button disabled={busy||!canReplace} onClick={()=>void restore()}>恢复此学习项目</button><button disabled={busy} onClick={()=>setPending(null)}>取消恢复</button></div>}
  <p role="status">{message}</p>
  {directory==='blocked'&&<p className="notice" role="alert">旧标签页正在使用仿真档案。请关闭其他课程或工作台标签页，目录会自动刷新。当前仍可导出课程 JSON。</p>}
  {directory==='failed'&&<div className="notice" role="alert">
   <p>仿真存档暂不可用，仍可导出参数、笔记与进度。</p>
   <button disabled={busy} onClick={()=>{setDirectory('reading');setRetry(n=>n+1);}}>重新读取档案</button>
  </div>}
  {directory==='reading'&&<p>正在读取历史仿真目录…</p>}
  {ready&&<details>
   <summary>历史仿真原始存档 · {runs.length} 次</summary>
   <p>固定基准 {runs.filter(r=>r.pinned).length} / {maxPinnedSimulationArchives}，另保留最近 20 项临时运行。下载包含网表、激励、波形和日志。</p>
   {runs.map(r=><div className="archive-run" key={r.id}>
    <span>{r.pinned?'固定基准 · ':''}{r.endpoint.replace('/api/','')} · {new Date(r.at).toLocaleString('zh-CN')}</span>
    <button disabled={busy} aria-pressed={!!r.pinned} onClick={()=>void pin(r)}>{r.pinned?'取消固定':'固定基准'}</button>
    <button disabled={busy} onClick={()=>void downloadRun(r)}>下载完整运行</button>
   </div>)}
  </details>}
 </section>;
}
