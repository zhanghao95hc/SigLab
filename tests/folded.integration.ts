import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaults } from '../src/models.ts';
import { simulateFolded } from '../server/foldedSpice.ts';
test('11 real MOS folded OTA has valid OP, differential polarity and negative CMFB response with timestep refinement',async()=>{
  const p=defaults.folded,r=await simulateFolded(p);
  assert.equal(r.devices.length,11);assert.ok(r.devices.every(d=>d.margin>.08));
  assert.ok(Math.abs((r.op.outp+r.op.outn)/2-p.cmref)<.01);
  assert.ok(Math.abs(r.op.outp-r.op.outn)<1e-6);
  const baseline=r.waveform.find(x=>x[0]>.5e-6)!,after=r.waveform.find(x=>x[0]>3.5e-6)!,last=r.waveform.at(-1)!;
  assert.ok(after[3]>baseline[3]&&after[4]>baseline[4]);
  assert.ok(after[3]-baseline[3]<.003);
  assert.ok(last[1]>last[2]&&last[6]>.1);
  assert.ok(r.refinementMv<.01);assert.match(r.log,/maxstep=0.25 ns/);
});
