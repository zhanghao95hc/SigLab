import assert from 'node:assert/strict';
import test from 'node:test';
import {defaultExperiment} from '../src/workbenchExperiment.ts';
import {compileSchematic,schematicExample,type CircuitResult} from '../src/schematic.ts';
import {defaultOutput} from '../src/workbenchWaveforms.ts';
import {sramArrayWorkbenchExample,sramArrayWorkbenchSetup} from '../src/sramArrayWorkbench.ts';
import {nominalTests,planTests,testKinds} from '../src/testManager.ts';
import {formulaStyle,outputStyle,signalStyle} from '../src/signalStyle.ts';
import {freshTracks,trackGroup,readTemplates,zoomAxis,sramDisplaySpecs,traceKey,traceKeys} from '../src/waveTracks.ts';
import {defaultNoiseConfig} from '../src/noise.ts';

test('test manager plans compatible nominal tests once and isolates their frozen conditions',()=>{
 const graph=schematicExample('rc'),current=defaultExperiment(graph);
 const saved={...current,name:'Cold',temperature:'-40'};
 const all=nominalTests(current,[{...current,temperature:'42'},saved,{...saved,name:'Batch',sweep:{...saved.sweep,enabled:true}},{...saved,designKey:'other'}],current.designKey);
 assert.deepEqual(all,[current,saved]);
 const jobs=planTests(graph,all);
 assert.deepEqual(jobs.map(j=>j.graph.temperatureC),[27,-40]);
 assert.equal(new Set(jobs.map(j=>j.id)).size,2);
 saved.temperature='99';
 assert.equal(jobs[1].setup.temperature,'-40');
 assert.throws(()=>planTests(graph,[current,{...saved,designKey:'other'}]),/Cold/);
});
test('explicit noise can be scheduled independently or alongside other analyses',()=>{
 const graph=schematicExample('rc'),s=defaultExperiment(graph);
 s.noise=defaultNoiseConfig('V1','n2','0');s.version=3;
 assert.deepEqual(testKinds(s),['TRAN','NOISE']);
 assert.deepEqual(planTests(graph,[s]).map(j=>j.noise?.source),[undefined,'V1']);
 s.analyses.forEach(a=>a.enabled=false);
 assert.equal(planTests(graph,[s])[0].noise?.positive,'n2');
});
test('stable signal colors across expressions, labels, input reference and paired electrodes',()=>{
 assert.equal(signalStyle('BLB0').role,'negative');assert.equal(signalStyle('SBL').role,'positive');
 assert.equal(signalStyle('VDD').role,'supply');assert.equal(signalStyle('WLP').role,'clock');
 const o={...defaultOutput('SBL'),negative:'SBLB'};
 assert.equal(outputStyle(o).color,formulaStyle('V(SBL)-V(SBLB)').color);
 assert.equal(formulaStyle('V(OUT)').color,signalStyle('out').color);
 assert.equal(signalStyle('VREF').dash,'8 5');
 assert.equal(traceKey(o,'V'),traceKey({...o,label:'Other',id:'Other'},'V'));
 const keys=traceKeys([{spec:o,unit:'V'},{spec:{...o,id:'rms',measure:'rms'},unit:'V'}]);
 assert.notEqual(keys[0],keys[1]);
 assert.equal(trackGroup(o,'V',{...freshTracks(),moves:{[keys[1]]:'second'}},false,keys[0]),'V|V');
});
test('SRAM display tracks use solved nodes and leave measurement definitions untouched',()=>{
 const snapshot=sramArrayWorkbenchExample(),setup=sramArrayWorkbenchSetup(snapshot),nodes=compileSchematic(snapshot).nodes;
 const before=JSON.stringify(setup);
 const r={snapshot,nodes,analysis:snapshot.analysis,branchCurrents:{sources:['VDD']}} as CircuitResult;
 const extra=sramDisplaySpecs(r,setup.outputs);
 const tracks=new Set([...extra,...setup.outputs].map(o=>trackGroup(o,o.kind==='current'?'A':'V',freshTracks(),true)));
 assert.equal(tracks.size,9);assert.ok(extra.some(o=>o.kind==='current'));
 assert.equal(JSON.stringify(setup),before);
 assert.equal(sramDisplaySpecs({...r,branchCurrents:undefined},setup.outputs).some(o=>o.kind==='current'),false);
});
test('independent axis zoom anchors the pointer and persisted layout rejects invalid bounds',()=>{
 assert.deepEqual(zoomAxis([-1,3],.25,.5),[-.5,1.5]);
 const layout=freshTracks(),saved={name:'OTA',analysis:'ac',range:[1,1000],layout};
 layout.axes['V|V']=[-1,3];
 assert.deepEqual(readTemplates(JSON.parse(JSON.stringify([saved]))),[saved]);
 layout.axes['V|V']=[1,1];
 assert.throws(()=>readTemplates([saved]));
});
