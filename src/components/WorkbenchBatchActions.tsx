import type { BatchSummary, RetryMode } from '../workbenchBatches';

export const batchStateLabels={running:'后台求解中',stopping:'正在停止',stopped:'已停止',complete:'已结束',interrupted:'服务曾中断'};

export function WorkbenchBatchActions({batch,failed,unfinished,disabled,onStop,onRetry}:{
 batch?:BatchSummary;failed:number;unfinished:number;disabled?:boolean;onStop:()=>void;onRetry:(mode:RetryMode)=>void;
}){
 const active=batch?.state==='running'||batch?.state==='stopping';
 return <div className="wb-batch-actions">
  {batch&&<p role="status"><strong>{batchStateLabels[batch.state]}</strong> · {batch.done} / {batch.total} 项 · 第 {batch.attempt} 轮 · 并行 {batch.parallelism}{batch.error&&<small>{batch.error}</small>}</p>}
  {active&&<button disabled={batch.state==='stopping'} onClick={onStop}>停止此批次</button>}
  {!active&&failed>0&&<button disabled={disabled} onClick={()=>onRetry('failed')}>补跑失败项（{failed}）</button>}
  {!active&&unfinished>0&&<button disabled={disabled} onClick={()=>onRetry('unfinished')}>补跑未完成项（{unfinished}）</button>}
 </div>;
}
