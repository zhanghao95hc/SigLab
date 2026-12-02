import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp,rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { randomBytes } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { WorkbenchBatches,BatchStorageQuota } from '../server/workbenchBatches.ts';
import { SimulationQueue } from '../server/simulationQueue.ts';
import { simulateSchematic } from '../server/schematicSpice.ts';
import { schematicExample } from '../src/schematic.ts';
import { defaultExperiment } from '../src/workbenchExperiment.ts';
import { defaultOutput } from '../src/workbenchWaveforms.ts';
import { foldedPvtPlan } from '../src/workbenchPvt.ts';
import { createSimulationProvenance } from '../src/simulationProvenance.ts';

const MiB=1024*1024,provenance=createSimulationProvenance({name:'ngspice',version:'47'});
async function settled(api:WorkbenchBatches,id:string){for(let i=0;i<2000;i++){const b=api.get(id)!;if(!['running','stopping'].includes(b.state))return b;await delay(20);}throw Error('Timeout');}

test('quota interrupts a sweep without deleting completed points and resumes only unfinished points after increasing the budget',async()=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),'sl-quota-sweep-')),file=path.join(dir,'batches.sqlite');
 let calls=0;
 let api=new WorkbenchBatches(file,new SimulationQueue(1),async g=>{
  const result=await simulateSchematic(g);calls++;return {...result,log:calls===2?'large'.repeat(60000):result.log};
 },provenance,128*1024);
 try{
  const graph=schematicExample('rc'),setup=defaultExperiment(graph);setup.sweep={...setup.sweep,enabled:true,values:'-40,27,85'};
  const id=crypto.randomUUID();api.start({id,kind:'sweep',graph,setup,parallelism:1});const interrupted=await settled(api,id);
  assert.equal(interrupted.state,'interrupted');assert.match(interrupted.error!,/存储配额/);assert.equal(interrupted.done,1);assert.ok(calls>=1&&calls<=2);const firstAttemptCalls=calls;
  if(interrupted.kind!=='sweep')throw Error('sweep expected');
  const first=interrupted.report.rows[0],original=api.runs(id,first.runId!)![0];assert.equal(first.state,'done');
  api.close();api=new WorkbenchBatches(file,new SimulationQueue(1),g=>simulateSchematic(g),provenance,1);
  assert.throws(()=>api.start({id:crypto.randomUUID(),kind:'sweep',graph,setup,parallelism:1}),BatchStorageQuota);
  api.close();api=new WorkbenchBatches(file,new SimulationQueue(1),async g=>{calls++;return simulateSchematic(g);},provenance,8*MiB);
  api.retry(id,'unfinished',1);const completed=await settled(api,id);assert.equal(completed.done,3);assert.equal(calls,firstAttemptCalls+2);assert.equal(completed.failed,0);assert.deepEqual(api.runs(id,first.runId!)![0],original);
  assert.equal(api.storageUsage().limitBytes,8*MiB);assert.ok(api.storageUsage().usedBytes<=8*MiB);
 }finally{api.close();await rm(dir,{recursive:true,force:true});}
});

test('quota preserves finished Monte Carlo analyses and original seed while retrying the unsaved analysis',async()=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),'sl-quota-monte-')),file=path.join(dir,'batches.sqlite');
 let calls=0;
 let api=new WorkbenchBatches(file,new SimulationQueue(1),async g=>{
  const r=await simulateSchematic(g);calls++;return {...r,log:calls===2?'large'.repeat(60000):r.log};
 },provenance,128*1024);
 try{
  const graph=schematicExample('rc'),setup=defaultExperiment(graph);setup.version=2;setup.variables=[{name:'Rload',value:'10k',targets:['R1.value']}];setup.outputs=[defaultOutput('n2')];setup.analyses.find(a=>a.analysis.kind==='op')!.enabled=true;
  setup.monteCarlo={version:1,enabled:true,count:2,seed:3777,rules:[{id:'r',target:'Rload',parameter:'variable',distribution:'normal',scope:'shared',spread:'5'}],assignments:[{outputId:'probe',analysis:'tran'}]};
  const id=crypto.randomUUID();api.start({id,kind:'monte',graph,setup,parallelism:1});const interrupted=await settled(api,id);
  assert.equal(interrupted.kind,'monte');if(interrupted.kind!=='monte')throw Error('MC expected');
  assert.equal(interrupted.state,'interrupted');assert.match(interrupted.error!,/存储配额/);assert.equal(interrupted.report.samples[0].jobs.length,1);assert.equal(interrupted.report.samples[0].jobs[0].state,'done');
  const first=interrupted.report.samples[0],opRun=api.runs(id,first.jobs[0].runId!)![0];assert.equal(calls,2);
  api.close();api=new WorkbenchBatches(file,new SimulationQueue(1),async g=>{calls++;return simulateSchematic(g);},provenance,8*MiB);
  api.retry(id,'unfinished',1);const completed=await settled(api,id);if(completed.kind!=='monte')throw Error('MC expected');
  assert.equal(completed.state,'complete');assert.equal(calls,5);assert.equal(completed.report.setup.monteCarlo!.seed,3777);assert.deepEqual(completed.report.samples[0].values,first.values);assert.deepEqual(api.runs(id,first.jobs[0].runId!)![0],opRun);
 }finally{api.close();await rm(dir,{recursive:true,force:true});}
});

