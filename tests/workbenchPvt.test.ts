import test from 'node:test';
import assert from 'node:assert/strict';
import {foldedPvtPlan,pvtConditions,pvtJob,pvtMeasure,validatePvtPlan,worstPvtRow} from '../src/workbenchPvt.ts';
import type {PvtReport} from '../src/workbenchPvt.ts';
import type {CircuitResult} from '../src/schematic.ts';
import {compileSchematic} from '../src/schematic.ts';
import {advancedSchematicExample} from '../src/schematicExamples.ts';

test('PVT axes, stimulus setup and asymmetric corners are explicit, bounded and reproducible',()=>{
 const plan=validatePvtPlan(foldedPvtPlan());
 assert.equal(pvtConditions(plan).length,27);
 assert.throws(()=>validatePvtPlan({...plan,voltages:[3,3]}),/互异/);
 assert.throws(()=>validatePvtPlan({...plan,temperatures:[151]}),/温度/);
 assert.throws(()=>validatePvtPlan({...plan,temperatures:Array.from({length:10},(_,i)=>i)}),/216/);
 const b=plan.benches[0];b.graph.version=4;b.graph.mosOverrides={M1:{vto:0.46,kp:220e-6}};
 const before=JSON.stringify(b.graph);
 const graph=pvtJob(b,{corner:'SF',temperature:-40,voltage:3}).graph;
 assert.ok(Math.abs(graph.mosOverrides!.M1.vto!-.485)<1e-12);
 assert.equal(graph.mosOverrides!.M1.kp,220e-6*.85);
 assert.ok(Math.abs(graph.mosOverrides!.MPBL.vto! +.425)<1e-12);
 assert.match(compileSchematic(graph).netlist,/\.temp -40/);
 assert.equal(graph.devices.find(d=>d.id==='VDD')!.values.dc,'3');
 assert.equal(before,JSON.stringify(b.graph));
 assert.equal(b.graph.labels?.find(l=>l.anchor.device==='VBP'&&l.anchor.pin==='n')?.name,'VDD');
});
test('hierarchical devices receive the selected corner using their physical paths',()=>{
 const bench=foldedPvtPlan().benches[0],g=advancedSchematicExample('sc-integrator');
 const circuit=compileSchematic(g);
 const b={...bench,graph:g,supply:g.devices.find(d=>d.kind==='V')!.id,source:g.devices.filter(d=>d.kind==='V')[1].id};
 const after=pvtJob(b,{corner:'FS',temperature:45,voltage:3.3}).graph;
 for(const m of circuit.mosDevices)assert.ok(after.mosOverrides?.[m.path]);
 assert.ok(Object.keys(after.mosOverrides!).some(k=>k.includes('/')));
});
test('offset excludes unbracketed and ambiguous roots, worst preserves polarity and excludes missing data',()=>{
 const b=foldedPvtPlan().benches[2];
 const measure=(ys:number[])=>pvtMeasure({nodes:['OUTP','OUTN'],rows:ys.map((y,i)=>[i*.001-.001,y,0])} as CircuitResult,b);
 assert.equal(measure([1,-3,-4]),-.75);
 assert.throws(()=>measure([1,2]),/未括住/);
 assert.throws(()=>measure([1,-1,2]),/多个/);
 assert.throws(()=>measure([0,0]),/多个/);
 const report:PvtReport={modelVersion:'v1',name:'m',conditions:[],buildId:'test',tests:[{...b,circuit:b.graph.title}],rows:[{bench:0,condition:0,state:'done',value:-2},{bench:0,condition:1,state:'done',value:1},{bench:0,condition:2,state:'invalid',value:99}]};
 assert.equal(worstPvtRow(report,0)?.condition,0);
});

