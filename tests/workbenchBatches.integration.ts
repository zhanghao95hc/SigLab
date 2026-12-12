import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';
import { simulateSchematic } from '../server/schematicSpice.ts';
import { SimulationQueue } from '../server/simulationQueue.ts';
import { WorkbenchBatches } from '../server/workbenchBatches.ts';
import { createMontePlan, monteValues, validateMonteReport } from '../src/monteCarlo.ts';
import { schematicExample } from '../src/schematic.ts';
import { defaultExperiment } from '../src/workbenchExperiment.ts';
import { defaultOutput } from '../src/workbenchWaveforms.ts';

async function settled(api:WorkbenchBatches,id:string){
 for(let tries=0;tries<250;tries++){
  const current=api.get(id)!;
  if(!['running','stopping'].includes(current.state))return current;
  await delay(20);
 }
 throw Error('batch did not settle');
}

test('stopping a memory-blocked sweep clears queued and capacity-blocked jobs and permits archive recovery',async()=>{
 const maximumBytes=64*1024*1024;
 let availableBytes=0,calls=0;
 const queue=new SimulationQueue(1,1,{memory:()=>({maximumBytes,availableBytes})});
 const solve=async(graph:ReturnType<typeof schematicExample>)=>{calls++;return simulateSchematic(graph);};
 const source=new WorkbenchBatches(':memory:',queue,solve);
 const restored=new WorkbenchBatches(':memory:',queue,solve);
 const graph=schematicExample('rc'),setup=defaultExperiment(graph);
 setup.sweep={...setup.sweep,enabled:true,values:'-40,27,85'};
 const id=crypto.randomUUID();
 try{
  source.start({id,kind:'sweep',graph,setup,parallelism:2});
  assert.equal(queue.summary().waiting,1);
  assert.equal(queue.summary().running,0);
  source.stop(id);
  const stopped=await settled(source,id);
  assert.equal(stopped.state,'stopped');
  assert.equal(stopped.unfinished,3);
  assert.equal(stopped.failed,0);
  assert.equal(stopped.runIds.length,0);
  assert.equal(queue.summary().waiting,0);
  assert.equal(calls,0);
  restored.importArchive(source.exportArchive());
  assert.deepEqual(restored.get(id),stopped);
  availableBytes=maximumBytes;
  restored.retry(id,'unfinished',1);
  const done=await settled(restored,id);
  assert.equal(done.state,'complete');
  assert.equal(done.failed,0);
  assert.equal(calls,3);
 }finally{
  availableBytes=maximumBytes;
  source.close();
  restored.close();
 }
});

for(const constrained of [false,true])test('stopped Monte Carlo resumes the same draws after '+(constrained?'retaining only OP under memory pressure':'finishing the active draw'),async()=>{
 let availableBytes=512*1024**2;
 const queue=new SimulationQueue(1,16,{memory:()=>({maximumBytes:512*1024**2,availableBytes})});
 let release!:()=>void,entered!:()=>void;
 const gate=new Promise<void>(r=>release=r),started=new Promise<void>(r=>entered=r);
 const calls:string[]=[];
 const api=new WorkbenchBatches(':memory:',queue,async graph=>{
  calls.push(graph.analysis.kind);
  entered();
  await gate;
  return simulateSchematic(graph);
 });
 const graph=schematicExample('rc'),setup=defaultExperiment(graph),id=crypto.randomUUID();
 setup.version=2;
 setup.variables=[{name:'Rload',value:'10k',targets:['R1.value']}];
 setup.outputs=[defaultOutput('n2')];
 setup.analyses.find(a=>a.analysis.kind==='op')!.enabled=true;
 setup.monteCarlo={version:1,enabled:true,count:2,seed:3777,rules:[{id:'r',target:'Rload',parameter:'variable',distribution:'normal',scope:'shared',spread:'5'}],
  assignments:[{outputId:'probe',analysis:'tran'}]};
 try{
  api.start({id,kind:'monte',graph,setup,parallelism:2});
  await started;
  assert.equal(queue.summary().waiting,1);
  if(constrained)availableBytes=0;
  api.stop(id);
  release();
  const stopped=await settled(api,id);
  if(stopped.kind!=='monte')throw Error('expected Monte Carlo');
  assert.equal(stopped.state,'stopped');
  assert.deepEqual(calls,constrained?['op']:['op','tran']);
  assert.equal(queue.summary().waiting,0);
  assert.equal(stopped.unfinished,constrained?2:1);
  assert.equal(stopped.failed,0);
  assert.equal(stopped.report.samples[1].jobs.length,0);
  const op=stopped.report.samples[0].jobs[0];
  assert.equal(op.state,'done');
  assert.doesNotThrow(()=>api.validateArchive(api.exportArchive()));
  availableBytes=512*1024**2;
  api.retry(id,'unfinished',1);
  const done=await settled(api,id);
  if(done.kind!=='monte')throw Error('expected Monte Carlo');
  assert.equal(done.state,'complete');
  assert.equal(done.failed,0);
  assert.deepEqual(calls,['op','tran','op','tran']);
  assert.deepEqual(done.report.samples[0].jobs[0],op);
  assert.deepEqual(done.report.samples.map(s=>s.values),stopped.report.samples.map(s=>s.values));
 }finally{release();api.close();}
});