test('PVT quota preserves seeded samples, rejects oversized archive imports atomically and permits replay while over budget',async()=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),'sl-quota-pvt-')),file=path.join(dir,'batches.sqlite');
 let calls=0;
 let api=new WorkbenchBatches(file,new SimulationQueue(1),async(g,n)=>{
  const result=await simulateSchematic(g,undefined,n);calls++;return {...result,log:calls===2?randomBytes(400*1024).toString('hex'):result.log};
 },provenance,256*1024);
 let target=new WorkbenchBatches(path.join(dir,'target.sqlite'),new SimulationQueue(1),(g,n)=>simulateSchematic(g,undefined,n),provenance,40*1024);
 try{
  const plan=foldedPvtPlan();plan.corners=['TT'];plan.voltages=[3.3];plan.temperatures=[27];plan.sampling={seed:91,count:3};plan.benches=plan.benches.slice(0,1).map(b=>({...b,mismatchRules:[{id:'input-vto',target:'M1',parameter:'vto',scope:'local' as const,distribution:'normal' as const,scale:'absolute' as const,spread:'1m'}]}));
  const id=crypto.randomUUID();api.start({id,kind:'pvt',plan,parallelism:1});const interrupted=await settled(api,id);if(interrupted.kind!=='pvt')throw Error('PVT expected');
  assert.equal(interrupted.state,'interrupted');assert.equal(interrupted.done,1);assert.equal(calls,2);assert.match(interrupted.error!,/存储配额/);
  const first=interrupted.report.rows[0],original=api.runs(id,first.runId!)![0];
  const archive=path.join(dir,'archive.sqlite');await api.snapshotDatabase(archive);
  assert.throws(()=>target.importDatabaseArchive(archive),BatchStorageQuota);assert.equal(target.list(null).length,0);
  assert.throws(()=>target.importArchive(api.exportArchive()),BatchStorageQuota);assert.equal(target.list(null).length,0);
  api.close();api=new WorkbenchBatches(file,new SimulationQueue(1),async(g,n)=>{calls++;return simulateSchematic(g,undefined,n);},provenance,8*MiB);
  api.retry(id,'unfinished',1);const completed=await settled(api,id);assert.equal(completed.state,'complete');assert.equal(calls,4);assert.equal(completed.done,3);assert.deepEqual(api.runs(id,first.runId!)![0],original);
  const completedArchive=api.exportArchive();target.close();target=new WorkbenchBatches(path.join(dir,'target.sqlite'),new SimulationQueue(1),(g,n)=>simulateSchematic(g,undefined,n),provenance,8*MiB);target.importArchive(completedArchive);target.close();
  target=new WorkbenchBatches(path.join(dir,'target.sqlite'),new SimulationQueue(1),(g,n)=>simulateSchematic(g,undefined,n),provenance,1);
  assert.deepEqual(target.importArchive(completedArchive),{importedIds:[],existingIds:[id]});assert.ok(target.storageUsage().usedBytes>target.storageUsage().limitBytes);assert.deepEqual(target.runs(id,first.runId!)![0],original);
  assert.throws(()=>target.appendPvt(id,[{condition:0,through:4}],1),BatchStorageQuota);assert.equal(target.get(id)!.total,3);
 }finally{api.close();target.close();await rm(dir,{recursive:true,force:true});}
});

test('disk-backed runs remain replayable beyond the recent-history limit and retained batches are included in full archives',async()=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),'sl-quota-retention-'));
 const api=new WorkbenchBatches(path.join(dir,'batches.sqlite'),new SimulationQueue(2),g=>simulateSchematic(g),provenance,8*MiB);
 try{
  const graph=schematicExample('rc'),setup=defaultExperiment(graph);setup.sweep={...setup.sweep,enabled:true,values:'0,10,20,30,40,50,60,70,80,90'};
  const id=crypto.randomUUID();api.start({id,kind:'sweep',graph,setup,parallelism:2});const first=await settled(api,id);if(first.kind!=='sweep')throw Error('sweep expected');
  assert.equal(first.done,10);assert.ok(api.runs(id)!.length<=8);assert.ok(api.runs(id,first.report.rows[0].runId!)![0].result);
  const ids=[id];
  for(let i=0;i<6;i++){const next=crypto.randomUUID();ids.push(next);api.start({id:next,kind:'sweep',graph,setup:{...setup,sweep:{...setup.sweep,values:'27'}},parallelism:1});await settled(api,next);}
  assert.equal(api.list(null).length,6);assert.ok(api.get(id));assert.ok(api.runs(id,first.report.rows[0].runId!)![0].result);
  const archive=api.exportArchive();assert.equal(archive.batches.length,7);assert.equal(archive.batches.find(b=>b.batch.id===id)!.runs.length,10);
 }finally{api.close();await rm(dir,{recursive:true,force:true});}
});
