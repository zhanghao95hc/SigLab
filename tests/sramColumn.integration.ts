import test from 'node:test';
import assert from 'node:assert/strict';
import{simulateColumn}from'../server/sramColumnSpice.ts';
import{columnDefaults}from'../src/sramColumn.ts';
test('Actual connected MOS column holds and reads both bits, and writes then reads either polarity',async()=>{
 for(const patch of[{operation:'read' as const,initial:0},{operation:'read' as const,initial:1},{initial:0,data:1},{initial:1,data:0}]){const r=await simulateColumn({...columnDefaults,...patch});assert.equal(r.passed,true);assert.ok(r.refinementMv<2);assert.ok(r.waveform.length>100);assert.ok(r.log.includes('Data Rows'));}
});
test('A loaded bitline and early mismatched sense latch can fail while preserving the actual stored cell',async()=>{
 const r=await simulateColumn({...columnDefaults,operation:'read',initial:0,bitlineFf:1000,saeDelayNs:0,senseOffsetMv:-50});assert.equal(r.stored,0);assert.notEqual(r.readBit,0);assert.equal(r.passed,false);assert.ok(r.refinementMv<2,`Step refinement ${r.refinementMv} mV`);
});
