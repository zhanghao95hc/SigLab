import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { WorkbenchBatches } from '../server/workbenchBatches.ts';
import { SimulationQueue } from '../server/simulationQueue.ts';
import { simulateSchematic } from '../server/schematicSpice.ts';
import { schematicExample,compileSchematic } from '../src/schematic.ts';
import { defaultOutput } from '../src/workbenchWaveforms.ts';
import { foldedPvtPlan,pvtMeasure,pvtModelVersion,worstPvtRow } from '../src/workbenchPvt.ts';

async function settled(api:WorkbenchBatches,id:string){
 for(let i=0;i<1200;i++){const b=api.get(id)!;if(b.kind!=='pvt')throw Error('wrong kind');if(!['running','stopping'].includes(b.state))return b;await delay(25);}
 throw Error('PVT batch timed out');
}
test('real folded gain, noise and signed offset archives survive reopen, including the earliest point beyond eight runs',async()=>{
 const dir=await mkdtemp(path.join(tmpdir(),'pvt-folded-')),file=path.join(dir,'matrix.sqlite');
 const make=()=>new WorkbenchBatches(file,new SimulationQueue(4),(g,n)=>simulateSchematic(g,undefined,n));
 let api=make();
 try{
  const plan={...foldedPvtPlan(),voltages:[3,3.3],temperatures:[27,85]},id=crypto.randomUUID();
  const start=api.start({id,kind:'pvt',plan,parallelism:4});
  assert.equal(start.total,36);
  await settled(api,id);api.close();api=make();
  const b=await settled(api,id);
  assert.equal(b.report.modelVersion,pvtModelVersion);assert.equal(b.runIds.length,36);
  assert.equal(b.failed,0);
  for(let i=0;i<3;i++){
   const row=worstPvtRow(b.report,i)!;assert.ok(row);
   const r=api.runs(id,row.runId)![0].result!,cond=b.report.conditions[row.condition];
   assert.equal(r.engine,'ngspice');assert.equal(r.snapshot.temperatureC,cond.temperature);
   assert.equal(Number(r.snapshot.devices.find(d=>d.id==='VDD')!.values.dc),cond.voltage);
   assert.match(r.log,/stdout/);assert.match(r.netlist,new RegExp('\\.temp '+cond.temperature));
   assert.equal(pvtMeasure(r,b.report.tests[i]),row.value);
   if(i===1)assert.ok(r.noise?.rows.length);
  }
  const nominal=b.report.conditions.findIndex(c=>c.corner==='TT'&&c.voltage===3.3&&c.temperature===27);
  for(const [index,target] of [54.174,13.489,-.95785].entries()){
   const row=b.report.rows.find(r=>r.condition===nominal&&r.bench===index)!;
   assert.ok(Math.abs(row.value!-target)<.015);
  }
  assert.ok(api.runs(id,b.report.rows[0].runId)?.[0].result?.rows.length);
 }finally{api.close();await rm(dir,{recursive:true,force:true});}
});
test('matrix retries preserve completed artifacts and invalid measurements have replayable waveforms',async()=>{
 const dir=await mkdtemp(path.join(tmpdir(),'pvt-retry-'));
 let calls=0;
 const api=new WorkbenchBatches(path.join(dir,'matrix.sqlite'),new SimulationQueue(1),async(g,n)=>{
  if(++calls===1)throw Object.assign(Error('injected test failure'),{log:'test solver log'});return simulateSchematic(g,undefined,n);
 });
 try{
  const plan=foldedPvtPlan();plan.corners=['TT'];plan.voltages=[3.3];plan.temperatures=[27];plan.benches[2].start='5m';plan.benches[2].stop='10m';
  const id=crypto.randomUUID();api.start({id,kind:'pvt',parallelism:1,plan});
  const before=await settled(api,id);assert.equal(before.failed,1);assert.equal(before.report.rows[2].state,'invalid');
  assert.equal(api.runs(id,before.report.rows[0].runId)![0].log,'test solver log');
  assert.ok(api.runs(id,before.report.rows[2].runId)![0].result?.rows.length);
  api.retry(id,'failed',1);const after=await settled(api,id);
  assert.equal(calls,4);assert.equal(after.report.rows[0].state,'done');
  assert.deepEqual(after.report.rows.slice(1),before.report.rows.slice(1));
 }finally{api.close();await rm(dir,{recursive:true,force:true});}
});

test('a configured one-source RC testbench uses its own transient analysis, metric and PVT supply',async()=>{
 const dir=await mkdtemp(path.join(tmpdir(),'pvt-custom-')),api=new WorkbenchBatches(path.join(dir,'custom.sqlite'),new SimulationQueue(2),(g,n)=>simulateSchematic(g,undefined,n));
 try{
  const plan=foldedPvtPlan(),graph=schematicExample('rc');
  const out=defaultOutput(compileSchematic(graph).pinNodes['C1:p']);out.measure='last';out.display='real';
  const bench={...plan.benches[0],graph,name:'RC 末值',kind:'configured' as const,supply:'V1',
   configured:{analysis:graph.analysis,output:out,order:'max' as const}};
  const id=crypto.randomUUID();api.start({id,kind:'pvt',parallelism:2,plan:{...plan,benches:[bench],corners:['TT'],voltages:[1,2],temperatures:[27]}});
  const {report}=await settled(api,id);
  assert.deepEqual(report.rows.map(r=>r.unit),['V','V']);
  assert.ok(Math.abs(report.rows[0].value!-1)<1e-5);assert.equal(worstPvtRow(report,0)?.condition,1);
  assert.equal(api.runs(id,report.rows[1].runId)![0].result?.analysis.kind,'tran');
 }finally{api.close();await rm(dir,{recursive:true,force:true});}
});

test('matrix restart recovers only outstanding points using the same condition and bench indices',async()=>{
 const dir=await mkdtemp(path.join(tmpdir(),'pvt-restart-')),file=path.join(dir,'db.sqlite');
 let release!:()=>void,arrived!:()=>void;
 const gate=new Promise<void>(r=>release=r),started=new Promise<void>(r=>arrived=r);
 let api=new WorkbenchBatches(file,new SimulationQueue(1),async(g,n)=>{arrived();await gate;return simulateSchematic(g,undefined,n);});
 try{
  const plan=foldedPvtPlan();plan.corners=['TT'];plan.voltages=[3.3];plan.temperatures=[27];
  const id=crypto.randomUUID();
  api.start({kind:'pvt',id,plan,parallelism:2});
  await started;api.stop(id);release();const first=await settled(api,id);
  assert.equal(first.unfinished,2);assert.equal(first.report.rows[1].state,'stopped');
  assert.equal(first.failed,0);assert.equal(first.runIds.length,1);
  api.close();
  const db=new DatabaseSync(file);db.prepare("UPDATE batches SET state='running' WHERE id=?").run(id);db.close();
  api=new WorkbenchBatches(file,new SimulationQueue(1),(g,n)=>simulateSchematic(g,undefined,n));
  const restored=api.get(id)!;assert.equal(restored.state,'interrupted');
  api.retry(id,'unfinished',2);const complete=await settled(api,id);
  assert.equal(complete.unfinished,0);assert.equal(complete.runIds.length,3);
  assert.deepEqual(complete.report.rows[0],first.report.rows[0]);
  assert.deepEqual(complete.report.conditions,first.report.conditions);
 }finally{release();api.close();await rm(dir,{recursive:true,force:true});}
});
