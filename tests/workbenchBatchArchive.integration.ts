import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm, copyFile } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';
import { WorkbenchBatches } from '../server/workbenchBatches.ts';
import { SimulationQueue } from '../server/simulationQueue.ts';
import { simulateSchematic } from '../server/schematicSpice.ts';
import { mismatchPvtExample } from '../src/calculatorBatchExamples.ts';
import { createSimulationProvenance } from '../src/simulationProvenance.ts';
import { schematicExample } from '../src/schematic.ts';
import { defaultExperiment } from '../src/workbenchExperiment.ts';
import { defaultOutput } from '../src/workbenchWaveforms.ts';
import type { PvtArtifact } from '../src/pvtMismatch.ts';

const provenance=createSimulationProvenance({name:'ngspice',version:'47'}, {},process.platform+'-'+process.arch);
async function settled(api:WorkbenchBatches,id:string){
 for(let i=0;i<2000;i++){
  const result=api.get(id)!;
  if(!['running','stopping'].includes(result.state))return result;
  await delay(20);
 }throw Error('Batch did not settle');
}
const solve=(...args:Parameters<typeof simulateSchematic>)=>simulateSchematic(...args);

test('PVT mismatch database and JSON archives restore complete samples and two append rounds without replaying old runs',async()=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),'sl-batch-archive-'));
 let sourceCalls=0,targetCalls=0;
 const source=new WorkbenchBatches(path.join(dir,'source.sqlite'),new SimulationQueue(2),(g,n)=>{sourceCalls++;return solve(g,undefined,n);},provenance);
 const target=new WorkbenchBatches(path.join(dir,'target.sqlite'),new SimulationQueue(2),(g,n)=>{targetCalls++;return solve(g,undefined,n);},provenance);
 const jsonTarget=new WorkbenchBatches(path.join(dir,'json.sqlite'),new SimulationQueue(2),(g,n)=>solve(g,undefined,n),provenance);
 try{
  const plan=mismatchPvtExample(2),id=crypto.randomUUID();plan.corners=['TT'];plan.voltages=[1.8];plan.temperatures=[27,85];
  source.start({id,kind:'pvt',plan,parallelism:2,cellId:'saved-cell'});await settled(source,id);
  source.appendPvt(id,[{condition:1,through:3}],2);await settled(source,id);
  source.appendPvt(id,[{condition:0,through:3}],2);const original=await settled(source,id);
  assert.equal(original.kind,'pvt');if(original.kind!=='pvt')throw Error('PVT expected');
  assert.equal(original.report.rounds!.length,2);assert.equal(original.done,12);assert.equal(sourceCalls,12);
  const first=original.report.rows[0],last=original.report.rows.at(-1)!;
  const firstArtifact=source.runs(id,first.runId!)![0] as PvtArtifact,lastArtifact=source.runs(id,last.runId!)![0] as PvtArtifact;
  const file=path.join(dir,'snapshot.sqlite');await source.snapshotDatabase(file);
  assert.deepEqual(source.validateDatabaseArchive(file),{batches:1,runs:12});
  assert.deepEqual(target.importDatabaseArchive(file),{importedIds:[id],existingIds:[]});
  assert.equal(targetCalls,0);assert.deepEqual(target.get(id),original);
  assert.deepEqual(target.runs(id,first.runId!)![0],firstArtifact);assert.deepEqual(target.runs(id,last.runId!)![0],lastArtifact);
  assert.deepEqual(target.importDatabaseArchive(file),{importedIds:[],existingIds:[id]});
  const archive=source.exportArchive();assert.equal(archive.batches[0].batch.cell_id,'saved-cell');
  assert.deepEqual(jsonTarget.importArchive(archive),{importedIds:[id],existingIds:[]});
  assert.deepEqual(jsonTarget.importArchive(archive),{importedIds:[],existingIds:[id]});
  assert.deepEqual(jsonTarget.get(id),original);assert.deepEqual(jsonTarget.runs(id,last.runId!)![0],lastArtifact);
  target.appendPvt(id,[{condition:1,through:4}],2);const extended=await settled(target,id);
  assert.equal(extended.kind,'pvt');if(extended.kind!=='pvt')throw Error('PVT expected');
  assert.equal(targetCalls,2);assert.equal(extended.report.rounds!.length,3);
  assert.deepEqual(extended.report.rows.slice(0,12),original.report.rows);
  assert.equal((target.runs(id,extended.report.rows.at(-1)!.runId!)![0] as PvtArtifact).draw!.sample,4);
  assert.deepEqual(target.runs(id,first.runId!)![0],firstArtifact);
  assert.throws(()=>target.importDatabaseArchive(file),/同编号批次已有不同内容/);
  const corrupt=structuredClone(archive);corrupt.batches[0].items[0].data=JSON.stringify({...JSON.parse(corrupt.batches[0].items[0].data),sample:2});
  assert.throws(()=>jsonTarget.importArchive(corrupt),/样本任务无效/);assert.deepEqual(jsonTarget.get(id),original);
 }finally{source.close();target.close();jsonTarget.close();await rm(dir,{recursive:true,force:true});}
});

