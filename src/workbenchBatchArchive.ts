import { batchIdPattern } from './workbenchBatches.ts';
import type { BatchKind, BatchState } from './workbenchBatches.ts';

// Large projects use the streamed database container. JSON remains useful for small archives.
export const maxWorkbenchBatchArchiveBytes = 64 * 1024 * 1024;
export type ArchivedBatch = {
 id:string; kind:BatchKind; cell_id:string; name:string; at:string; state:BatchState;
 revision:number; attempt:number; parallelism:number; total:number; error:string|null; data:string; updated:number;
};
export type ArchivedBatchItem = {position:number;state:string;data:string};
export type ArchivedBatchRun = {id:string;cells:number;encoding:'json'|'gzip-base64';data:string};
export type WorkbenchBatchArchive = {
 format:'signal-lab-batch-archive'; version:1; at:string;
 batches:{batch:ArchivedBatch;items:ArchivedBatchItem[];runs:ArchivedBatchRun[]}[];
};

const itemStates=['waiting','planned','running','done','failed','invalid','stopped','interrupted'];
const batchStates=['running','stopping','stopped','complete','interrupted'];
const object=(v:unknown)=>{if(!v||typeof v!=='object'||Array.isArray(v))throw Error('批次归档格式无效');return v as Record<string,unknown>;};
const text=(v:unknown,max=1048576)=>{if(typeof v!=='string'||v.length>max)throw Error('批次归档文本无效');return v;};
const integer=(v:unknown,min=0,max=Number.MAX_SAFE_INTEGER)=>{if(typeof v!=='number'||!Number.isSafeInteger(v)||v<min||v>max)throw Error('批次归档数值无效');return v;};
const id=(v:unknown)=>{const value=text(v,100);if(!batchIdPattern.test(value))throw Error('批次归档标识无效');return value;};
const date=(v:unknown)=>{const value=text(v,40);if(!Number.isFinite(Date.parse(value)))throw Error('批次归档时间无效');return value;};

export function validateArchivedBatch(raw:unknown):ArchivedBatch{
 const b=object(raw),cell=text(b.cell_id,100);
 if(!['sweep','monte','pvt'].includes(String(b.kind))||!batchStates.includes(String(b.state))||cell&&!/^[\w-]{1,100}$/.test(cell))throw Error('批次归档状态无效');
 return {id:id(b.id),kind:b.kind as BatchKind,cell_id:cell,name:text(b.name,200),at:date(b.at),state:b.state as BatchState,
  revision:integer(b.revision,1),attempt:integer(b.attempt,1),parallelism:integer(b.parallelism,1,32),total:integer(b.total,1,4096),
  error:b.error===null?null:text(b.error,1048576),data:text(b.data,16*1024*1024),updated:integer(b.updated)};
}

export function validateArchivedBatchItem(raw:unknown,position:number):ArchivedBatchItem{
 const item=object(raw);if(item.position!==position||!itemStates.includes(String(item.state)))throw Error('批次归档任务顺序无效');
 return {position,state:String(item.state),data:text(item.data,16*1024*1024)};
}

export function validateWorkbenchBatchArchive(raw:unknown):WorkbenchBatchArchive{
 const a=object(raw);
 if(a.format!=='signal-lab-batch-archive'||a.version!==1||!Array.isArray(a.batches))throw Error('批次归档版本无效');
 if(new TextEncoder().encode(JSON.stringify(raw)).byteLength>maxWorkbenchBatchArchiveBytes)throw Error('JSON 批次归档超过 64 MiB，请使用完整项目归档');
 const batches=new Set<string>(),runs=new Set<string>();
 return {format:'signal-lab-batch-archive',version:1,at:date(a.at),batches:a.batches.map(value=>{
  const entry=object(value),batch=validateArchivedBatch(entry.batch);
  if(batches.has(batch.id)||!Array.isArray(entry.items)||entry.items.length!==batch.total||!Array.isArray(entry.runs))throw Error('批次归档任务不完整或编号重复');
  batches.add(batch.id);
  return {batch,items:entry.items.map(validateArchivedBatchItem),runs:entry.runs.map(value=>{
   const r=object(value),runId=id(r.id),encoding=r.encoding;
   if(runs.has(runId)||!['json','gzip-base64'].includes(String(encoding)))throw Error('批次归档运行编号或编码无效');
   runs.add(runId);
   return {id:runId,cells:integer(r.cells),encoding:encoding as ArchivedBatchRun['encoding'],data:text(r.data,maxWorkbenchBatchArchiveBytes)};
  })};
 })};
}
