import test from 'node:test';
import assert from 'node:assert/strict';
import { foldedPvtPlan, pvtConditions, pvtJob, validatePvtPlan, pvtModelVersion } from '../src/workbenchPvt.ts';
import { newPhysicalSampleSet, physicalPvtDraw, suggestedPhysicalMapping, validatePhysicalSampleLibrary } from '../src/physicalSamples.ts';
import { physicalJointConditions } from '../src/pvtMismatch.ts';
import type { PvtReport } from '../src/workbenchPvt.ts';

function sharedPlan(){
 const plan=foldedPvtPlan();plan.sampling={seed:7,count:4};plan.physicalSamples=newPhysicalSampleSet(plan.benches[0].graph);
 plan.benches=plan.benches.map(b=>({...b,physicalMapping:suggestedPhysicalMapping(plan.physicalSamples!,b.graph)}));return plan;
}
test('physical sample identities survive renamed instances, independent rule UUIDs and larger sample counts',()=>{
 const plan=sharedPlan(),condition=pvtConditions(plan)[0],set=plan.physicalSamples!,first=plan.benches[0];
 const g=structuredClone(first.graph),device=g.devices.find(d=>d.id==='M1')!;device.id='RENAMED';
 for(const wire of g.wires)for(const t of [wire.a,wire.b])if(t.device==='M1')t.device='RENAMED';
 for(const label of g.labels??[])if(label.anchor.device==='M1')label.anchor.device='RENAMED';
 plan.benches[1]={...plan.benches[1],graph:g,physicalMapping:{...first.physicalMapping,M1:'RENAMED'},mismatchRules:[{id:crypto.randomUUID(),target:'@ALL',parameter:'vto',distribution:'normal',scope:'local',spread:'999m',scale:'absolute'}]};
 const checked=validatePvtPlan(plan),a=pvtJob(checked.benches[0],condition),b=pvtJob(checked.benches[1],condition);
 for(let sample=1;sample<=4;sample++){
  const left=physicalPvtDraw(a.graph,set,checked.benches[0].physicalMapping!,plan.sampling!,sample);
  const right=physicalPvtDraw(b.graph,set,checked.benches[1].physicalMapping!,{...plan.sampling!,count:100},sample);
  assert.deepEqual(left.draw.parameters.map(p=>[p.physicalKey,p.value]),right.draw.parameters.map(p=>[p.physicalKey,p.value]));
  assert.equal(left.graph.mosOverrides!.M1.vto,right.graph.mosOverrides!.RENAMED.vto);
 }
 const restored=validatePhysicalSampleLibrary(JSON.parse(JSON.stringify([set])))[0];
 assert.deepEqual(physicalPvtDraw(a.graph,set,first.physicalMapping!,plan.sampling!,2),physicalPvtDraw(a.graph,restored,first.physicalMapping!,plan.sampling!,2));
 assert.deepEqual(physicalPvtDraw(a.graph,set,first.physicalMapping!,plan.sampling!,2).draw.parameters,
  physicalPvtDraw(a.graph,{...set,id:crypto.randomUUID()},first.physicalMapping!,plan.sampling!,2).draw.parameters);
});
test('physical mappings require matching devices, unique paths and equal physical geometry and nominal models',()=>{
 const p=sharedPlan();p.benches[1].physicalMapping!.M1='missing';assert.throws(()=>validatePvtPlan(p),/映射/);
 const q=sharedPlan();q.benches[1].physicalMapping!.M1='M2';assert.throws(()=>validatePvtPlan(q),/映射/);
 const r=sharedPlan();r.benches[1].graph=structuredClone(r.benches[1].graph);r.benches[1].graph.devices.find(d=>d.id==='M1')!.values.w='1u';assert.throws(()=>validatePvtPlan(r),/相同类型/);
 const s=sharedPlan();s.benches[1].graph=structuredClone(s.benches[1].graph);s.benches[1].graph.version=4;s.benches[1].graph.mosOverrides={M1:{vto:.46}};assert.throws(()=>validatePvtPlan(s),/相同类型/);
});
test('joint yield scores the same sample across all benches and retains unknown and pending cases',()=>{
 const p=sharedPlan();p.benches[0].limits={lower:'10',upper:''};p.benches[1].limits={lower:'',upper:'5'};p.benches[2].limits={lower:'-2',upper:'2'};
 const report:PvtReport={name:'joint',modelVersion:pvtModelVersion,buildId:'test',physicalSamples:p.physicalSamples,sampling:p.sampling,conditions:[{corner:'TT',voltage:3.3,temperature:27}],tests:p.benches.map(({graph,...b})=>({...b,circuit:graph.title})),rows:[]};
 for(let sample=1;sample<=4;sample++)for(let bench=0;bench<3;bench++)report.rows.push({sample,bench,condition:0,state:sample===4?'waiting':sample===3&&bench===1?'failed':'done',...(sample!==4&&!(sample===3&&bench===1)&&{value:bench===0?(sample===2?8:15):bench===1?3:1}),runId:'run-'+sample+'-'+bench});
 const g=physicalJointConditions(report)[0];
 assert.deepEqual(g.samples.map(s=>s.verdict),['pass','fail','unknown','pending']);assert.equal(g.attempted,3);assert.equal(g.pass,1);assert.equal(g.fail,1);assert.equal(g.unknown,1);assert.equal(g.interval,null);assert.equal(g.worst!.sample,2);assert.equal(g.worst!.witness!.bench,0);
 report.rows=report.rows.filter(r=>r.sample!<=2);report.sampling={seed:7,count:2};const complete=physicalJointConditions(report)[0];assert.ok(complete.interval);assert.equal(complete.rate,.5);
 report.tests[1].limits=undefined;assert.equal(physicalJointConditions(report)[0].rate,null);
});
