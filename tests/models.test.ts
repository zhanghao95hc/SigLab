import { test } from 'node:test';
import assert from 'node:assert/strict';
import { challenge, dacWeights, defaults, drainCurrent, drainVoltage, fftPower, mosModel, opampModel, sarConvert, sarModel, validateParams } from '../src/models.ts';
import type { Params } from '../src/models.ts';
import { opampConstants, opampTransfer } from '../src/opamp.ts';
test('MOS load-line satisfies KCL across cutoff, saturation and triode', () => {
  for (const vgs of [.2, .45, .65, 1.2]) for (const rd of [1, 10, 30]) for (const width of [2, 20, 60]) {
    const vd = drainVoltage(vgs, rd, width);
    assert.ok(vd >= 0 && vd <= 1.8);
    assert.ok(Math.abs((1.8 - vd) / (rd * 1000) - drainCurrent(vgs, vd, width)) < 1e-12);
  }
  assert.equal(mosModel({ ...defaults.mos, vgs: .2 }).region, '截止区');
  assert.equal(mosModel(defaults.mos).region, '饱和区');
  assert.equal(mosModel({ ...defaults.mos, vgs: 1.2 }).region, '三极管区');
});
test('MOS local gain matches numerical load-line derivative', () => {
  for (const vgs of [.55, .65, .8, 1.2]) {
    const p: Params = { ...defaults.mos, vgs }, m = mosModel(p), e = 1e-5;
    const numerical = (drainVoltage(vgs + e, p.rd, p.width) - drainVoltage(vgs - e, p.rd, p.width)) / (2 * e);
    assert.ok(Math.abs(numerical - m.gain) < 1e-5);
  }
});
test('Compensation and load change PM; under- and overdamped steps converge', () => {
  const initial = opampModel(defaults.opamp), compensated = opampModel({ cc: 5, cl: 10 });
  assert.ok(compensated.pm > initial.pm);
  assert.ok(compensated.unity < initial.unity);
  assert.ok(compensated.overshoot < initial.overshoot);
  assert.ok(opampModel({ cc: 5, cl: 50 }).pm < compensated.pm);
  for (const cc of [.2, 2, 5, 12]) for (const cl of [1, 10, 50]) {
    const m = opampModel({ cc, cl });
    assert.ok(m.step.every(p => Number.isFinite(p.y)));
    assert.ok(Math.abs(m.step[0].y) < 1e-12);
    assert.ok(Math.abs(m.step.at(-1)!.y - 1e4 / 10001) < .001);
  }
});
test('Ideal SAR is floor quantizer at every code and boundary, with saturation', () => {
  const weights = dacWeights(0);
  for (let k = 0; k < 256; k++) {
    assert.equal(sarConvert((k + .5) / 256, 0, weights).code, k);
    assert.equal(sarConvert(k / 256, 0, weights).code, k);
  }
  assert.equal(sarConvert(-.1, 0, weights).code, 0);
  assert.equal(sarConvert(1.1, 0, weights).code, 255);
  const result = sarConvert(.63, 0, weights);
  assert.equal(result.code, 161);
  assert.equal(result.steps[0].trial, 128);
  assert.equal(result.steps[0].dac, .5);
  assert.equal(result.steps.length, 8);
  assert.equal(result.steps.at(-1)!.code, result.code);
});
test('Comparator offset sign and deterministic weight mismatch are explicit', () => {
  const weights = dacWeights(0);
  assert.equal(sarConvert(.5, -.001, weights).code, 127);
  assert.equal(sarConvert(.5, .004, weights).code, 129);
  assert.deepEqual(dacWeights(1), dacWeights(1));
  assert.notDeepEqual(dacWeights(1), weights);
});
test('FFT conserves mean-square power, including DC and Nyquist', () => {
  const n = 1024, values = Array.from({ length: n }, (_, i) => .3 + .4 * Math.sin(2 * Math.PI * 7 * i / n) + .1 * (-1) ** i);
  const power = fftPower(values), rms = values.reduce((a, v) => a + v * v, 0) / n;
  assert.ok(Math.abs(power.reduce((a, v) => a + v, 0) - rms) < 1e-12);
  assert.ok(Math.abs(power[7] - .4 * .4 / 2) < 1e-12);
  assert.ok(Math.abs(power[n / 2] - .01) < 1e-12);
  assert.throws(() => fftPower([1, 2, 3]));
});
test('8-bit dynamic baseline is close to ideal quantization SNR; noise degrades it reproducibly', () => {
  const ideal = sarModel(defaults.sar), noisy = sarModel({ ...defaults.sar, noise: 3 });
  assert.ok(ideal.sndr > 48 && ideal.sndr < 51);
  assert.ok(noisy.sndr < ideal.sndr - 5);
  assert.equal(noisy.sndr, sarModel({ ...defaults.sar, noise: 3 }).sndr);
  assert.equal(sarModel({ ...defaults.sar, vin: .1 }).sndr, ideal.sndr);
});
test('Challenges have feasible solutions and defaults require improvement', () => {
  assert.equal(challenge('mos', defaults.mos).pass, false);
  assert.equal(challenge('mos', { ...defaults.mos, rd: 13 }).pass, true);
  assert.equal(challenge('opamp', { cc: 5, cl: 10 }).pass, true);
  assert.equal(challenge('opamp', { ...defaults.opamp, mode: 1 }).pass, false, 'selecting Ahuja cannot bypass the Miller requirement');
  assert.equal(challenge('sar', { ...defaults.sar, mismatch: .2, noise: 1 }).pass, true);
});
test('Miller RHP zero and finite-buffer Ahuja LHP zero follow circuit KCL', () => {
  const miller = opampTransfer(defaults.opamp), ahuja = opampTransfer({ ...defaults.opamp, mode: 1 });
  const zm = opampConstants.gm2 / defaults.opamp.cc, za = -defaults.opamp.gmb * 1000 / (defaults.opamp.cc + opampConstants.cb);
  assert.ok(Math.abs(miller.numerator[0] + zm * miller.numerator[1]) < 1e-9);
  assert.ok(Math.abs(ahuja.numerator[0] + za * ahuja.numerator[1]) < 1e-9);
  assert.equal(miller.denominator.length, 3); assert.equal(ahuja.denominator.length, 4);
  assert.equal(opampModel(defaults.opamp).a0, opampModel({ ...defaults.opamp, mode: 1 }).a0);
});
test('Same-condition comparison captures heavy-load benefit, light-load speed cost and weak-buffer degradation', () => {
  const p = { ...defaults.opamp, cl: 50 }, m = opampModel(p), a = opampModel({ ...p, mode: 1 });
  assert.ok(a.pm > m.pm + 20 && a.overshoot < m.overshoot && a.settling! < m.settling!);
  const light = { ...defaults.opamp, cc: 5, cl: 1 }, lm = opampModel(light), la = opampModel({ ...light, mode: 1 });
  assert.ok(la.pm > lm.pm && la.settling! > lm.settling!, 'higher PM need not mean faster settling');
  const weak = opampModel({ ...defaults.opamp, mode: 1, gmb: .005 });
  assert.ok(weak.pm < opampModel({ ...defaults.opamp, mode: 1 }).pm - 50);
  assert.ok(weak.phase.every((v, i, all) => !i || Math.abs(v.y - all[i - 1].y) < 180), 'phase is unwrapped');
});
test('Compensation parameter extremes have finite stable responses and unchanged Miller when gmB moves', () => {
  for (const mode of [0, 1]) for (const cc of [.2, 12]) for (const cl of [1, 50]) for (const gmb of [.005, 2]) {
    const m = opampModel({ mode, cc, cl, gmb });
    assert.ok(m.stable && m.step.every(p => Number.isFinite(p.y)) && m.crossings.length > 0);
    assert.ok(Math.abs(m.step.at(-1)!.y - m.dc) < .002);
  }
  assert.equal(opampModel({ ...defaults.opamp, gmb: .005 }).pm, opampModel({ ...defaults.opamp, gmb: 2 }).pm);
  assert.throws(() => validateParams('opamp', { mode: .5 }));
  assert.throws(() => validateParams('opamp', { gmb: .004 }));
  assert.deepEqual(validateParams('opamp', { cc: 2, cl: 10 }), defaults.opamp);
});
test('Boundary validation rejects nonfinite, unknown and out-of-range values', () => {
  for (const bad of [{ vgs: NaN }, { vgs: 4 }, { vgs: '0.6' }, { command: 'shell' }]) assert.throws(() => validateParams('mos', bad));
  assert.throws(() => validateParams('bad', {}));
  assert.throws(() => validateParams('mos', []));
});
