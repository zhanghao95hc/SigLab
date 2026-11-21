import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp,rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { setTimeout as delay } from 'node:timers/promises';
import { WorkbenchBatches } from '../server/workbenchBatches.ts';
import { SimulationQueue } from '../server/simulationQueue.ts';
import { simulateSchematic } from '../server/schematicSpice.ts';
import { calculatorBatchExample,calculatorPvtExample } from '../src/calculatorBatchExamples.ts';
import { validateSweepReports } from '../src/workbenchSweep.ts';
import { validateMonteReport,monteYield } from '../src/monteCarlo.ts';
import { resolveTimingWindow } from '../src/workbenchTiming.ts';
import { sampleAt } from '../src/workbenchWaveforms.ts';
import { measureScIntegrator } from '../src/schematicExamples.ts';
import { parseEngineering,type CircuitResult } from '../src/schematic.ts';
import type { CalcDefinition } from '../src/waveCalculationSpec.ts';
import type { BatchMeasurement } from '../src/batchCalculations.ts';

function check(r:CircuitResult,d:CalcDefinition,m:BatchMeasurement){
 assert.equal(r.engine,'ngspice');assert.equal(r.analysis.kind,d.analysis);
 const w=resolveTimingWindow(r,d.window!);
 assert.deepEqual(JSON.parse(JSON.stringify(m.window)),JSON.parse(JSON.stringify(w)));
 const at=(net:string)=>sampleAt(r.rows.map(row=>({x:row[0],y:row[1+r.nodes.indexOf(net)]})),w.stop)!;
 const expected=d.id==='calc-sram'?at('SBLB')-at('SBL'):d.reference?Math.abs(measureScIntegrator(r)[1].stepError!):Math.abs(at('SUM')-at('VCM'));
 assert.ok(Math.abs(m.value!-expected)<1e-10);
 const margin=d.lower?expected-parseEngineering(d.lower):parseEngineering(d.upper!)-expected;
 assert.equal(m.status,margin>=0?'pass':'fail');assert.ok(Math.abs(m.margin!-margin)<1e-10);
}
async function finish(api:WorkbenchBatches,id:string){
 for(let i=0;i<1600;i++){const b=api.get(id)!;if(b.state==='complete')return b;if(b.state!=='running')throw Error(JSON.stringify({state:b.state,error:b.error}));await delay(35);}
 throw Error('Timed out waiting for batch');
}
for(const kind of ['sweep','monte','pvt'] as const)test('archived calculator expressions, exact windows, targets and point identity in '+kind,async()=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),'wave-batch-'));
 const open=()=>new WorkbenchBatches(path.join(dir,'store.sqlite'),new SimulationQueue(3),(g,n)=>simulateSchematic(g,undefined,n));
 let api=open();
 try{
  for(const example of (kind==='pvt'?['sram']:['sram','sc']) as ('sram'|'sc')[]){
   const id=crypto.randomUUID(),{graph,setup}=calculatorBatchExample(example,kind==='monte'?'monte':'sweep');
   if(kind==='sweep'&&example==='sc'){
    const invalid=structuredClone(setup.calculations![0]);invalid.id='missing';if(invalid.window?.mode==='cycle')invalid.window.occurrence=900;
    setup.calculations!.push(invalid);
   }
   api.start({id,kind,graph,setup,plan:{...calculatorPvtExample(),corners:['TT','SS'],temperatures:[27]},parallelism:3});
   await finish(api,id);api.close();api=open();
   const b=api.get(id)!;
   if(b.kind==='pvt'){
    for(const row of b.report.rows){
     assert.equal(row.state,'done');const r=api.runs(id,row.runId!)![0].result!;
     assert.equal(r.snapshot.temperatureC,b.report.conditions[row.condition].temperature);
     for(const m of row.calculations!)check(r,b.report.tests[row.bench].calculations!.find(d=>d.id===m.id)!,m);
    }
   }else if(b.kind==='sweep'){
    const [report]=validateSweepReports([b.report]);
    const times=report.rows.map(r=>r.calculations![0].window!);
    assert.ok(new Set(times.map(w=>example==='sram'?w.start:w.stop)).size>1);
    for(const row of report.rows){
     const r=api.runs(id,row.runId!)![0].result!;
     for(const m of row.calculations!){
      if(m.id==='missing'){assert.equal(m.status,'unavailable');assert.equal(m.margin,null);continue;}
      check(r,setup.calculations!.find(d=>d.id===m.id)!,m);
     }
    }
   }else{
    const report=validateMonteReport(b.report),yieldInfo=monteYield(report);
    assert.equal(report.samples.length,12);assert.equal(yieldInfo.unknown,0);
    assert.equal(yieldInfo.pass,report.samples.filter(s=>s.calculations!.every(m=>m.status==='pass')).length);
    assert.equal(b.runIds.length,12);assert.ok(api.runs(id)!.length<=8);
    const different=new Set<number>();
    for(const s of report.samples){
     const run=api.runs(id,s.jobs[0].runId!)![0];assert.match(run.point,new RegExp('#'+s.index+' · seed 7'));
     for(const m of s.calculations!)check(run.result!,setup.calculations!.find(d=>d.id===m.id)!,m);
     different.add(s.calculations![0].value!);
    }
    assert.equal(different.size,12);
   }
  }
 }finally{api.close();await rm(dir,{recursive:true,force:true});}
});

