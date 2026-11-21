import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaults } from '../src/models.ts';
import { simulateDigital } from '../server/digitalSpice.ts';
test('three MOS logic gates reach complementary rails with finite delay and complete DC and transient vectors',async()=>{
  for(let gate=0;gate<3;gate++){
    const r=await simulateDigital({...defaults.digital,gate}),m=r.measurement;
    assert.ok(r.vtc.length>=300);assert.ok(r.vtc[0][1]>.99*r.params.vdd);assert.ok(r.vtc.at(-1)![1]<.01*r.params.vdd);
    assert.ok(m.phl!==null&&m.phl>0&&m.phl<2);assert.ok(m.plh!==null&&m.plh>0&&m.plh<2);
    assert.ok(m.rise!==null&&m.rise>0&&m.fall!==null&&m.fall>0);assert.ok(m.energyPj>0&&m.peakUa>0);
    assert.ok(r.waveform[0][3]>.99*r.params.vdd&&r.waveform.at(-1)![3]>.99*r.params.vdd);
    assert.ok(r.refinementMv<1);assert.ok(r.log.includes('1 ps stdout'));assert.ok(r.waveform.every(row=>row.every(Number.isFinite)));
  }
});
test('MOS inverter load slows both transitions; slower input increases short-circuit supply energy',async()=>{
  const reference=await simulateDigital(defaults.digital),loaded=await simulateDigital({...defaults.digital,load:200}),slow=await simulateDigital({...defaults.digital,slew:.5});
  assert.ok(loaded.measurement.phl!>reference.measurement.phl!*2);assert.ok(loaded.measurement.plh!>reference.measurement.plh!*2);
  assert.ok(loaded.measurement.energyPj>reference.measurement.energyPj*2);assert.ok(slow.measurement.energyPj>reference.measurement.energyPj);
});
