import { failureStages } from '../attemptEvidence';
import { download } from '../storage';
import type { WorkbenchRun } from '../workbenchExperiment';

export function FailureEvidence({run}:{run?:WorkbenchRun|null}){
 const deck=run?.netlist;
 return <section aria-label="失败尝试的证据" className="attempt-evidence">
  <h3>失败尝试 · {run?.label??'未记录分析'} · {run?.stage?failureStages[run.stage]:'阶段未记录'}</h3>
  {run&&<p>{run.point} · {new Date(run.at).toLocaleString('zh-CN')} · ID {run.id}</p>}
  {run?.snapshot&&<button onClick={e=>download('attempt-'+run.id+'.json',JSON.stringify(run,null,2),'application/json',e.currentTarget.ownerDocument)}>下载失败快照与条件</button>}
  {deck&&run?<details open><summary>失败尝试的网表</summary>
   <button onClick={e=>download('attempt-'+run.id+'.cir',deck,'text/plain',e.currentTarget.ownerDocument)}>下载失败网表</button>
   <pre tabIndex={0}>{deck}</pre></details>:<p>此尝试没有可用网表。可能在生成前失败，或服务未返回网表。</p>}
 </section>;
}