test('server sweep checkpoints across reopening and retries failed and unfinished rows separately',async()=>{
 const dir=await mkdtemp(path.join(tmpdir(),'signal-lab-sweep-db-')),file=path.join(dir,'batches.sqlite');
 const queue=new SimulationQueue(2),calls:number[]=[];
 let failed=false,release!:()=>void;
 const gate=new Promise<void>(resolve=>{release=resolve;});
 const api=new WorkbenchBatches(file,queue,async graph=>{
  calls.push(graph.temperatureC!);
  await gate;
  if(graph.temperatureC===-40&&!failed){failed=true;throw Error('transient test error');}
  return simulateSchematic(graph);
 });
 let reopened:WorkbenchBatches|undefined;
 try{
  const id=crypto.randomUUID(),graph=schematicExample('rc'),setup=defaultExperiment(graph);
  setup.sweep={...setup.sweep,enabled:true,values:'-40,27,85'};
  assert.equal(api.start({id,kind:'sweep',graph,setup,cellId:'rc',parallelism:1}).state,'running');
  assert.equal(api.list(null).length,0);
  assert.equal(api.list('rc')[0].id,id);
  assert.deepEqual(calls,[-40]);
  assert.equal(api.stop(id)?.state,'stopping');
  release();
  const stopped=await settled(api,id);
  assert.equal(stopped.state,'stopped');
  assert.equal(stopped.failed,1);
  assert.equal(stopped.unfinished,2);
  api.close();

  // A previously running service that exited leaves its latest committed items.
  const disk=new DatabaseSync(file);
  disk.prepare("UPDATE batches SET state='running' WHERE id=?").run(id);
  disk.close();
  reopened=new WorkbenchBatches(file,queue,async graph=>{calls.push(graph.temperatureC!);return simulateSchematic(graph);});
  assert.equal(reopened.get(id)?.state,'interrupted');
  assert.equal(reopened.retry(id,'failed',2)?.attempt,2);
  assert.throws(()=>reopened!.retry(id,'unfinished',1),/仍在运行/);
  const retried=await settled(reopened,id);
  assert.equal(retried.failed,0);
  assert.equal(retried.unfinished,2);
  assert.deepEqual(calls,[-40,-40]);
  assert.equal(retried.kind,'sweep');
  if(retried.kind!=='sweep')throw Error('wrong report kind');
  const firstRun=retried.report.rows[0].runId;
  reopened.retry(id,'unfinished',2);
  const complete=await settled(reopened,id);
  assert.equal(complete.state,'complete');
  if(complete.kind!=='sweep')throw Error('wrong report kind');
  assert.equal(complete.report.rows[0].runId,firstRun);
  assert.deepEqual(calls,[-40,-40,27,85]);
  assert.ok(reopened.runs(id)?.filter(run=>run.state==='done').every(run=>run.result?.engine==='ngspice'));
 }finally{
  release();api.close();reopened?.close();
  await rm(dir,{recursive:true,force:true});
 }
});

test('Monte Carlo retries only missing analyses and preserves named samples, seed and exact draws',async()=>{
 const dir=await mkdtemp(path.join(tmpdir(),'signal-lab-monte-db-'));
 const graph=schematicExample('rc'),setup=defaultExperiment(graph);
 setup.version=2;
 setup.variables=[{name:'Rload',value:'10k',targets:['R1.value']}];
 setup.outputs=[defaultOutput('n2')];
 setup.analyses.find(item=>item.analysis.kind==='op')!.enabled=true;
 setup.monteCarlo={version:1,enabled:true,count:4,seed:3777,rules:[{id:'r',target:'Rload',parameter:'variable',distribution:'normal',scope:'shared',spread:'5'}],
  assignments:[{outputId:'probe',analysis:'tran'}]};
 const plan=createMontePlan(graph,setup),expected=monteValues(plan,2)[0],calls:{value:number;kind:string}[]=[];
 let failed=false;
 const api=new WorkbenchBatches(path.join(dir,'batches.sqlite'),new SimulationQueue(2),async point=>{
  const value=Number(point.devices.find(d=>d.id==='R1')!.values.value),kind=point.analysis.kind;
  calls.push({value,kind});
  if(!failed&&value===expected&&kind==='tran'){failed=true;throw Error('transient test error');}
  return simulateSchematic(point);
 });
 try{
  const id=crypto.randomUUID();
  api.start({id,kind:'monte',graph,setup,parallelism:2});
  const initial=await settled(api,id);
  if(initial.kind!=='monte')throw Error('wrong report kind');
  assert.equal(initial.report.samples[1].state,'failed');
  const finished=initial.report.samples[1].jobs.find(job=>job.analysis==='op')!;
  api.retry(id,'failed',2);
  const retried=await settled(api,id);
  if(retried.kind!=='monte')throw Error('wrong report kind');
  assert.equal(retried.id,initial.id);
  assert.equal(retried.report.setup.monteCarlo!.seed,3777);
  assert.deepEqual(retried.report.samples.map(sample=>[sample.index,sample.values]),initial.report.samples.map(sample=>[sample.index,sample.values]));
  assert.deepEqual(retried.report.samples[1].jobs[0],finished);
  assert.deepEqual(retried.report.samples.filter(s=>s.index!==2),initial.report.samples.filter(s=>s.index!==2));
  assert.equal(calls.length,9);
  assert.deepEqual(calls.at(-1),{value:expected,kind:'tran'});
  assert.ok(retried.report.samples.every(sample=>sample.state==='done'));
  assert.doesNotThrow(()=>validateMonteReport(retried.report));
 }finally{api.close();await rm(dir,{recursive:true,force:true});}
});
