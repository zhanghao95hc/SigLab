import test from 'node:test';
import assert from 'node:assert/strict';
import { simulateSchematic } from '../server/schematicSpice.ts';
import { simulateFoldedPerformance } from '../server/foldedPerformanceSpice.ts';
import { compileSchematic, schematicExample, newDevice } from '../src/schematic.ts';
import { compileNoise, defaultNoiseConfig, noiseRms, validateNoiseData } from '../src/noise.ts';
import { foldedWorkbenchExample } from '../src/foldedWorkbench.ts';
import { advancedSchematicExample } from '../src/schematicExamples.ts';
import { defaultPerformanceConfig, performanceBenchNetlist, performanceBenchPlan } from '../src/foldedPerformance.ts';
import { foldedDefaults } from '../src/foldedSchema.ts';
import { validateCircuitResult, runTestbench } from '../src/workbenchHistoryModel.ts';
import { defaultExperiment } from '../src/workbenchExperiment.ts';

test('real RC thermal noise agrees with 4kTR and integrated kT/C within declared band',async()=>{
 const g=schematicExample('rc'),r=await simulateSchematic(g,undefined,defaultNoiseConfig('V1','n2')),n=r.noise!,k=1.380649e-23,T=300.15,R=10000,C=1e-9;assert.equal(n.rows.length,281);assert.ok(Math.abs(n.rows[0][2]!/Math.sqrt(4*k*T*R)-1)<1e-5);assert.ok(Math.abs(n.outputRms/Math.sqrt(k*T/C)-1)<.003);assert.ok(Math.abs(n.inputRms!/Math.sqrt(4*k*T*R*(n.rows.at(-1)![0]-n.rows[0][0]))-1)<1e-5);assert.equal(n.contributors.length,1);assert.ok(Math.abs(n.contributors[0].outputRms!/n.outputRms-1)<1e-12);assert.ok(r.log.includes('noise-raw.dat'));assert.doesNotThrow(()=>validateNoiseData(n,r.snapshot));
});
test('actual noise responds to temperature, bandwidth and explicit MOS flicker coefficient',async()=>{
 const g=schematicExample('rc'),a=await simulateSchematic(g,undefined,defaultNoiseConfig('V1','n2')),b=await simulateSchematic({...g,temperatureC:127},undefined,defaultNoiseConfig('V1','n2'));assert.ok(Math.abs(b.noise!.outputRms/a.noise!.outputRms-Math.sqrt(400.15/300.15))<1e-5);const short=await simulateSchematic(g,undefined,{...defaultNoiseConfig('V1','n2'),stop:'10k'});assert.ok(short.noise!.outputRms<a.noise!.outputRms);
 const f=foldedWorkbenchExample(),c=defaultNoiseConfig('VOS','OUTP','OUTN'),thermal=await simulateSchematic(f,undefined,c),flicker=await simulateSchematic(f,undefined,{...c,kfN:'1e-25',kfP:'1e-25'});assert.ok(flicker.noise!.rows[0][1]>thermal.noise!.rows[0][1]*3);assert.ok(flicker.noise!.contributors.some(d=>d.flickerRms!>0));assert.ok(thermal.noise!.contributors.every(d=>d.flickerRms===0));const budget=flicker.noise!.contributors.reduce((p,d)=>p+d.outputRms!**2,0);assert.ok(Math.abs(budget/flicker.noise!.outputRms**2-1)<1e-8);
});
test('differential output noise is solved jointly and undefined input reference is not zero',async()=>{
 const g=foldedWorkbenchExample(),c=defaultNoiseConfig('VOS','OUTP','OUTN'),r=await simulateSchematic(g,undefined,c),reversed=await simulateSchematic(g,undefined,{...c,positive:'OUTN',negative:'OUTP'});assert.ok(Math.abs(r.noise!.outputRms/reversed.noise!.outputRms-1)<1e-10);const zero=await simulateSchematic(g,undefined,{...c,positive:'VDD',negative:'0'});assert.equal(zero.noise!.inputRms,null);assert.ok(zero.noise!.inputUnavailable>0);assert.equal(zero.noise!.outputRms,0);
});
test('current-source input reference returns A/sqrtHz and correct resistor Norton noise',async()=>{
 const g=schematicExample('blank');g.devices=[newDevice('I','I1',0,0),newDevice('R','R1',200,0),newDevice('GND','G1',0,200)];g.devices[0].values.dc='0';g.wires=[{id:'a',a:{device:'I1',pin:'p'},b:{device:'R1',pin:'p'}},{id:'b',a:{device:'I1',pin:'n'},b:{device:'G1',pin:'p'}},{id:'c',a:{device:'R1',pin:'n'},b:{device:'G1',pin:'p'}}];const node=compileSchematic(g).pinNodes['R1:p'],r=await simulateSchematic(g,undefined,defaultNoiseConfig('I1',node));assert.equal(r.noise!.inputUnit,'A');const expected=Math.sqrt(4*1.380649e-23*300.15/10000);assert.ok(Math.abs(r.noise!.rows[0][2]!/expected-1)<1e-5);
});
test('hierarchical noise preserves physical instance paths and history restores complete NOISE',async()=>{
 const g=advancedSchematicExample('sc-integrator'),node=compileSchematic(g).pinNodes['CL:p'];const r=await simulateSchematic(g,undefined,{...defaultNoiseConfig('VIN',node),stop:'1meg',points:'20'});assert.ok(r.noise!.contributors.some(d=>d.path.startsWith('XOTA1/')));const valid=validateCircuitResult(r);assert.deepEqual(valid.noise,r.noise);const setup=defaultExperiment(r.snapshot);setup.version=3;setup.noise=r.noise!.config;const bench=runTestbench({id:'noise',label:'NOISE',point:'nominal',at:r.at,state:'done',result:r,setup});const replay=await simulateSchematic(bench.graph,undefined,bench.setup.noise);assert.ok(Math.abs(replay.noise!.outputRms/r.noise!.outputRms-1)<1e-12);const damaged=structuredClone(r);damaged.noise!.rows[0][1]*=2;assert.throws(()=>validateCircuitResult(damaged));
});
test('folded four-drive measurements preserve working point and expose finite CMRR/PSRR',async()=>{
 const r=await simulateFoldedPerformance(foldedDefaults,defaultPerformanceConfig);assert.equal(r.benches.length,4);assert.equal(r.dc.nonSaturated.length,0);assert.ok(r.ac![0].gainDb!>40);assert.ok(r.ac![0].cmrrDb!>40&&r.ac![0].cmrrDb!<140);assert.ok(Number.isFinite(r.ac![0].psrrPlusDb)&&Number.isFinite(r.ac![0].psrrMinusDb));for(const b of r.benches)assert.equal(b.graph.devices.find(d=>d.id==='VDD')!.values.dc,'3.3');
 const preview=performanceBenchPlan(foldedDefaults,defaultPerformanceConfig);
 assert.deepEqual(r.benches.map(b=>b.graph.devices.filter(d=>d.values.ac==='1').map(d=>d.id)),[['VOS'],['VICM'],['VDD'],['VSS']]);
 for(const [i,b] of r.benches.entries()){assert.equal(b.id,preview[i].id);assert.equal(b.netlist,performanceBenchNetlist(preview[i]));assert.equal(b.mosOperatingPoints.length,16);}
 const matched=await simulateFoldedPerformance(foldedDefaults,{...defaultPerformanceConfig,mismatchPct:0});assert.equal(matched.ac![0].cmrrDb,null);assert.equal(matched.ac![0].psrrPlusDb,null);
});
test('folded offset, positive/negative feedback steps, noise and ICMR are real independent tests',async()=>{
 const offset=await simulateFoldedPerformance(foldedDefaults,{...defaultPerformanceConfig,mode:'offset',mismatchPct:0,vtoOffsetMv:5});assert.ok(Math.abs(offset.offset!.value!-.005)<50e-6);const positive=await simulateFoldedPerformance(foldedDefaults,{...defaultPerformanceConfig,mode:'transient'}),negative=await simulateFoldedPerformance(foldedDefaults,{...defaultPerformanceConfig,mode:'transient',stepMv:-10});for(const r of [positive,negative]){assert.equal(r.dc.nonSaturated.length,0);assert.ok(r.transient!.staticGain!>.97&&r.transient!.staticGain!<1.01);assert.ok(r.transient!.settlingSeconds!>0&&r.transient!.settlingSeconds!<4e-6);assert.ok(Math.abs(r.transient!.residual!)<1e-7);assert.equal(r.benches.length,2);}
 const noise=await simulateFoldedPerformance(foldedDefaults,{...defaultPerformanceConfig,mode:'noise'});assert.ok(noise.circuit.noise!.inputRms!>0);const icmr=await simulateFoldedPerformance(foldedDefaults,{...defaultPerformanceConfig,mode:'icmr'});assert.equal(icmr.icmr!.length,13);assert.ok(icmr.icmr!.some(r=>r.qualified)&&icmr.icmr!.some(r=>!r.qualified));assert.equal(icmr.benches.length,14);
});
