import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cmfbBehavior, cmfbBias, cmfbDefaults, cmfbParameters, cmfbSense, cmfbSensorSamples, validateCmfb } from '../src/cmfb.ts';
import { makeCmfbNetlist } from '../src/cmfbNetlist.ts';
import { sampleCmfbWaveform } from '../server/cmfbSpice.ts';
test('SC-CMFB recurrence conserves bottom-plate charge including imbalance', () => {
  for (const mismatchPct of [-10, 0, 10]) {
    const c = { ...cmfbDefaults, mismatchPct, parasiticPf: 1 }, p = cmfbParameters(c), u = .05, e = -.1, vd = .4;
    const before = p.held * u - (p.cp + p.cn) * (c.cmrefV - cmfbBias);
    const next = cmfbSense(c, u, e, vd), vfb = cmfbBias + next;
    const after = p.held * next + p.cp * (vfb - c.cmrefV - e - vd / 2) + p.cn * (vfb - c.cmrefV - e + vd / 2);
    assert.ok(Math.abs(before - after) < 1e-14);
  }
});
test('matched capacitors reject differential signal and imbalance leaks with correct sign', () => {
  const c = { ...cmfbDefaults, cmStepMv: 0 };
  assert.equal(cmfbSense(c, 0, 0, .6), 0);
  const p = cmfbParameters({ ...c, mismatchPct: 5 });
  assert.ok(Math.abs(cmfbSense({ ...c, mismatchPct: 5 }, 0, 0, .4) - p.alpha * .05 * .2) < 1e-14);
  assert.ok(Math.abs(cmfbSense({ ...c, chargeFc: 4 }, 0, 0, 0) - .001) < 1e-14);
  assert.ok(Math.abs(cmfbSensorSamples(cmfbDefaults)[0].fb - .7) < 1e-14);
});
test('sampled loop fixed point, poles and rail clipping are distinct diagnostics', () => {
  const p = cmfbParameters(cmfbDefaults), rows = cmfbBehavior(cmfbDefaults);
  assert.ok(p.radius < 1); assert.ok(!rows.some(r => r.clipped));
  assert.ok(Math.abs(rows.at(-1)!.e - .15 / 9) < 1e-6);
  assert.ok(Math.abs(p.poles[0].re + p.poles[1].re - p.trace) < 1e-14);
  const c = { ...cmfbDefaults, csPf: 5, holdPf: .2, gain: 40, tauCycles: .05 };
  assert.ok(cmfbParameters(c).radius > 1); assert.ok(cmfbBehavior(c).some(r => r.clipped));
  assert.ok(cmfbBehavior(c).every(r => r.vp <= 1.7 + 1e-12 && r.vn >= .1 - 1e-12));
});
test('CMFB settings have fixed cost, strict bounds, nonoverlap and no arbitrary netlist input', () => {
  assert.deepEqual(validateCmfb({}), cmfbDefaults);
  for (const bad of [[], null, { foo: 1 }, { gain: NaN }, { csPf: 0 }, { cmrefV: 1.3, cmStepMv: 300, diffMv: 600 }]) assert.throws(() => validateCmfb(bad));
  for (const deadPct of [1, 5, 20]) { const p = cmfbParameters({ ...cmfbDefaults, deadPct }); assert.ok(p.phaseTime > 0); assert.ok(2 * p.phaseTime < p.period); }
  assert.throws(() => makeCmfbNetlist(cmfbDefaults, 1));
  const deck = makeCmfbNetlist(cmfbDefaults);
  assert.equal((deck.match(/^S\d /gm) || []).length, 8);
  assert.ok(deck.includes('prescribed outputs, NOT a closed-loop OTA'));
});
test('hold-window sampling interpolates at intended phase and rejects truncated waveforms', () => {
  const c = cmfbDefaults, p = cmfbParameters(c), end = p.period * 32;
  const samples = sampleCmfbWaveform([[0, .65], [end, .97]], c);
  assert.ok(Math.abs(samples[0].fb - (.65 + .01 * (1 - c.deadPct / 800))) < 1e-12);
  assert.throws(() => sampleCmfbWaveform([[0, .65], [p.period, .7]], c));
});
