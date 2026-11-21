import test from 'node:test';
import assert from 'node:assert/strict';
import { mismatchPvtExample } from '../src/calculatorBatchExamples.ts';
import { validatePvtPlan,pvtJob,type PvtReport,type PvtRow } from '../src/workbenchPvt.ts';
import { conditionMontePlan,pvtDraw,conditionStatistics,lowestYieldCondition,extensionTargets,conditionSampleCounts } from '../src/pvtMismatch.ts';
import { gradeCalculation } from '../src/batchCalculations.ts';

test('paired draws apply local VTO and relative KP around each corner nominal',()=>{
 const p=mismatchPvtExample(),b=p.benches[0],s=p.sampling!;
 b.mismatchRules!.push({id:'kp',target:'XCELL00/MAL',parameter:'kp',scale:'relative',scope:'local',distribution:'uniform',spread:'5'});
 const draw=(corner:'TT'|'SS',sample:number,seed=s.seed)=>pvtDraw(conditionMontePlan(pvtJob(b,{corner,voltage:1.7,temperature:85}).graph,{...s,seed},b.mismatchRules!),sample).parameters;
 const a=draw('TT',4),c=draw('SS',4);
 assert.notEqual(a[0].value,a[1].value);
 assert.ok(Math.abs(a[0].value-a[0].nominal-(c[0].value-c[0].nominal))<1e-15);
 assert.ok(Math.abs(c[2].nominal/a[2].nominal-.85)<1e-14);
 assert.ok(Math.abs(c[2].value/c[2].nominal-a[2].value/a[2].nominal)<1e-14);
 assert.notDeepEqual(a,draw('TT',5));assert.notDeepEqual(a,draw('TT',4,8));assert.deepEqual(a,draw('TT',4));
 assert.doesNotThrow(()=>validatePvtPlan(p));
 for(const sampling of [{count:1,seed:0},{count:2,seed:-1},{count:1000,seed:0}])assert.throws(()=>validatePvtPlan({...p,sampling}));
 assert.throws(()=>validatePvtPlan({...p,benches:[{...b,mismatchRules:[]}]}),/规则/);
 assert.throws(()=>validatePvtPlan({...p,benches:[{...b,mismatchRules:[{...b.mismatchRules![0],target:'nonexistent'}]}]}),/匹配/);
});
test('yield ranks complete scored conditions, shows missing observations and interpolates percentiles from valid data',()=>{
 const b=mismatchPvtExample().benches[0],d=b.calculations![0];
 const row=(condition:number,sample:number,v:number|null,state:PvtRow['state']='done'):PvtRow=>({condition,bench:0,sample,state,calculations:[{id:d.id,value:v,unit:'V',message:'',...gradeCalculation(v,d)}]});
 const report:PvtReport={buildId:'test',name:'test',modelVersion:'test',tests:[{...b,circuit:'SRAM'}],conditions:Array.from({length:4},()=>({corner:'TT',temperature:27,voltage:1.8})),rows:[
  row(0,1,.2),row(0,2,.3),row(0,3,null,'failed'),row(1,1,.1),row(1,2,.26),row(1,3,null,'invalid'),
  row(2,1,0),row(2,2,null,'stopped'),row(2,3,null,'waiting'),row(3,1,null,'failed'),row(3,2,null,'failed'),row(3,3,null,'failed')]};
 const g=conditionStatistics(report,0,d.id);
 assert.equal(g[0].rate,1/3);assert.equal(g[0].unknown,1);assert.equal(g[0].interval,null);assert.equal(g[0].stats?.median,.25);
 assert.equal(g[2].complete,false);assert.equal(g[2].attempted,1);assert.equal(g[3].stats,null);
 assert.equal(lowestYieldCondition(g)?.condition,1);assert.equal(lowestYieldCondition(g)?.worst?.sample,1);
 assert.equal(lowestYieldCondition([g[2],g[3]]),undefined);
});

test('extension limits count all benches and each condition keeps its own reservation watermark',()=>{
 const report={sampling:{count:4,seed:7},conditions:Array.from({length:3},()=>({corner:'TT' as const,voltage:1.8,temperature:27})),rounds:[
  {at:'A',targets:[{condition:1,through:12},{condition:2,through:8}]},{at:'B',targets:[{condition:2,through:13}]}]};
 const counts=conditionSampleCounts(report);assert.deepEqual(counts,[4,12,13]);
 const targets=[{condition:1,through:16},{condition:2,through:10}];
 assert.deepEqual(extensionTargets(targets,counts,2,4088),targets.slice(0,1));
 assert.throws(()=>extensionTargets(targets,counts,2,4089),/上限/);
 assert.deepEqual(extensionTargets([{condition:2,through:12}],counts,2,4096),[]);
});
