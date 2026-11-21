import test from 'node:test';
import assert from 'node:assert/strict';
import { defaults } from '../src/models.ts';
import { simulate } from '../server/spice.ts';
import { simulateSram } from '../server/sramSpice.ts';
import { simulateDigital } from '../server/digitalSpice.ts';
import { simulateFolded } from '../server/foldedSpice.ts';
import { simulateColumn } from '../server/sramColumnSpice.ts';
import { simulatePeripheral } from '../server/sramPeripheralSpice.ts';
import { simulateBiasSystem } from '../server/biasSystemSpice.ts';
import { simulateCourseReference } from '../server/courseReferenceSpice.ts';
import { peripheralDefaults } from '../src/sramPeripheral.ts';
import { columnDefaults } from '../src/sramColumn.ts';
import { biasSystemDefaults } from '../src/biasSystem.ts';
import { deviceCurrent } from '../src/extraModels.ts';
const near=(a:number,b:number,tol=1e-8)=>assert.ok(Math.abs(a-b)<tol,`${a} != ${b}`);

test('single-device reference gm and ID agree with independent long-channel derivatives',async()=>{
 const p={...defaults.device,vgs:.75,vds:.8,width:10,lambda:.04},r=await simulateCourseReference('device',p),m=r.mosSnapshot!.mosOperatingPoints[0];
 near(m.values.id,deviceCurrent(p.vgs,p.vds,p.width,p.lambda),1e-11);const h=1e-5;near(m.values.gm,(deviceCurrent(p.vgs+h,p.vds,p.width,p.lambda)-deviceCurrent(p.vgs-h,p.vds,p.width,p.lambda))/(2*h),1e-9);near(m.values.vgs,.75);near(m.values.vds,.8);
});
test('differential-pair and diode-reference examples are solved as actual MOS circuits',async()=>{
 const b=await simulateCourseReference('bias',defaults.bias);assert.equal(b.mosSnapshot!.mosOperatingPoints.length,5);assert.ok(b.mosSnapshot!.mosOperatingPoints.every(d=>Number.isFinite(d.values.gm)));
 const r=await simulateCourseReference('folded-reference',defaults.folded);const n=r.mosSnapshot!.mosOperatingPoints.find(d=>d.path==='MRN')!,p=r.mosSnapshot!.mosOperatingPoints.find(d=>d.path==='MRP')!;near(n.values.id,50e-6,1e-10);near(p.values.id,-50e-6,1e-10);near(n.values.vgs,.45+defaults.folded.ov,1e-7);
});
test('MOS common source and both compensation topologies expose signed physical OP independently of transient endpoint',async()=>{
 const cs=await simulate('mos',defaults.mos);assert.equal(cs.mosSnapshot!.point.kind,'op');near(cs.mosSnapshot!.mosOperatingPoints[0].values.vgs,defaults.mos.vgs);
 for(const mode of [0,1]){const r=await simulate('opamp',{...defaults.opamp,mode},undefined,'opamp-mos'),s=r.mosSnapshot!;assert.equal(s.mosOperatingPoints.length,mode?10:7);const m=s.mosOperatingPoints.find(m=>m.path==='M1')!,old=r.devices!.find(m=>m.id==='M1')!;assert.ok(m.values.id<0&&m.values.vgs<0);near(m.values.gm,old.gm,1e-8);near(m.values.id,-old.current,1e-10);}
});
test('SRAM captures the actual settled bit before VTC changes model state',async()=>{
 for(const initial of [0,1]){const r=await simulateSram({...defaults.sram,initial}),s=r.mosSnapshot!,last=r.waveform.at(-1)!,access=s.mosOperatingPoints.find(d=>d.path==='MAL')!,core=s.mosOperatingPoints.find(d=>d.path==='MNQ')!;
  assert.equal(s.point.kind,'tran');near(s.point.timeSeconds,last[0]*1e-9,1e-15);near(access.values.vgs,last[5]-last[1]);near(access.values.vds,last[3]-last[1]);near(core.values.vgs,last[2]);near(core.values.vds,last[1]);near(s.mosOperatingPoints.find(d=>d.path==='MHUP')!.values.vgs,-defaults.sram.vdd);
 }
});
test('digital snapshot represents TRAN end rather than the subsequent DC sweep endpoint',async()=>{
 const r=await simulateDigital(defaults.digital),s=r.mosSnapshot!,last=r.waveform.at(-1)!,n=s.mosOperatingPoints.find(d=>d.device.kind==='NMOS')!;
 near(s.point.timeSeconds,10e-9,1e-15);near(n.values.vgs,last[1]);near(n.values.vds,last[3]);assert.ok(n.values.vgs<.01);
});
test('generated folded biases and MOS error amplifier share one real 19-MOS snapshot',async()=>{
 const r=await simulateFolded(defaults.folded,undefined,'generated','mos'),s=r.mosSnapshot!;assert.equal(s.mosOperatingPoints.length,19);for(const id of ['MBPREF','MPCREF','MNCREF','MEP1','MENT'])assert.ok(s.mosOperatingPoints.some(d=>d.path===id));
 for(const old of r.devices)near(s.mosOperatingPoints.find(d=>d.path===old.id)!.values.gm,old.gm,1e-8);
});
test('SRAM full-column names, dimensions and terminal voltages come from its connected circuit',async()=>{
 const r=await simulateColumn(columnDefaults),s=r.mosSnapshot!,last=r.waveform.at(-1)!;assert.equal(s.mosOperatingPoints.length,26);const core=s.mosOperatingPoints.find(d=>d.path==='MNQ')!,access=s.mosOperatingPoints.find(d=>d.path==='MAL')!,pre=s.mosOperatingPoints.find(d=>d.path==='MPL')!;
 near(core.values.vds,last[1]);near(access.values.vgs,last[7]-last[1]);near(s.point.timeSeconds,last[0]*1e-9,1e-15);near(Number(pre.device.values.w.replace('u','')),2*columnDefaults.driverW);assert.ok(s.mosOperatingPoints.some(d=>d.path==='MSIA'));
});
test('peripheral sense and startup reference retain actual model lengths and sampled time',async()=>{
 const r=await simulatePeripheral({...peripheralDefaults,bench:'sense'});assert.equal(r.mosSnapshot!.mosOperatingPoints.length,9);near(r.mosSnapshot!.point.timeSeconds,3e-9,1e-15);
 const b=await simulateBiasSystem(biasSystemDefaults),s=b.mosSnapshot!;near(s.point.timeSeconds,50e-6,1e-12);assert.equal(s.mosOperatingPoints.find(d=>d.path==='MPKEEP')!.device.values.l,'1000u');assert.ok(Math.abs(s.mosOperatingPoints.find(d=>d.path==='MSU')!.values.id)<1e-6);
});
