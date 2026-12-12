import type { ServerResponse } from 'node:http';
import type { SimulationJob, SimulationQueue } from './simulationQueue.ts';
import { maxParallelSimulations, schematicRequestLimit } from '../src/simulationBatch.ts';
import { validateSchematic, type Schematic } from '../src/schematic.ts';
import { estimateSchematicMemory } from './simulationResources.ts';

export async function streamSchematicBatch(
 graphs: unknown, response: ServerResponse, queue: SimulationQueue,
 solve: (graph: Schematic) => Promise<unknown>, diagnostic: (error: unknown) => { error: string; log?: string },
) {
 if (!Array.isArray(graphs) || !graphs.length || graphs.length > maxParallelSimulations) throw Error('批次必须包含 1 至 32 项分析');
 if (response.destroyed) return;
 response.writeHead(200, {'Content-Type':'application/x-ndjson; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
 response.flushHeaders();
 const jobs: SimulationJob<unknown>[] = [];
 const disconnect = () => { for (const job of jobs) queue.cancel(job, true); };
 response.once('close',disconnect);
 let writes = Promise.resolve();
 function send(record: unknown) {
  writes = writes.then(async () => {
   if (response.destroyed) return;
   const line = JSON.stringify(record)+'\n';
   await new Promise<void>(resolve => { response.write(line,()=>resolve()); });
  });
  return writes;
 }
 try {
  await Promise.allSettled(graphs.map(async (graph,index) => {
   try {
    if (Buffer.byteLength(JSON.stringify(graph)) > schematicRequestLimit) throw Error('单项电路请求过大');
    const circuit = validateSchematic(graph);
    const job = queue.submit(()=>solve(circuit),1,estimateSchematicMemory(circuit));
    jobs.push(job);
    const result = await job.completion;
    await send({index,result});
   } catch(error) {
    await send({index,...diagnostic(error)});
   }
  }));
 } finally {
  response.off('close',disconnect);
  if(!response.destroyed)response.end();
 }
}
