import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp,rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { setTimeout as delay } from 'node:timers/promises';
import { WorkbenchBatches } from '../server/workbenchBatches.ts';
import { SimulationQueue } from '../server/simulationQueue.ts';
import { simulateSchematic } from '../server/schematicSpice.ts';
import { mismatchPvtExample } from '../src/calculatorBatchExamples.ts';
import { conditionStatistics,lowestYieldCondition,type PvtArtifact } from '../src/pvtMismatch.ts';
import { DatabaseSync } from 'node:sqlite';
import { monteUnit } from '../src/monteCarlo.ts';
import { resolveTimingWindow } from '../src/workbenchTiming.ts';
import { measureCalculations } from '../src/batchCalculations.ts';

async function settled(api:WorkbenchBatches,id:string){
 for(let i=0;i<3000;i++){
  const b=api.get(id)!;if(b.kind!=='pvt')throw Error('expected PVT');
  if(!['running','stopping'].includes(b.state))return b;
  await delay(30);
 }throw Error('timed out');
}
test('real PVT mismatch grid preserves 3D conditions, seeded model parameters, waveforms and dynamic windows across restart',async()=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),'sl-paired-')),file=path.join(dir,'batch.sqlite');
 const make=()=>new WorkbenchBatches(file,new SimulationQueue(4),(g,n)=>simulateSchematic(g,undefined,n));
 let api=make();
 try{
  const p=mismatchPvtExample(),id=crypto.randomUUID();p.sampling!.count=2;
  api.start({id,kind:'pvt',plan:p,parallelism:4});
  const done=await settled(api,id);assert.equal(done.total,32);assert.equal(done.failed,0);
  api.close();api=make();const {report,runIds}=await settled(api,id);
  assert.equal(new Set(runIds).size,32);
  for(const [bi,b] of p.benches.entries()){
   const d=b.calculations!.at(-1)!;
   const groups=conditionStatistics(report,bi,d.id);assert.equal(groups.length,8);
   for(const group of groups){
    assert.equal(group.stats?.n,2);assert.equal(group.attempted,2);assert.deepEqual(group.rows.map(r=>r.sample),[1,2]);
    assert.equal(group.pass,group.rows.filter(r=>r.calculations!.find(m=>m.id===d.id)!.status==='pass').length);
   }
   const worst=lowestYieldCondition(groups)!;assert.ok(worst);
   for(const row of groups.flatMap(g=>g.rows)){
    const archived=api.runs(id,row.runId!)![0] as PvtArtifact,r=archived.result!,draw=archived.draw!,c=report.conditions[row.condition];
    assert.equal(r.engine,'ngspice');assert.equal(draw.seed,7);assert.equal(draw.sample,row.sample);
    assert.equal(r.snapshot.temperatureC,c.temperature);assert.equal(Number(r.snapshot.devices.find(d=>d.id==='VDD')?.values.dc),c.voltage);
    for(const [j,v] of draw.parameters.entries()){
     const target=b.mismatchRules![j].target;
     assert.equal(v.value,r.snapshot.mosOverrides![target].vto);
     assert.ok(Math.abs(v.nominal-(c.corner==='TT'?.45:.475))<1e-14);
     const offset=monteUnit(7,row.sample!,b.mismatchRules![j].id,'mos:'+target+':vto','normal')*(bi===0?.012:.002);
     assert.ok(Math.abs(v.value-(v.nominal+offset))<1e-14);
    }
    const m=row.calculations!.find(m=>m.id===d.id)!;
    const w=resolveTimingWindow(r,d.window!);assert.equal(w.start,m.window!.start);assert.equal(w.stop,m.window!.stop);
    assert.equal(measureCalculations(r,[d])[0].value,m.value);
   }
  }
 }finally{api.close();await rm(dir,{recursive:true,force:true});}
});
test('stopped and failed draws resume with their original indices and preserve already successful samples',async()=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),'sl-draw-retry-')),file=path.join(dir,'batch.sqlite');
 let release!:()=>void,entered!:()=>void;
 const gate=new Promise<void>(r=>release=r),first=new Promise<void>(r=>entered=r);
 let calls=0;
 const api=new WorkbenchBatches(file,new SimulationQueue(1),async(g,n)=>{
  calls++;if(calls===1){entered();await gate;}if(calls===2)throw Error('test failure');return simulateSchematic(g,undefined,n);
 });
 try{
  const p=mismatchPvtExample(),id=crypto.randomUUID();p.benches=p.benches.slice(1);p.corners=['TT'];p.voltages=[1.8];p.temperatures=[27];p.sampling!.count=3;
  api.start({id,kind:'pvt',plan:p,parallelism:1});await first;api.stop(id);release();
  const paused=await settled(api,id);assert.deepEqual(paused.report.rows.map(r=>r.sample),[1,2,3]);
  api.retry(id,'unfinished',1);const partial=await settled(api,id);assert.equal(partial.failed,1);
  const failed=partial.report.rows[1],prev=api.runs(id,failed.runId!)![0] as PvtArtifact;
  api.retry(id,'failed',1);const done=await settled(api,id);assert.equal(done.failed,0);assert.equal(calls,4);
  assert.equal(done.report.rows[0].runId,paused.report.rows[0].runId);assert.equal(done.report.rows[2].runId,partial.report.rows[2].runId);
  assert.deepEqual((api.runs(id,done.report.rows[1].runId!)![0] as PvtArtifact).draw,prev.draw);
 }finally{release();api.close();await rm(dir,{recursive:true,force:true});}
});

