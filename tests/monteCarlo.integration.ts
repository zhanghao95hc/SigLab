import test from 'node:test';
import assert from 'node:assert/strict';
import { simulateSchematic } from '../server/schematicSpice.ts';
import { compileSchematic, schematicExample } from '../src/schematic.ts';
import { advancedSchematicExample } from '../src/schematicExamples.ts';
import { foldedWorkbenchExample, foldedWorkbenchSetup } from '../src/foldedWorkbench.ts';
import { createMontePlan, monteValues, newMonteReport, summaryStatistics, monteYield, validateMonteReport } from '../src/monteCarlo.ts';
import { runMonteBatch, monteSampleTestbench } from '../src/monteCarloRunner.ts';
import { mosPerformance } from '../src/schematicMos.ts';
import { computeOutput, defaultOutput } from '../src/workbenchWaveforms.ts';
import { foldedDefaults } from '../src/foldedSchema.ts';
import { defaultPerformanceConfig, offsetMetric, performanceBenchPlan } from '../src/foldedPerformance.ts';
import { createOffsetMontePlan, offsetBatchMatches, offsetMonteDefaults, validateOffsetMonte } from '../src/foldedOffsetMonte.ts';
test('instance VTO and KP cards change real MOS workpoints independently',async()=>{
 const g=schematicExample('mos');g.analysis.kind='op';const baseline=await simulateSchematic(g),changed=await simulateSchematic({...g,version:4,mosOverrides:{MN1:{vto:.46,kp:220e-6}}});assert.equal(changed.snapshot.version,4);assert.ok(changed.netlist.includes('VTO=0.46 KP=0.00022'));assert.ok(changed.mosOperatingPoints[0].values.von>baseline.mosOperatingPoints[0].values.von+.009);assert.notEqual(changed.mosOperatingPoints[0].values.id,baseline.mosOperatingPoints[0].values.id);
});
test('zero variation preserves a hierarchical switched-capacitor circuit after flattening',async()=>{
 const g=advancedSchematicExample('sc-integrator');g.analysis.kind='op';const base=await simulateSchematic(g),path=compileSchematic(g).mosDevices[0].path,flat=await simulateSchematic({...g,version:4,mosOverrides:{[path]:{vto:.45}}});
 for(const [node,value]of Object.entries(base.operatingPoint))assert.ok(Math.abs(value-flat.operatingPoint[node])<1e-7,node);assert.deepEqual(flat.mosOperatingPoints.map(m=>m.path),base.mosOperatingPoints.map(m=>m.path));assert.equal(flat.mosOperatingPoints.length,5);
 const collision=structuredClone(flat.snapshot),extra=structuredClone(flat.mosOperatingPoints[0].device);extra.id=flat.mosOperatingPoints[0].spiceName.slice(2).toUpperCase();collision.devices.push(extra);for(const pin of ['d','g','s','b'])collision.labels!.push({id:'collision_'+pin,name:'0',anchor:{device:extra.id,pin},dx:0,dy:0});const isolated=await simulateSchematic(collision);for(const [node,value]of Object.entries(base.operatingPoint))assert.ok(Math.abs(value-isolated.operatingPoint[node])<1e-7,node);assert.equal(isolated.mosOperatingPoints.length,6);
});
test('full differential folded cascode has finite gain and a near-zero matched offset',async()=>{
 const ac=await simulateSchematic(foldedWorkbenchExample());assert.equal(ac.mosOperatingPoints.length,16);const gain=computeOutput(ac,{...defaultOutput('OUTP'),kind:'gain',negative:'OUTN',reference:'VIP,VIN',display:'db'});assert.ok(gain.points[0].y!>25,'Differential gain too small: '+gain.points[0].y);
 assert.ok(ac.mosOperatingPoints.every(m=>mosPerformance(m).region==='饱和区'));assert.ok(Math.abs((ac.operatingPoint.OUTP+ac.operatingPoint.OUTN)/2-1.65)<.02);
 const dc=await simulateSchematic(foldedWorkbenchExample(true)),offset=computeOutput(dc,{...defaultOutput('OUTP'),negative:'OUTN',display:'real',measure:'zero'});assert.ok(offset.value!==null&&Math.abs(offset.value)<1e-6,JSON.stringify(offset));
});
test('folded-cascode DC zero crossing measures signed applied input-pair VTO offset',async()=>{
 const g=foldedWorkbenchExample(true),r=await simulateSchematic({...g,version:4,mosOverrides:{M1:{vto:.455},M2:{vto:.45}}}),offset=computeOutput(r,{...defaultOutput('OUTP'),negative:'OUTN',display:'real',measure:'zero'});assert.ok(offset.value!==null&&Math.abs(offset.value-.005)<50e-6,'Offset='+offset.value);
});

