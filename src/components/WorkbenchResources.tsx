import { useEffect,useState } from 'react';

type Health={queue:{running:number;waiting:number;slots:number;resources?:{maximumBytes:number;availableBytes:number;reservedBytes:number;waitingBytes:number;limited:boolean}};storage?:{bytes:number;reusableBytes:number;usedBytes?:number;limitBytes?:number;batches:number;runs:number};nodeRssBytes?:number;recommendedParallelism?:number};
const size=(bytes:number)=>bytes>=1024**3?(bytes/1024**3).toFixed(2)+' GiB':(bytes/1024**2).toFixed(1)+' MiB';
export function WorkbenchResources({onClose}:{onClose:()=>void}){
 const [health,setHealth]=useState<Health|null>(null),[error,setError]=useState('');
 useEffect(()=>{
  const abort=new AbortController();
  const load=async()=>{try{
   const response=await fetch('/api/health',{cache:'no-store',signal:AbortSignal.any([abort.signal,AbortSignal.timeout(5000)])});
   if(!response.ok)throw Error('无法读取本机资源');
   const data=await response.json();if(!abort.signal.aborted){setHealth(data);setError('');}
  }catch(e){if(!abort.signal.aborted)setError((e as Error).message);}};
  void load();const timer=setInterval(()=>void load(),3000);
  return()=>{abort.abort();clearInterval(timer);};
 },[]);
 const memory=health?.queue.resources;
 return <section className="sch-panel wb-resource-panel" aria-label="仿真资源与容量">
  <div className="wb-section-header"><h2>仿真资源与容量</h2><button onClick={onClose}>关闭资源面板</button></div>
  {error&&<p role="status">{error}</p>}
  {health&&<><dl className="wb-resource-values">
   <dt>并行</dt><dd>{health.queue.running} 运行 · {health.queue.waiting} 等待 · 最多 {health.queue.slots} 路</dd>
   <dt>默认建议</dt><dd>{health.recommendedParallelism??1} 路</dd>
   {memory&&<><dt>内存预算</dt><dd>{size(memory.maximumBytes)}</dd><dt>运行任务预计占用</dt><dd>{size(memory.reservedBytes)}</dd><dt>当前可用预算</dt><dd>{size(Math.min(memory.availableBytes,Math.max(0,memory.maximumBytes-memory.reservedBytes)))}</dd></>}
   {health.nodeRssBytes!==undefined&&<><dt>服务进程实际驻留</dt><dd>{size(health.nodeRssBytes)}</dd></>}
   {health.storage&&<><dt>批次数据库页占用</dt><dd>{size(health.storage.bytes)} · 可复用 {size(health.storage.reusableBytes)}</dd><dt>持久化记录</dt><dd>{health.storage.batches} 个批次 · {health.storage.runs} 次运行</dd></>}
   {health.storage?.limitBytes!==undefined&&<><dt>批次容量预算</dt><dd>{size(health.storage.usedBytes??health.storage.bytes)} / {size(health.storage.limitBytes)}</dd></>}
  </dl>
  {memory?.limited&&<p role="status">正在等待内存预算释放，完成当前求解后会继续派发。</p>}
  {health.storage?.limitBytes!==undefined&&(health.storage.usedBytes??health.storage.bytes)>.8*health.storage.limitBytes&&<p role="status">批次数据接近容量预算。请导出完整项目，并按需要调整 SIGNAL_LAB_STORAGE_MB 后重启服务。</p>}
  <p>任务预算计入求解器、原始向量和派生测量。预计占用用于调度，驻留值仅包含服务进程。可在启动服务前设置 SIGNAL_LAB_MEMORY_MB 调整内存预算。</p>
  <p>完整迁移请返回课程，打开“实验记录”并勾选附带仿真结果，导出 .siglab 归档。</p></>}
 </section>;
}
