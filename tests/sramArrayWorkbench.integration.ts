import assert from 'node:assert/strict';
import test from 'node:test';
import { simulateSchematic } from '../server/schematicSpice.ts';
import { compileSchematic } from '../src/schematic.ts';
import { advancedSchematicExample } from '../src/schematicExamples.ts';
import { measureSramArray, sramArrayWorkbenchSetup, weakWriteCell, weakWriteWidth } from '../src/sramArrayWorkbench.ts';
import { computeOutput, sampleAt } from '../src/workbenchWaveforms.ts';
import { defaultOutput } from '../src/workbenchWaveforms.ts';

test('SRAM workbench array writes and reads every address with all assist settings', async () => {
 const results: ReturnType<typeof measureSramArray>[] = [];
 for (const [readAssist, writeAssist] of [[true,true],[false,true],[true,false],[false,false]]) {
  const graph = advancedSchematicExample('sram-array');
  graph.devices.find(device=>device.id==='VRAEN')!.values.dc = readAssist ? '1.8' : '0';
  graph.devices.find(device=>device.id==='VWAEN')!.values.dc = writeAssist ? '1.8' : '0';
  const compiled = compileSchematic(graph);
  assert.deepEqual(compiled.errors,[]);
  for (const cell of ['00','01','10','11']) {
   assert.equal(compiled.mosDevices.filter(device=>device.path.startsWith(`XCELL${cell}/`)).length,6);
  }

  const result = await simulateSchematic(graph);
  const samples = measureSramArray(result), [writes,reads] = [samples.slice(0,4),samples.slice(4)];
  assert.equal(result.engine,'ngspice');
  assert.ok(result.log.includes('stdout'));
  assert.deepEqual(writes.map(sample=>sample.address),['00','01','10','11']);
  assert.deepEqual(reads.map(sample=>sample.address),['00','01','10','11']);
  assert.deepEqual(reads.map(sample=>sample.output),[0,1,1,0]);
  assert.deepEqual(samples.map(sample=>sample.checkedCells),[0,1,2,3,3,3,3,3]);
  assert.ok(samples.every(sample=>sample.passed),JSON.stringify(samples));
  assert.ok(writes.every(sample=>Math.abs(sample.cvdd-(writeAssist?1.15:1.8))<.02));
  assert.ok(reads.every(sample=>Math.abs(sample.wl-(readAssist?1.35:1.8))<.02));
  const spec=sramArrayWorkbenchSetup(graph).outputs.find(o=>o.id==='sram-bl-diff')!;
  const sense=computeOutput(result,defaultOutput('SAE'));
  for(let i=0;i<reads.length;i++){
   assert.equal(spec.window?.mode,'cycle');
   const differential=computeOutput(result,{...spec,window:{...spec.window,occurrence:i+1}});
   const window=differential.window!;
   assert.ok(Math.abs(window.start-(42.22+i*10)*1e-9)<1e-12);
   assert.ok(Math.abs(window.endEdge!-window.stop-50e-12)<1e-16);
   assert.ok(Math.abs(sampleAt(sense.points,window.endEdge!)!-.9)<1e-8);
   assert.ok(sampleAt(sense.points,window.stop)!<.9);
   assert.equal(Math.sign(differential.value!),reads[i].output===1?1:-1);
   assert.equal(differential.value,sampleAt(differential.points,window.stop));
  }

  for (const sample of writes) {
   const at = result.rows.find(row=>row[0]>=((sample.cycle-1)*10+4.95)*1e-9)!;
   const otherColumn = sample.address.endsWith('0') ? 'CVDD1' : 'CVDD0';
   assert.ok(at[result.nodes.indexOf(otherColumn)+1]>1.78);
  }
  assert.equal(measureSramArray({...result,snapshot:{...graph,devices:graph.devices.map(device=>
   device.id==='VSP' ? {...device,values:{...device.values,delay:'5n'}} : device)}}).length,0);
  results.push(reads);
 }
 for (let index=0; index<4; index++) {
  const driven = results[0][index], fullSwing = results[1][index];
  assert.ok(driven.disturbance! < fullSwing.disturbance! * .6);
  assert.ok(Math.abs(driven.delta!) < Math.abs(fullSwing.delta!));
  assert.equal(Math.sign(driven.delta!),driven.output===1?1:-1);
 }
});

test('column supply assist restores writeability at the preset weak-access cell', async () => {
 const graph = advancedSchematicExample('sram-array');
 graph.devices.find(device=>device.id===weakWriteCell)!.instanceValues = {'MAL.w':weakWriteWidth,'MAR.w':weakWriteWidth};
 const source = graph.devices.find(device=>device.id==='VWAEN')!;

 source.values.dc = '0';
 const without = measureSramArray(await simulateSchematic(graph));
 assert.equal(without[1].address,'01');
 assert.equal(without[1].target,1);
 assert.equal(without[1].stored,0);
 assert.equal(without[1].passed,false);
 assert.ok(without.filter(sample=>sample.address!=='01').every(sample=>sample.passed));

 source.values.dc = '1.8';
 const withAssist = measureSramArray(await simulateSchematic(graph));
 assert.equal(withAssist[1].stored,1);
 assert.equal(withAssist[5].output,1);
 assert.ok(withAssist.every(sample=>sample.passed));
});
