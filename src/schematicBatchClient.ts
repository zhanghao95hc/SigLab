import type { CircuitResult, Schematic } from './schematic.ts';
import { archiveSimulation } from './resultArchive.ts';
import { maxParallelSimulations, schematicBatchRequestLimit, schematicRequestLimit } from './simulationBatch.ts';
import { postSimulation, SimulationRequestError } from './simulationRequest.ts';
import { validateSimulationProvenance } from './simulationProvenance.ts';
import type { SimulationProvenance } from './simulationProvenance.ts';

type Pending = {
 graph: Schematic;
 json: string;
 bytes: number;
 resolve: (result: CircuitResult) => void;
 reject: (error: SimulationRequestError) => void;
};

async function receiveBatch(batch: Pending[]) {
 const open = new Set(batch);
 const controller = new AbortController();
 let timeout: ReturnType<typeof setTimeout>;
 const resetTimeout = () => {
  clearTimeout(timeout);
  timeout = setTimeout(()=>controller.abort(),120000);
 };
 resetTimeout();
 try {
  const response = await fetch('/api/schematic/batch',{
   method:'POST',headers:{'Content-Type':'application/json'},
   body:'{"graphs":['+batch.map(task=>task.json).join(',')+']}',
   signal:controller.signal,
  });
  if (!response.ok) {
   const detail = await response.json().catch(()=>null);
   throw new SimulationRequestError(detail?.error || `并行仿真请求失败（HTTP ${response.status}）。`);
  }
  if (!response.body || !response.headers.get('content-type')?.startsWith('application/x-ndjson'))
   throw new SimulationRequestError('本地仿真服务未返回可读取的批次结果。');
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  while (true) {
   const {done,value} = await reader.read();
   if (done) break;
   resetTimeout();
   buffer += value;
   let end: number;
   while ((end = buffer.indexOf('\n')) !== -1) {
    const record = JSON.parse(buffer.slice(0,end)) as {index:number;result?:CircuitResult;error?:string;log?:string;provenance?:SimulationProvenance};
    buffer = buffer.slice(end+1);
    const task = batch[record.index];
    if (!open.has(task)) throw new SimulationRequestError('本地服务返回的仿真任务编号无效。');
    open.delete(task);
    if (record.result?.engine === 'ngspice') {
     archiveSimulation('/api/schematic',{graph:task.graph},record.result);
     task.resolve(record.result);
    } else task.reject(new SimulationRequestError(record.error || '求解失败',record.log,record.provenance===undefined?undefined:validateSimulationProvenance(record.provenance),record));
   }
  }
  if (open.size) throw new SimulationRequestError('批次连接提前结束，部分仿真未返回结果。');
 } catch (error) {
  const failure = error instanceof SimulationRequestError ? error :
   new SimulationRequestError(controller.signal.aborted?'等待并行仿真结果超时。':'并行仿真连接中断，请检查本地服务。');
  for (const task of open) task.reject(failure);
 } finally {
  clearTimeout(timeout!);
  controller.abort();
 }
}

export function createSchematicSolver(parallelism: number) {
 if (parallelism <= 4) return (graph: Schematic) => postSimulation<CircuitResult>('/api/schematic',{graph});

 const pending: Pending[] = [];
 const encoder = new TextEncoder();
 let active = 0, timer: ReturnType<typeof setTimeout> | undefined;
 const flush = () => {
  timer = undefined;
  // Leave browser connections available for health checks and other local requests.
  while (pending.length && active < 3) {
   const batch: Pending[] = [];
   let bytes = 16;
   while (pending.length && batch.length < maxParallelSimulations && bytes + pending[0].bytes + 1 <= schematicBatchRequestLimit) {
    const task = pending.shift()!;
    batch.push(task);
    bytes += task.bytes + 1;
   }
   active++;
   void receiveBatch(batch).finally(()=>{ active--; if (pending.length && !timer) timer = setTimeout(flush,8); });
  }
 };

 return (graph: Schematic) => new Promise<CircuitResult>((resolve,reject)=>{
  const json = JSON.stringify(graph), bytes = encoder.encode(json).length;
  if (bytes > schematicRequestLimit) {
   reject(new SimulationRequestError('单项电路请求过大'));
   return;
  }
  pending.push({graph,json,bytes,resolve,reject});
  if (!timer) {
   if (typeof window !== 'undefined') window.dispatchEvent(new Event('signal-lab:simulation-request'));
   timer = setTimeout(flush,8);
  }
 });
}
