import test from 'node:test';
import assert from 'node:assert/strict';
import { compileSchematic, schematicExample } from '../src/schematic.ts';
import type { CircuitResult } from '../src/schematic.ts';
import { boundedRuns, defaultExperiment, experimentJobs, nominalGraph, resultMatchesCircuit, schematicDesignKey, sweepValues, validateExperiment, validateTestbench, withExperimentOutputs } from '../src/workbenchExperiment.ts';
import { computeOutput, defaultOutput, measureWave, outputCsv, sampleAt } from '../src/workbenchWaveforms.ts';
import { validateProjectBackup } from '../src/projectBackup.ts';
import { resolveTimingWindow, timingEdges } from '../src/workbenchTiming.ts';
import type { TimingWindow } from '../src/workbenchTiming.ts';
import { measureSweepPoint } from '../src/workbenchSweep.ts';

test('one named variable binds several parameters atomically without mutating the source',()=>{
 const graph=schematicExample('rc'),before=JSON.stringify(graph),setup=defaultExperiment(graph);setup.variables=[{name:'shared',value:'2k',targets:['R1.value','V1.frequency']}];const out=nominalGraph(graph,setup);
 assert.equal(out.devices.find(d=>d.id==='R1')!.values.value,'2000');assert.equal(out.devices.find(d=>d.id==='V1')!.values.frequency,'2000');assert.equal(JSON.stringify(graph),before);
 setup.variables[0].targets.push('missing.w');assert.throws(()=>nominalGraph(graph,setup),/不存在/);assert.equal(JSON.stringify(graph),before);
});

test('test configurations bind to physical networks while tolerating parameter and geometry edits',()=>{
 const g=schematicExample('rc'),s=defaultExperiment(g),key=schematicDesignKey(g),moved=structuredClone(g);moved.devices[0].x+=100;moved.wires[0].points=[{x:0,y:0},{x:10,y:0}];moved.title='renamed';moved.devices.find(d=>d.id==='R1')!.values.value='2k';assert.equal(schematicDesignKey(moved),key);assert.doesNotThrow(()=>nominalGraph(moved,s));
 const changed=schematicExample('mos');assert.throws(()=>nominalGraph(changed,s),/结构已变化/);assert.throws(()=>validateTestbench({format:'signal-lab-testbench',version:1,graph:changed,setup:s}),/结构已变化/);
 const legacy={...s,designKey:undefined};assert.equal(validateTestbench({format:'signal-lab-testbench',version:1,graph:g,setup:legacy}).setup.designKey,key);
});

