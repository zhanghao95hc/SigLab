import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaults,validateParams } from '../src/models.ts';
import { foldedBias,foldedDevices,foldedLoop,foldedModel,foldedResponse } from '../src/folded.ts';
import { makeFoldedNetlist } from '../src/foldedNetlist.ts';
import { lessonIds } from '../src/courseSchema.ts';
import { lessons } from '../src/content.ts';
import { validateCourseParams,validateExperiments } from '../src/storage.ts';
const near=(a:number,b:number,tol=1e-9)=>assert.ok(Math.abs(a-b)<tol,`${a} != ${b}`);
test('Folded current budgeting and square-law dimensions satisfy KCL and do not double-count tail power',()=>{
  const p=defaults.folded,b=foldedBias(p);
  near(b.input,50);near(b.fold,50);near(b.input+b.fold,p.branch);
  near(200e-6*b.win*p.ov**2/2,b.input*1e-6);
  near(100e-6*b.wpc*p.ov**2/2,b.fold*1e-6);
  near(b.power,660);near(b.vbpc,2.05);near(b.vbnc,.95);near(b.lower,.5);near(b.upper,2.5);
  assert.ok(b.valid&&foldedModel(p).checks.every(c=>c.pass));
  assert.equal(foldedBias({...p,branch:40}).valid,false);
  assert.equal(foldedBias({...p,vcm:.6}).valid,false);
  assert.equal(foldedBias({...p,cmref:2.6}).valid,false);
});
test('Folded MOS terminals are shared by diagram data and netlist; CMFB controls sinks rather than input tail',()=>{
  const p=defaults.folded,devices=foldedDevices(p),net=makeFoldedNetlist(p);
  assert.equal(devices.length,11);assert.equal(new Set(devices.map(d=>d.id)).size,11);
  for(const d of devices)assert.ok(net.includes(`${d.id} ${d.d} ${d.g} ${d.s==='VSS'?'0':d.s} ${d.b==='VSS'?'0':d.b}`));
  assert.equal(devices.find(d=>d.id==='MNSL')!.g,'vbn');assert.equal(devices.find(d=>d.id==='MT')!.g,'vbt');
  assert.equal(devices.find(d=>d.id==='M1')!.d,'fxL');assert.equal(devices.find(d=>d.id==='MPCL')!.s,'fxL');
  assert.match(net,/BERROR.*min\(max/);assert.doesNotMatch(net,/\blimit\(/);
  assert.throws(()=>makeFoldedNetlist({...p,branch:40}),/偏置不可行/);
  assert.throws(()=>validateParams('folded',{cmgain:'1;quit'}));
});
test('Resistive sensing has Rs/2 common-mode Thevenin resistance and Rs differential half-circuit loading',()=>{
  const p=defaults.folded,b=foldedBias(p),l=foldedLoop(p),more=foldedBias({...p,rsense:2000});
  near(l.tSense,25e-9);near(b.rd,1/(1/b.rout+1/(p.rsense*1e3)),1e-6);
  near(b.gain,b.gmIn*b.rd);assert.ok(more.gain>b.gain);
  near(foldedLoop({...p,csense:.2}).dc,l.dc);
  assert.ok(foldedLoop({...p,csense:.2}).pm<l.pm);
});
test('CMFB unit crossing and negative-feedback transient agree with the analytical fixed point',()=>{
  const p=defaults.folded,l=foldedLoop(p),r=foldedResponse(p);
  near(l.mag(2*Math.PI*l.unity),1,1e-9);assert.ok(l.pm>55);
  const before=r.rows.find(x=>x.t>.5)!,after=r.rows.at(-1)!;
  near(before.cm,p.cmref);near(after.cm-p.cmref,l.residual,1e-6);
  assert.ok(after.bias>foldedBias(p).vbn);
  near((after.vp+after.vn)/2,after.cm);
  const high=foldedLoop({...p,cmgain:.5});assert.ok(high.residual<l.residual&&high.pm<l.pm);
});
test('New lesson inserts between bias and compensation without losing previous lesson data',()=>{
  assert.deepEqual(lessonIds.slice(3,6),['bias','folded','opamp']);assert.equal(lessonIds.length,15);
  assert.equal(lessons.folded.number,'05');assert.equal(lessons.opamp.number,'06');assert.equal(lessons.digital.number,'15');
  const old=Object.fromEntries(Object.entries(defaults).filter(([id])=>id!=='folded'));
  const migrated=validateCourseParams(old);assert.deepEqual(migrated.folded,defaults.folded);
  for(const [id,p]of Object.entries(old))assert.deepEqual(migrated[id as keyof typeof migrated],p);
  const record={id:'old-bias',lesson:'bias',modelVersion:1,params:defaults.bias,at:'2026-11-03T00:00:00Z',note:'keep'};
  assert.deepEqual(validateExperiments([record]),[record]);
});