test('selected conditions extend atomically across reopen, retry and legacy archives without replaying old samples',async()=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),'sl-extension-')),file=path.join(dir,'runs.sqlite');
 let calls=0,hold=false,release!:()=>void,entered!:()=>void;
 const gate=new Promise<void>(resolve=>release=resolve),started=new Promise<void>(resolve=>entered=resolve);
 const make=()=>new WorkbenchBatches(file,new SimulationQueue(2),async (g,n)=>{
  calls++;
  if(hold){hold=false;entered();await gate;}
  return simulateSchematic(g,undefined,n);
 });
 let api=make();
 try{
  const p=mismatchPvtExample(2),id=crypto.randomUUID();
  p.corners=['TT'];p.voltages=[1.8];p.temperatures=[27,85];
  api.start({id,kind:'pvt',plan:p,parallelism:2});const initial=await settled(api,id);
  assert.equal(initial.total,8);const original=initial.report.rows;
  const firstRun=api.runs(id,original[0].runId!)![0];
  api.close();
  const db=new DatabaseSync(file);
  const raw=JSON.parse(String(db.prepare('SELECT data FROM batches WHERE id=?').get(id)!.data));
  raw.header.buildId='5871ef7b64da9eeaebd76c57';delete raw.header.samplingProtocol;
  db.prepare('UPDATE batches SET data=? WHERE id=?').run(JSON.stringify(raw),id);db.close();api=make();
  const selected=[{condition:1,through:5}];hold=true;
  assert.equal(api.appendPvt(id,selected,1)!.total,14);await started;
  assert.equal(api.appendPvt(id,selected,2)!.attempt,2);
  assert.throws(()=>api.appendPvt(id,[{condition:0,through:3}],1),/当前批次/);
  api.stop(id);release();const stopped=await settled(api,id);assert.equal(stopped.unfinished,5);
  api.close();api=make();assert.equal(api.appendPvt(id,selected,1)!.total,14);
  assert.throws(()=>api.appendPvt(id,[{condition:0,through:3}],1),/未完成/);
  api.retry(id,'unfinished',2);const completed=await settled(api,id);assert.equal(completed.failed,0);
  assert.equal(calls,14);assert.deepEqual(completed.report.rows.slice(0,8),original);
  const next=[{condition:0,through:3},{condition:1,through:6}];
  api.appendPvt(id,next,2);const done=await settled(api,id);
  assert.equal(calls,18);assert.equal(done.done,18);assert.equal(done.report.rounds?.length,2);
  assert.deepEqual(done.report.rows.slice(0,14),completed.report.rows);
  assert.deepEqual(api.runs(id,original[0].runId!)![0],firstRun);
  for(const row of done.report.rows){
   const run=api.runs(id,row.runId!)![0] as PvtArtifact;
   assert.equal(run.draw!.seed,7);assert.equal(run.draw!.sample,row.sample);
   for(const [j,v] of run.draw!.parameters.entries()){
    const rule=p.benches[row.bench].mismatchRules![j];
    const z=monteUnit(7,row.sample!,rule.id,'mos:'+rule.target+':vto','normal');
    assert.ok(Math.abs(v.value-v.nominal-z*(row.bench===0?.012:.002))<1e-14);
   }
  }
  assert.equal(new Set(done.report.rows.map(r=>[r.condition,r.bench,r.sample].join('/'))).size,18);
  api.appendPvt(id,selected,1);assert.equal(calls,18);
  for(const bad of [[{condition:7,through:6}],[{condition:0,through:1001}],[...next,...next]]){
   assert.throws(()=>api.appendPvt(id,bad,2));assert.equal(api.get(id)!.total,18);
  }
 }finally{release();api.close();await rm(dir,{recursive:true,force:true});}
});