test('real folded Monte Carlo measures each physical draw and replays an identical offset',async()=>{
 const g=foldedWorkbenchExample(true),s=foldedWorkbenchSetup(g,true);s.monteCarlo!.count=20;const p=createMontePlan(g,s),r=await runMonteBatch(p,newMonteReport(p,'folded-real',new Date().toISOString(),'test','test'),{solve:simulateSchematic,stopped:()=>false,onProgress:()=>{}});
 assert.equal(r.state,'complete');for(const sample of r.samples){assert.equal(sample.state,'done',sample.error);assert.ok(sample.metrics[0].value!==null);assert.ok(Math.abs(sample.metrics[0].value!-(sample.values[0]-sample.values[1]))<30e-6);}
 const stats=summaryStatistics(r.samples.map(v=>v.metrics[0].value!))!;assert.ok(stats.std!>.002&&stats.std!<.007);assert.equal(monteYield(r).unknown,0);assert.doesNotThrow(()=>validateMonteReport(r));const single=monteSampleTestbench(r,r.samples[1],'dc'),replay=computeOutput(await simulateSchematic(single.graph),p.criteria[0].spec);assert.ok(Math.abs(replay.value!-r.samples[1].metrics[0].value!)<1e-10);assert.deepEqual(monteValues(p,1),r.samples[0].values);
});

test('shared threshold motion preserves matched input offset while out-of-window crossings stay unavailable',async()=>{
 const g=foldedWorkbenchExample(true),shared=await simulateSchematic({...g,version:4,mosOverrides:{M1:{vto:.456},M2:{vto:.456}}}),spec={...defaultOutput('OUTP'),negative:'OUTN',display:'real' as const,measure:'zero' as const};assert.ok(Math.abs(computeOutput(shared,spec).value!)<1e-6);
 const missing=await simulateSchematic({...g,version:4,mosOverrides:{M1:{vto:.5},M2:{vto:.45}}}),metric=computeOutput(missing,spec);assert.equal(metric.value,null);assert.equal(metric.status,'unavailable');
});

test('course offset batches retain the lesson fixture and reproduce nominal, random and unavailable crossings',async()=>{
 const graph=performanceBenchPlan(foldedDefaults,{...defaultPerformanceConfig,mode:'offset',mismatchPct:0,vtoOffsetMv:5,temperatureC:55})[0].graph;
 const run=async(config:typeof offsetMonteDefaults)=>{
  const plan=createOffsetMontePlan(graph,config);
  const report=await runMonteBatch(plan,newMonteReport(plan,'course-offset-test',new Date().toISOString(),'test','test'),{solve:simulateSchematic,stopped:()=>false,onProgress:()=>{}});
  assert.equal(report.state,'complete');
  assert.ok(offsetBatchMatches(validateMonteReport(report),graph,config));
  return report;
 };
 const config={...offsetMonteDefaults,count:8};
 assert.throws(()=>validateOffsetMonte({...config,count:8.5}),/样本数/);
 const nominal=offsetMetric(await simulateSchematic(graph));
 const matched=await run({...config,sigmaMv:0});
 assert.equal(matched.graph.temperatureC,55);
 assert.ok(nominal.value!==null&&nominal.value>0.0049&&nominal.value<0.0051);
 assert.ok(matched.samples.every(sample=>sample.metrics[0].value!==null&&Math.abs(sample.metrics[0].value-nominal.value!)<1e-10));
 const random=await run({...config,sigmaMv:15});
 assert.ok(monteYield(random).unknown>0);
 assert.ok(random.samples.some(s=>s.state==='done'&&s.metrics[0].value===null));
 const sample=random.samples.find(s=>s.metrics[0]?.value!=null)!;
 assert.ok(sample);
 const replay=offsetMetric(await simulateSchematic(monteSampleTestbench(random,sample,'dc').graph));
 assert.ok(Math.abs(replay.value!-sample.metrics[0].value!)<1e-10);
 assert.ok(!offsetBatchMatches(random,graph,{...config,sigmaMv:15,limitMv:10}));
});
