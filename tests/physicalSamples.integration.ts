import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp,rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { setTimeout as delay } from 'node:timers/promises';
import { WorkbenchBatches } from '../server/workbenchBatches.ts';
import { SimulationQueue } from '../server/simulationQueue.ts';
import { simulateSchematic } from '../server/schematicSpice.ts';
import { foldedPvtPlan } from '../src/workbenchPvt.ts';
import { newPhysicalSampleSet,suggestedPhysicalMapping,physicalSampleProtocol } from '../src/physicalSamples.ts';
import { createSimulationProvenance } from '../src/simulationProvenance.ts';
import type { PvtArtifact } from '../src/pvtMismatch.ts';
import { physicalJointConditions } from '../src/pvtMismatch.ts';

async function settled(api:WorkbenchBatches,id:string){for(let i=0;i<2500;i++){const b=api.get(id)!;if(!['running','stopping'].includes(b.state)){if(b.kind!=='pvt')throw Error('Expected PVT');return b;}await delay(20);}throw Error('Timeout');}
test('real gain, noise and offset fixtures share physical VTO/KP and retain samples through archive, restart and append',async()=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),'sl-physical-'));
 const provenance=createSimulationProvenance({name:'ngspice',version:'47'});
 const make=(file:string,onCall=()=>{})=>new WorkbenchBatches(file,new SimulationQueue(3),(g,n)=>{onCall();return simulateSchematic(g,undefined,n);},provenance);
 let source=make(path.join(dir,'source.sqlite')),newCalls=0,target=make(path.join(dir,'target.sqlite'),()=>newCalls++);
 try{
  const plan=foldedPvtPlan();plan.corners=['TT','SS'];plan.voltages=[3.3];plan.temperatures=[27];plan.sampling={count:2,seed:919};plan.physicalSamples=newPhysicalSampleSet(plan.benches[0].graph);
  plan.benches=plan.benches.map(b=>({...b,physicalMapping:suggestedPhysicalMapping(plan.physicalSamples!,b.graph),limits:b.kind==='gain'?{lower:'0',upper:''}:b.kind==='noise'?{lower:'',upper:'1000000'}:{lower:'-20',upper:'20'}}));
  const id=crypto.randomUUID();source.start({id,kind:'pvt',plan,parallelism:3});const initial=await settled(source,id);assert.equal(initial.failed,0);assert.equal(initial.done,12);
  assert.equal(initial.report.provenance!.samplingVersion,physicalSampleProtocol);
  for(let condition=0;condition<2;condition++)for(let sample=1;sample<=2;sample++){
   const rows=initial.report.rows.filter(r=>r.condition===condition&&r.sample===sample),runs=rows.map(r=>source.runs(id,r.runId!)![0] as PvtArtifact);
   assert.deepEqual(runs[0].draw,runs[1].draw);assert.deepEqual(runs[1].draw,runs[2].draw);
   assert.deepEqual(runs[0].result!.snapshot.mosOverrides,runs[1].result!.snapshot.mosOverrides);assert.deepEqual(runs[1].result!.snapshot.mosOverrides,runs[2].result!.snapshot.mosOverrides);
  }
  assert.ok(physicalJointConditions(initial.report).every(g=>g.attempted===2));
  const file=path.join(dir,'archive.sqlite');await source.snapshotDatabase(file);assert.deepEqual(source.validateDatabaseArchive(file),{batches:1,runs:12});
  target.importDatabaseArchive(file);assert.equal(newCalls,0);assert.deepEqual(target.get(id),initial);
  source.close();source=make(path.join(dir,'source.sqlite'));
  target.appendPvt(id,[{condition:0,through:3}],3);const appended=await settled(target,id);assert.equal(newCalls,3);assert.equal(appended.done,15);assert.deepEqual(appended.report.rows.slice(0,12),initial.report.rows);
  const added=appended.report.rows.slice(12).map(r=>target.runs(id,r.runId!)![0] as PvtArtifact);assert.deepEqual(added[0].draw,added[1].draw);assert.deepEqual(added[1].draw,added[2].draw);assert.equal(added[0].draw!.sample,3);
  source.appendPvt(id,[{condition:0,through:3}],1);const sequential=await settled(source,id);
  assert.deepEqual(source.runs(id,sequential.report.rows[12].runId!)![0].result!.snapshot.mosOverrides,added[0].result!.snapshot.mosOverrides);
  const json=target.exportArchive();assert.doesNotThrow(()=>target.validateArchive(json));
 }finally{source.close();target.close();await rm(dir,{recursive:true,force:true});}
});
