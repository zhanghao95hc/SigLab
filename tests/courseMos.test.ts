import test from 'node:test';
import assert from 'node:assert/strict';
import { defaults } from '../src/models.ts';
import { courseMosDevices,courseMosCircuitKey,instrumentCourseMos } from '../src/courseMos.ts';
import { makeSramNetlist } from '../src/sramNetlist.ts';
import { makeOpampMosNetlist } from '../src/opampMos.ts';
import { makeNetlist } from '../src/netlists.ts';
import { makeColumnNetlist,columnDefaults } from '../src/sramColumn.ts';
import { makeCourseReference,validateCourseReferenceKind } from '../src/courseReference.ts';
import { courseMosSource,beginCourseMos,finishCourseMos,publishCourseMos,failCourseMos,getCourseMos } from '../src/courseMosStore.ts';
import { validateArchive } from '../src/resultArchive.ts';

test('course manifests use real generated MOS dimensions and explicit body nets',()=>{
 const m=courseMosDevices(makeOpampMosNetlist({...defaults.opamp,mode:1}));assert.equal(m.length,10);assert.equal(m[0].device.kind,'PMOS');assert.equal(m[0].device.values.l,'1u');assert.equal(m[0].device.values.nf,'1');assert.equal(m[7].nodes.b,'vss');
 const col=courseMosDevices(makeColumnNetlist(columnDefaults));assert.equal(col.length,26);assert.ok(col.some(d=>d.path==='MSIA'));assert.ok(col.some(d=>d.path==='MPQB'));assert.ok(!col.some(d=>d.path==='MINA'));
});
test('OP extraction is idempotent; passive/ideal switch simulations have no invented MOS data',()=>{
 const n=makeOpampMosNetlist(defaults.opamp);assert.equal(instrumentCourseMos(n),n);assert.equal((n.match(/COURSE_MOS_SNAPSHOT_BEGIN/g)||[]).length,1);assert.ok(n.indexOf('course-mos-0.dat')<n.indexOf('ac dec'));
 for(const id of ['intro','sampling'] as const){const n=makeNetlist(id,defaults[id]);assert.equal(courseMosDevices(n).length,0);assert.ok(!n.includes('course-mos-0.dat'));}
});
test('SRAM snapshot is captured after transient vectors but before the independent VTC sweep',()=>{
 const n=makeSramNetlist(defaults.sram);assert.ok(n.indexOf('wrdata sram-current.dat')<n.indexOf('COURSE_MOS_SNAPSHOT_BEGIN'));assert.ok(n.indexOf('COURSE_MOS_SNAPSHOT_END')<n.indexOf('dc VTEST'));assert.ok(n.includes('v(q)[__cm_last]'));assert.ok(n.includes('setscale time'));
});
test('circuit identity ignores solver step but tracks bias, topology, size and model changes',()=>{
 assert.equal(courseMosCircuitKey(makeSramNetlist(defaults.sram,1)),courseMosCircuitKey(makeSramNetlist(defaults.sram,2)));
 for(const change of [{vdd:1.6},{pg:2.5},{initial:1-defaults.sram.initial},{mode:2}] as Record<string,number>[])assert.notEqual(courseMosCircuitKey(makeSramNetlist(defaults.sram)),courseMosCircuitKey(makeSramNetlist({...defaults.sram,...change})));
 const n=makeOpampMosNetlist(defaults.opamp);assert.notEqual(courseMosCircuitKey(n),courseMosCircuitKey(n.replace('VTO=.45','VTO=.5')));
});
test('reference templates are allowlisted and derived from current lesson settings',()=>{
 assert.throws(()=>validateCourseReferenceKind('file.cir'));assert.throws(()=>makeCourseReference('device',{...defaults.device,vgs:NaN}));
 const b=courseMosDevices(makeCourseReference('bias',defaults.bias));assert.equal(b.length,5);assert.ok(b.every(d=>!Object.values(d.device.values).includes('NaNu')));
 assert.match(makeCourseReference('device',{...defaults.device,width:10,lambda:.02}),/W=10u/);assert.equal(courseMosDevices(makeCourseReference('folded-reference',defaults.folded)).length,2);
});
test('shared MOS state keeps successful snapshots, separates circuits, and retains failure diagnostics',()=>{
 const a=courseMosSource('/api/spice',{id:'opamp',circuit:'opamp-mos'}),b=courseMosSource('/api/spice',{id:'mos'});assert.notEqual(a,b);assert.notEqual(courseMosSource('/api/course-reference',{kind:'device'}),courseMosSource('/api/course-reference',{kind:'bias'}));
 const key='unit-course-state';beginCourseMos(key);beginCourseMos(key);finishCourseMos(key);assert.equal(getCourseMos(key).pending,1);
 const snapshot={at:'now',circuitKey:'first',point:{kind:'op',timeSeconds:0},mosOperatingPoints:[{path:'M1'}]};publishCourseMos(key,{mosSnapshot:snapshot,log:'solver'});failCourseMos(key,'failed','real log');finishCourseMos(key);
 assert.equal(getCourseMos(key).runs[0],snapshot);assert.equal(getCourseMos(key).log,'real log');assert.equal(getCourseMos(key).error,'failed');assert.equal(getCourseMos(key).pending,0);
 publishCourseMos(key,{mosSnapshot:{...snapshot,circuitKey:'second'}});assert.equal(getCourseMos(key).runs.length,2);assert.equal(getCourseMos(key).error,'');
 assert.equal(getCourseMos(key).logs.first,'solver');
});
test('course reference runs survive raw-result archive validation and project backup',()=>{
 const r={id:'course-op',endpoint:'/api/course-reference',at:new Date().toISOString(),payload:{kind:'device',params:defaults.device},result:{log:'ngspice stdout',netlist:makeCourseReference('device',defaults.device)}};
 assert.equal(validateArchive([r])[0].endpoint,r.endpoint);assert.throws(()=>validateArchive([{...r,endpoint:'/api/course-reference;include'}]));
});
