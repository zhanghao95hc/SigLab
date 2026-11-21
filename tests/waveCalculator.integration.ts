import test from 'node:test';
import assert from 'node:assert/strict';
import { simulateSchematic } from '../server/schematicSpice.ts';
import { calculatorExample } from '../src/calculatorExamples.ts';
import { evaluateCalculation } from '../src/waveCalculator.ts';
import { computeOutput } from '../src/workbenchWaveforms.ts';
import { measureScIntegrator } from '../src/schematicExamples.ts';
import { runTestbench,validateWorkbenchHistory } from '../src/workbenchHistoryModel.ts';
import { mergeWorkbenchHistory } from '../src/workbenchHistoryStorage.ts';
import { validateTestbench } from '../src/workbenchExperiment.ts';
for(const id of ['rc','sram','sc'] as const)test('Calculator example '+id+' agrees with independent ngspice reference and round-trips',async()=>{
 const {graph,setup}=calculatorExample(id),r=await simulateSchematic(graph);
 const imported=validateTestbench(JSON.parse(JSON.stringify({format:'signal-lab-testbench',version:1,graph,setup})));
 assert.deepEqual(imported.setup.calculations,setup.calculations);
 const values=setup.calculations!.map(d=>evaluateCalculation(r,d)),v=values[0];
 assert.ok(v.value!==null&&v.window&&v.points.length===r.rows.length,v.message);
 if(id==='rc'){
  const exact=Math.sqrt(10**.3-1)/(2*Math.PI*1e4*1e-9);assert.ok(Math.abs(v.value/exact-1)<.0001);assert.equal(v.marker,v.value);
 }else if(id==='sram'){
  const check=computeOutput(r,setup.outputs.find(o=>o.id==='sram-bl-diff')!);
  assert.ok(Math.abs(v.value+check.value!)<1e-9&&v.value>.05);
  assert.ok(Math.abs(v.window.endEdge!-v.window.stop-50e-12)<1e-17);
 }else{
  const check=computeOutput(r,setup.outputs.find(o=>o.id==='sc-residual')!);
  assert.equal(v.value,check.value);
  assert.ok(Math.abs(values[1].value!-Math.abs(measureScIntegrator(r)[1].stepError!))<1e-14);
 }
 const notes={at:100,definitions:[{...setup.calculations![0],name:'另存测量'}]};
 const h=validateWorkbenchHistory({version:1,activeId:'r',referenceId:null,runs:[{id:'r',label:'example',point:id,state:'done',at:r.at,result:r,setup,calculatorNotes:notes}]});
 const older={...h,runs:h.runs.map(run=>({...run,calculatorNotes:undefined}))};
 assert.deepEqual(runTestbench(mergeWorkbenchHistory(h,older).runs[0]).setup.calculations,notes.definitions);
});

