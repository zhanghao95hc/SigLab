import test from'node:test';import assert from'node:assert/strict';
import{simulate}from'../server/spice.ts';import{defaults}from'../src/models.ts';import{defaultMosDesign}from'../src/mosDesign.ts';import{matchPowerDesign}from'../src/fairPower.ts';
test('Both compensation circuits match an equal measured total static power by physically resizing all MOS widths',async()=>{
 for(const mode of[0,1]){const p={...defaults.opamp,mode},baseline=await simulate('opamp',p,undefined,'opamp-mos',defaultMosDesign),d=matchPowerDesign(defaultMosDesign,3.3*baseline.op.idd*1000,.5).design,r=await simulate('opamp',p,undefined,'opamp-mos',d);assert.ok(Math.abs(3.3*r.op.idd*1000/.5-1)<.01);assert.equal(d.length,defaultMosDesign.length);assert.equal(d.vbp,defaultMosDesign.vbp);assert.ok(r.devices!.every(m=>Number.isFinite(m.gm)));assert.notEqual(d.win,defaultMosDesign.win);}
 assert.throws(()=>matchPowerDesign(defaultMosDesign,.01,5),/超出/);
});
