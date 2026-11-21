import test from'node:test';import assert from'node:assert/strict';
import{simulateBiasSystem}from'../server/biasSystemSpice.ts';import{biasSystemDefaults}from'../src/biasSystem.ts';
import{simulateFolded}from'../server/foldedSpice.ts';import{defaults}from'../src/models.ts';import{loopMetrics}from'../src/spiceAnalysis.ts';
test('A MOS startup network leaves the controlled zero-current state and turns its injection transistor off',async()=>{
 const off=await simulateBiasSystem({...biasSystemDefaults,startup:0}),on=await simulateBiasSystem(biasSystemDefaults);assert.ok(off.referenceUa<.001);assert.ok(on.referenceUa>9&&on.referenceUa<14);assert.ok(Math.abs(on.startupUa)<.001);assert.ok(on.biases[0]>2.5&&on.biases[0]<2.8);assert.ok(on.biases[1]>1.8&&on.biases[1]<2.2);assert.ok(on.biases[2]>.8&&on.biases[2]<1.2);
 const shifted=await simulateBiasSystem({...biasSystemDefaults,tempC:85,rampNs:500});assert.ok(shifted.referenceUa>1);assert.notEqual(on.referenceUa,shifted.referenceUa);
});
test('Five real MOS implement the common-mode error stage and both loop injections have finite measured margins',async()=>{
 const r=await simulateFolded(defaults.folded,undefined,'generated','mos');assert.equal(r.devices.length,16);assert.ok(r.devices.every(d=>d.margin>0));assert.ok(r.loops);assert.ok(r.loops.common.length>700);const cm=loopMetrics(r.loops.common),dm=loopMetrics(r.loops.differential);assert.ok(cm&&cm.pm>45&&cm.pm<90);assert.ok(dm&&dm.pm>45);assert.ok(r.refinementMv<.01);assert.doesNotMatch(r.netlist,/BERROR/);assert.match(r.netlist,/MEP1 en sense etail/);
});