test('an active consistent database snapshot restores as interrupted and resumes original seed and reserved indices',async()=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),'sl-batch-live-archive-'));
 let release!:()=>void,entered!:()=>void;
 const gate=new Promise<void>(r=>release=r),started=new Promise<void>(r=>entered=r);
 const source=new WorkbenchBatches(path.join(dir,'source.sqlite'),new SimulationQueue(1),async(g,n)=>{entered();await gate;return solve(g,undefined,n);},provenance);
 let targetCalls=0;
 const target=new WorkbenchBatches(path.join(dir,'target.sqlite'),new SimulationQueue(1),(g,n)=>{targetCalls++;return solve(g,undefined,n);},provenance);
 let id='';
 try{
  const plan=mismatchPvtExample(2);plan.corners=['TT'];plan.voltages=[1.8];plan.temperatures=[27];plan.benches=plan.benches.slice(1);
  id=crypto.randomUUID();source.start({id,kind:'pvt',plan,parallelism:1});await started;
  const file=path.join(dir,'live.sqlite');await source.snapshotDatabase(file);
  target.importDatabaseArchive(file);assert.equal(target.get(id)!.state,'interrupted');assert.equal(targetCalls,0);
  target.retry(id,'unfinished',1);const done=await settled(target,id);
  assert.equal(targetCalls,2);assert.equal(done.kind,'pvt');if(done.kind!=='pvt')throw Error('PVT expected');
  assert.deepEqual(done.report.rows.map(r=>r.sample),[1,2]);
  assert.equal((target.runs(id,done.report.rows[1].runId!)![0] as PvtArtifact).draw!.seed,plan.sampling!.seed);
 }finally{if(id)source.stop(id);release();if(id)await settled(source,id);source.close();target.close();await rm(dir,{recursive:true,force:true});}
});

test('database import rejects unexpected schema and damaged artifacts before writing any batch',async()=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),'sl-batch-invalid-'));
 const source=new WorkbenchBatches(path.join(dir,'source.sqlite'),new SimulationQueue(1),(g,n)=>solve(g,undefined,n),provenance);
 const target=new WorkbenchBatches(path.join(dir,'target.sqlite'),new SimulationQueue(1),(g,n)=>solve(g,undefined,n),provenance);
 try{
  const graph=schematicExample('rc'),setup=defaultExperiment(graph);setup.sweep={...setup.sweep,enabled:true,values:'27,85'};
  const id=crypto.randomUUID();source.start({id,kind:'sweep',graph,setup,parallelism:1});await settled(source,id);
  const file=path.join(dir,'good.sqlite');await source.snapshotDatabase(file);
  const bad=path.join(dir,'bad.sqlite');await copyFile(file,bad);
  let db=new DatabaseSync(bad);db.exec('CREATE VIEW unexpected AS SELECT * FROM batches');db.close();
  assert.throws(()=>target.importDatabaseArchive(bad),/未知表、视图或触发器/);assert.equal(target.list(null).length,0);
  await copyFile(file,bad);db=new DatabaseSync(bad);db.prepare('UPDATE batch_runs SET data=? WHERE sequence=(SELECT min(sequence) FROM batch_runs)').run('invalid json');db.close();
  assert.throws(()=>target.importDatabaseArchive(bad));assert.equal(target.list(null).length,0);
  assert.deepEqual(target.importDatabaseArchive(file),{importedIds:[id],existingIds:[]});
  const json=source.exportArchive();assert.deepEqual(target.importArchive(json),{importedIds:[],existingIds:[id]});
 }finally{source.close();target.close();await rm(dir,{recursive:true,force:true});}
});

test('sweep resume is gated by numerical and solver versions while UI-only builds can retry',async()=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),'sl-batch-version-'));
 let api=new WorkbenchBatches(path.join(dir,'data.sqlite'),new SimulationQueue(1),async()=>{throw Error('sample failure');},provenance);
 try{
  const graph=schematicExample('rc'),setup=defaultExperiment(graph);setup.sweep={...setup.sweep,enabled:true,values:'27,85'};
  const id=crypto.randomUUID();api.start({id,kind:'sweep',graph,setup,parallelism:1});await settled(api,id);api.close();
  api=new WorkbenchBatches(path.join(dir,'data.sqlite'),new SimulationQueue(1),(g,n)=>solve(g,undefined,n),{...provenance,buildId:'ui-only-build'});
  assert.doesNotThrow(()=>api.retry(id,'failed',1));await settled(api,id);api.close();
  api=new WorkbenchBatches(path.join(dir,'data.sqlite'),new SimulationQueue(1),(g,n)=>solve(g,undefined,n),{...provenance,measurementVersion:'different-measurements'});
  assert.throws(()=>api.retry(id,'failed',1),/版本已变化/);
 }finally{api.close();await rm(dir,{recursive:true,force:true});}
});