test('default tests retain active DC source and AC ranges from the original testbench',()=>{
 const g=schematicExample('mos');g.analysis.start='123';g.analysis.stop='456k';g.analysis.points='17';const s=defaultExperiment(g),a=s.analyses.find(a=>a.enabled)!.analysis;assert.equal(a.source,g.analysis.source);assert.equal(a.start,'123');assert.equal(a.stop,'456k');assert.equal(a.points,'17');
});
test('a scan creates independent point-by-analysis snapshots, not cumulative mutations',()=>{
 const graph=schematicExample('rc'),setup=defaultExperiment(graph);setup.variables=[{name:'Rload',value:'10k',targets:['R1.value']}];setup.sweep={enabled:true,target:'Rload',spacing:'list',values:'1k, 10k, 100k',start:'1k',stop:'100k',count:3};setup.analyses.find(a=>a.analysis.kind==='ac')!.enabled=true;
 const plan=experimentJobs(graph,setup);assert.equal(plan.jobs.length,6);assert.equal(plan.nominal.devices.find(d=>d.id==='R1')!.values.value,'10000');assert.deepEqual(plan.jobs.map(j=>Number(j.graph.devices.find(d=>d.id==='R1')!.values.value)),[1000,1000,10000,10000,100000,100000]);plan.jobs[0].graph.devices[0].x+=100;assert.notEqual(plan.jobs[0].graph.devices[0].x,plan.jobs[1].graph.devices[0].x);
});
test('variable ambiguity, invalid model values and netlist injection never reach a job',()=>{
 const graph=schematicExample('mos'),s=defaultExperiment(graph);s.variables=[{name:'Wn',value:'2u',targets:['MN1.w']},{name:'wn',value:'4u',targets:['MN1.l']}];assert.throws(()=>validateExperiment(s),/重复/);s.variables=[{name:'fingers',value:'2.5',targets:['MN1.nf']}];assert.throws(()=>experimentJobs(graph,s),/整数/);s.variables=[{name:'evil',value:'1\n.control\nquit',targets:['MN1.w']}];assert.throws(()=>experimentJobs(graph,s));s.variables=[{name:'wave',value:'1',targets:['VIN.wave']}];assert.throws(()=>experimentJobs(graph,s),/不存在/);
});
test('scan limits, deduplication, logarithmic direction and temperature bounds are enforced',()=>{
 assert.deepEqual(sweepValues({enabled:true,target:'x',spacing:'list',values:'1k 1k 2k',start:'1',stop:'2',count:2}),[1000,2000]);assert.deepEqual(sweepValues({enabled:true,target:'x',spacing:'log',values:'',start:'100',stop:'1',count:3}),[100,10,1]);assert.throws(()=>sweepValues({enabled:true,target:'x',spacing:'log',values:'',start:'0',stop:'1',count:3}),/大于零/);
 const s=defaultExperiment(schematicExample('rc'));s.variables=[{name:'Temperature',value:'27',targets:[]}];assert.throws(()=>validateExperiment(s),/保留名称/);s.variables=[];s.sweep.enabled=true;s.sweep.values='27,151';assert.throws(()=>experimentJobs(schematicExample('rc'),s),/温度/);s.analyses.forEach(a=>a.enabled=false);assert.throws(()=>experimentJobs(schematicExample('rc'),s),/至少启用/);
});
function result(rows:number[][],kind:CircuitResult['analysis']['kind']='tran'):CircuitResult{const graph=schematicExample('rc');graph.analysis.kind=kind;if(kind==='ac'){graph.analysis.start='1';graph.analysis.stop='1meg';}return{at:'2026-11-05T00:00:00.000Z',engine:'ngspice',analysis:graph.analysis,netlist:compileSchematic(graph).netlist,log:'actual-format fixture',nodes:['OUT','IN'],columns:[],rows,originalPoints:rows.length,operatingPoint:{OUT:1,IN:1},mosOperatingPoints:[],snapshot:graph};}
test('AC gain divides complex voltages and phase unwrapping preserves direction',()=>{
 const r=result([[1,1,1,0,1],[10,1,1,0,1]],'ac'),o={...defaultOutput('OUT'),kind:'gain' as const,reference:'IN',display:'phase' as const};const phase=computeOutput(r,o);assert.equal(phase.points[0].y,-45);const gain=computeOutput(r,{...o,display:'db'});assert.ok(Math.abs(gain.value!-20*Math.log10(Math.SQRT2))<1e-12);
 const angle=(d:number)=>[Math.cos(d*Math.PI/180),Math.sin(d*Math.PI/180)];const q=result([[1,...angle(170),1,0],[10,...angle(-170),1,0]],'ac');assert.deepEqual(computeOutput(q,{...o,kind:'voltage'}).points.map(p=>p.y),[170,190]);
});
test('undefined gain and zero logarithmic amplitude are gaps, not fabricated zeroes',()=>{
 const r=result([[1,1,0,0,0],[10,0,0,0,0]],'ac');const o={...defaultOutput('OUT'),kind:'gain' as const,reference:'IN',display:'db' as const,lower:'0'};const missing=computeOutput(r,o);assert.equal(missing.status,'unavailable');assert.ok(missing.points.every(p=>p.y===null));const voltage=computeOutput(r,{...o,kind:'voltage'});assert.equal(voltage.points[1].y,null);assert.equal(voltage.value,null);
});
test('differential voltage, physical current sign and invalid goals stay explicit',()=>{
 const r=result([[0,2,1],[1,3,1]]);r.branchCurrents={sources:['VDD'],operatingPoint:{VDD:-.001},rows:[[0,-.001],[1,-.002]]};assert.equal(computeOutput(r,{...defaultOutput('OUT'),negative:'IN'}).value,2);assert.equal(computeOutput(r,{...defaultOutput('VDD'),kind:'current'}).value,-.002);assert.equal(computeOutput(r,{...defaultOutput('OUT'),lower:'4',upper:'3'}).status,'unavailable');assert.equal(computeOutput(r,{...defaultOutput('OUT'),lower:'4'}).status,'fail');delete r.branchCurrents;assert.match(computeOutput(r,{...defaultOutput('VDD'),kind:'current'}).message,/重新运行/);
});
test('measurements use nonuniform original intervals and cursor interpolation respects log frequency',()=>{
 const p=[{x:0,y:0},{x:1,y:1},{x:4,y:1}];assert.equal(measureWave(p,'mean','tran','V').value,.875);assert.ok(Math.abs(measureWave(p,'rms','tran','V').value!-Math.sqrt(5/6))<1e-12);assert.equal(sampleAt([{x:1,y:0},{x:10,y:20}],Math.sqrt(10),true),10);assert.equal(sampleAt(p,5),null);
});
test('cursor lookup preserves duplicate positions and interpolation in either sweep direction',()=>{
 const ascending=[{x:1,y:0},{x:10,y:10},{x:10,y:30},{x:100,y:40}];
 const descending=[...ascending].reverse();
 for(const points of [ascending,descending]){
  assert.deepEqual([0,1,5.5,10,55,100,101].map(x=>sampleAt(points,x)),[null,0,5,10,35,40,null]);
  assert.equal(sampleAt(points,Math.sqrt(10),true),5);
  assert.equal(sampleAt(points,Math.sqrt(1000),true),35);
 }
 assert.deepEqual(descending,[...ascending].reverse());
 assert.equal(sampleAt([{x:2,y:3}],2),3);
 assert.equal(sampleAt([{x:2,y:null},{x:1,y:3}],1.5),null);
});
test('descending cursor reads grow logarithmically without walking or copying the sweep',()=>{
 const size=10001;
 let reads=0;
 const points=new Proxy(Array.from({length:size},(_,i)=>({x:size-i,y:i})),{
  get(target,key,receiver){
   if(typeof key==='string'&&/^\d+$/.test(key))reads++;
   return Reflect.get(target,key,receiver);
  }
 });
 assert.equal(sampleAt(points,4000.5),6000.5);
 assert.ok(reads<=Math.ceil(Math.log2(size))+4,'sample reads: '+reads);
});
test('cursor and measurements do not bridge nonfinite samples',()=>{
 for(const invalid of [NaN,Infinity,-Infinity]){
  const points=[{x:0,y:0},{x:1,y:invalid},{x:2,y:1}];
  assert.equal(sampleAt(points,invalid),null);
  assert.equal(sampleAt(points,1),null);
  assert.equal(sampleAt(points,1.5),null);
  assert.equal(sampleAt([{x:0,y:0},{x:invalid,y:1},{x:2,y:2}],1.5),null);
  assert.equal(measureWave(points,'mean','tran','V').value,null);
  assert.equal(measureWave([{x:invalid,y:0},{x:2,y:1}],'rise','tran','V').value,null);
 }
});
test('rise, settling and bandwidth report valid crossings and unavailable boundaries',()=>{
 const wave=Array.from({length:10001},(_,i)=>({x:i/1000,y:1-Math.exp(-i/1000)}));assert.ok(Math.abs(measureWave(wave,'rise','tran','V').value!-Math.log(9))<.002);assert.ok(Math.abs(measureWave(wave,'settling','tran','V').value!-Math.log(50))<.01);assert.equal(measureWave(wave,'rise','ac','V').value,null);assert.equal(measureWave([{x:0,y:0},{x:1,y:1}],'settling','tran','V').value,null);
 const ac=[{x:1,y:20},{x:10,y:17},{x:100,y:0}];assert.equal(measureWave(ac,'bandwidth','ac','dB').value,10);assert.equal(measureWave(ac,'bandwidth','ac','dBV').value,null);
});
test('settling checks the 5% hold from the final interpolated entry, including sparse TRAN samples',()=>{
 const settling=(samples:number[][])=>measureWave(samples.map(([x,y])=>({x,y})),'settling','tran','V').value;
 assert.ok(Math.abs(settling([[0,0],[94,.97999],[100,1]])!-94.00299850074961)<1e-12);
 assert.equal(settling([[20,1],[110,.04],[120,0]]),95);
 assert.equal(settling([[0,0],[90,.9599],[100,1]]),null);
 assert.equal(settling([[0,0],[50,1],[90,1.04],[100,1]]),95);
 assert.equal(settling([[0,0],[50,1],[90,1.041],[100,1]]),null);
 assert.equal(settling([[0,0],[90,.98],[100,1]]),90);
 assert.equal(settling([[0,0],[0,1]]),null);
});
test('windowed RMS interpolates both bounds and preserves raw traces and sweep readouts',()=>{
 const r=result([[0,0,0],[1,1,0],[4,1,0]]);
 const spec={...defaultOutput('OUT'),measure:'rms' as const,window:{mode:'range' as const,start:'.5',stop:'2.5'}};
 const output=computeOutput(r,spec);
 assert.ok(Math.abs(output.value!-Math.sqrt(43/48))<1e-12);
 assert.deepEqual(output.points.map(p=>p.x),[0,1,4]);
 assert.deepEqual([output.window?.start,output.window?.stop],[.5,2.5]);
 const sweep=measureSweepPoint(r,[spec])[0];
 assert.equal(sweep.value,output.value);assert.match(sweep.message,/测量窗口/);
 assert.equal(computeOutput(r,{...spec,window:{...spec.window,stop:'5'}}).status,'unavailable');
 const setup=withExperimentOutputs(defaultExperiment(r.snapshot),[spec]);
 assert.equal(setup.version,4);
 assert.deepEqual(validateTestbench({format:'signal-lab-testbench',version:1,graph:r.snapshot,setup}).setup.outputs,[spec]);
 assert.throws(()=>validateExperiment({...setup,version:1}),/格式 4/);
});
test('edge and cycle windows count actual crossings and refuse events from the next cycle',()=>{
 const r=result([[0,0,0],[1,0,1],[2,0,0],[3,-2,0],[5,2,2],[6,0,2],[8,0,0],[10,0,2],[12,2,2],[14,0,0]]);
 const trigger={node:'IN',threshold:'1',direction:'rising' as const};
 assert.deepEqual(timingEdges(r,trigger),[4,9]);
 const edge:TimingWindow={mode:'edge',trigger,searchFrom:'5',occurrence:1,start:'-.5',stop:'1'};
 assert.deepEqual([resolveTimingWindow(r,edge).start,resolveTimingWindow(r,edge).stop],[8.5,10]);
 const cycle:TimingWindow={...edge,mode:'cycle',searchFrom:'0',start:'0',stop:'-.5',end:'opposite'};
 assert.equal(resolveTimingWindow(r,cycle).stop,6.5);
 assert.equal(resolveTimingWindow(r,{...cycle,end:'next'}).stop,8.5);
 const endTrigger={...trigger,node:'OUT'};
 assert.equal(resolveTimingWindow(r,{...cycle,stop:'-.25',end:'event',endTrigger}).stop,4.25);
 const missing={...r,rows:r.rows.map(([x,y,z])=>[x,x<9?0:y,z])};
 assert.throws(()=>resolveTimingWindow(missing,{...cycle,end:'event',endTrigger}),/未找到终止边沿/);
 assert.throws(()=>resolveTimingWindow(r,{...cycle,end:'next',occurrence:2}),/未找到终止边沿/);
});
test('fixed-target settling uses the last band entry and enforces the remaining hold time',()=>{
 const r=result([[0,0,0],[1,1,0],[2,1.25,0],[3,1,0],[4,1.04,0]]);
 const spec={...defaultOutput('OUT'),measure:'settlingTarget' as const,target:{value:'1',band:'.1',hold:'1'},window:{mode:'range' as const,start:'.5',stop:'4'}};
 assert.ok(Math.abs(computeOutput(r,spec).value!-2.1)<1e-12);
 assert.match(computeOutput(r,{...spec,target:{...spec.target,hold:'1.5'}}).message,/保持时间不足/);
 assert.match(computeOutput(r,{...spec,window:{...spec.window,stop:'2'}}).message,/容差带外/);
 const err=computeOutput(r,{...spec,measure:'endError',window:{...spec.window,stop:'3.5'}});
 assert.ok(Math.abs(err.value!-.02)<1e-12);
});
test('result identity ignores selected analysis and drawing movement but catches real changes',()=>{
 const r=result([[0,0,0]]),g=structuredClone(r.snapshot);g.analysis={...g.analysis,kind:'op'};g.devices[0].x+=100;assert.ok(resultMatchesCircuit(g,r));g.devices.find(d=>d.id==='R1')!.values.value='2k';assert.equal(resultMatchesCircuit(g,r),false);
});
test('testbench and learning-project backup retain tests and reject incompatible imports',()=>{
 const graph=schematicExample('rc'),setup=defaultExperiment(graph),file=validateTestbench({format:'signal-lab-testbench',version:1,graph,setup});assert.equal(file.setup.name,setup.name);assert.throws(()=>validateTestbench({...file,version:99}));const backup=validateProjectBackup({format:'signal-lab-project',version:1,courseVersion:'0.9.0',buildId:'test',at:new Date().toISOString(),settings:{'schematic-v1':graph,'schematic-experiment-v1':setup,'schematic-test-presets-v1':[setup]},results:[]});assert.deepEqual((backup.settings['schematic-experiment-v1'] as typeof setup).analyses,setup.analyses);
});
test('bounded history and CSV preserve raw values while limiting retained jobs',()=>{
 const r=result([[0,0,0],[1,1,1]]),runs=Array.from({length:12},(_,i)=>({id:String(i),label:'run',point:'nominal',at:r.at,state:'done' as const,result:r}));assert.equal(boundedRuns(runs).length,8);const out=computeOutput(r,{...defaultOutput('OUT'),label:'=unsafe, "quoted"'});const csv=outputCsv([out]);assert.ok(csv.includes("'=unsafe"));assert.ok(csv.includes('""quoted""'));assert.equal(csv.split('\n').length,3);
});
