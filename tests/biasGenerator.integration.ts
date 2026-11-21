import { test } from 'node:test';
import assert from 'node:assert/strict';
import { biasAnalysis,biasDefaults } from '../src/biasGenerator.ts';
import { simulateBiasGenerator } from '../server/biasGeneratorSpice.ts';
import { simulateFolded } from '../server/foldedSpice.ts';
import { defaults } from '../src/models.ts';
test('Real MOS generates all three gate biases and agrees with current-density, body and lambda calculations',async()=>{
  for(const kind of ['vbp','vbpc','vbnc'] as const)for(const mode of ['diode','replica'] as const){
    const c={...biasDefaults,kind,mode},a=biasAnalysis(c),r=await simulateBiasGenerator(c);
    assert.ok(Math.abs(r.op['v(gate)']-a.gate)<2e-6,kind+'/'+mode);
    assert.ok(Math.abs(Math.abs(r.op['@mmain[id]'])-a.current)<2e-9);
    assert.ok(r.sweep.length>=80&&r.log.includes('[stdout]'));
    if(mode==='replica'){assert.equal(r.waveform,null);assert.ok(Math.abs(r.op['v(dr)']-a.spec.drain)<20e-6);}
    else {assert.ok(r.waveform!.length>100);const first=r.waveform![0],last=r.waveform!.at(-1)!;assert.ok(kind==='vbnc'?last[1]>first[1]:last[1]<first[1]);}
  }
});
test('Real MOS demonstrates body and source counterexamples even with the replica drain regulated',async()=>{
  for(const change of [{wrongBody:true},{sourceOffset:.05}]){
    const c={...biasDefaults,mode:'replica' as const,...change},a=biasAnalysis(c),r=await simulateBiasGenerator(c);
    assert.ok(a.errorPct< -20);assert.ok(Math.abs(Math.abs(r.op['@mmain[id]'])-a.current)<2e-9);
  }
});
test('Folded OTA runs with three actual MOS-resistor gate-bias generators instead of VBP VBPC VBNC sources',async()=>{
  const r=await simulateFolded(defaults.folded,undefined,'generated');
  assert.equal(r.biasMode,'generated');assert.match(r.netlist,/MBPREF/);assert.doesNotMatch(r.netlist,/^VBNC /m);
  assert.ok(r.devices.every(d=>d.margin>0));assert.ok(r.op.outp>.5&&r.op.outp<2.5);
  assert.ok(r.op.vbp>2.6&&r.op.vbp<2.7);assert.ok(r.op.vbpc>2&&r.op.vbpc<2.1);assert.ok(r.op.vbnc>.9&&r.op.vbnc<1);
  assert.ok(r.refinementMv<.01);
});