test('Monte Carlo database restore retries only the failed analysis with original draws and preserves solver versions',async()=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),'sl-monte-archive-'));
 const graph=schematicExample('rc'),setup=defaultExperiment(graph);
 setup.version=2;setup.variables=[{name:'Rload',value:'10k',targets:['R1.value']}];setup.outputs=[defaultOutput('n2')];
 setup.analyses.find(a=>a.analysis.kind==='op')!.enabled=true;
 setup.monteCarlo={version:1,enabled:true,count:2,seed:3777,rules:[{id:'r',target:'Rload',parameter:'variable',distribution:'normal',scope:'shared',spread:'5'}],assignments:[{outputId:'probe',analysis:'tran'}]};
 let failed=false,targetCalls=0;
 const source=new WorkbenchBatches(path.join(dir,'source.sqlite'),new SimulationQueue(1),async(g,n)=>{
  if(!failed&&g.analysis.kind==='tran'){failed=true;throw Error('intentional transient failure');}return solve(g,undefined,n);
 },provenance);
 let target=new WorkbenchBatches(path.join(dir,'target.sqlite'),new SimulationQueue(1),(g,n)=>{targetCalls++;return solve(g,undefined,n);},provenance);
 try{
  const id=crypto.randomUUID();source.start({id,kind:'monte',graph,setup,parallelism:1});const original=await settled(source,id);
  if(original.kind!=='monte')throw Error('Monte Carlo expected');
  const file=path.join(dir,'snapshot.sqlite');await source.snapshotDatabase(file);target.importDatabaseArchive(file);
  const restored=target.get(id)!;assert.deepEqual(restored,original);assert.equal(targetCalls,0);
  target.retry(id,'failed',1);const done=await settled(target,id);if(done.kind!=='monte')throw Error('Monte Carlo expected');
  assert.equal(targetCalls,1);assert.deepEqual(done.report.samples.map(s=>s.values),original.report.samples.map(s=>s.values));
  assert.deepEqual(done.report.samples[0].jobs[0],original.report.samples[0].jobs[0]);
  assert.equal(done.report.engineVersion,'47');assert.equal(done.report.provenance!.solver.version,'47');target.close();
  target=new WorkbenchBatches(path.join(dir,'target.sqlite'),new SimulationQueue(1),(g,n)=>solve(g,undefined,n),{...provenance,solver:{name:'ngspice',version:'48'}});
  assert.throws(()=>target.retry(id,'failed',1),/版本已变化/);
 }finally{source.close();target.close();await rm(dir,{recursive:true,force:true});}
});

test('a later colliding batch rolls back earlier imported batches and leaves the target unchanged',async()=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),'sl-archive-atomic-'));
 const source=new WorkbenchBatches(path.join(dir,'source.sqlite'),new SimulationQueue(1),(g,n)=>solve(g,undefined,n),provenance);
 const target=new WorkbenchBatches(path.join(dir,'target.sqlite'),new SimulationQueue(1),(g,n)=>solve(g,undefined,n),provenance);
 try{
  const graph=schematicExample('rc'),setup=defaultExperiment(graph);setup.sweep={...setup.sweep,enabled:true,values:'27,85'};
  const first=crypto.randomUUID(),second=crypto.randomUUID();
  source.start({id:first,kind:'sweep',graph,setup,parallelism:1});await settled(source,first);
  source.start({id:second,kind:'sweep',graph,setup,parallelism:1});await settled(source,second);
  const archive=source.exportArchive(),onlySecond=structuredClone(archive);onlySecond.batches=onlySecond.batches.slice(1);onlySecond.batches[0].batch.revision++;
  target.importArchive(onlySecond);
  const snapshot=path.join(dir,'snapshot.sqlite');await source.snapshotDatabase(snapshot);
  assert.throws(()=>target.importDatabaseArchive(snapshot),/同编号批次已有不同内容/);
  assert.equal(target.get(first),null);assert.equal(target.list(null).length,1);
  assert.throws(()=>target.importArchive(archive),/同编号批次已有不同内容/);
  assert.equal(target.get(first),null);assert.equal(target.list(null).length,1);
 }finally{source.close();target.close();await rm(dir,{recursive:true,force:true});}
});
