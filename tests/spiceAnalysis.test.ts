import { test } from 'node:test';
import assert from 'node:assert/strict';
import { waveformDifference, adcSettling, gainMargin, measureEdge, measureLargeSignal, measureStep, settlingTime } from '../src/spiceAnalysis.ts';
import { generalizedPoles } from '../src/mosLinear.ts';

test('Gain margin interpolates every odd-180-degree crossing without claiming infinite margin', () => {
  const result = gainMargin([[1, 4, -160], [100, -8, -200], [10000, 4, -520], [1e6, -4, -560]]);
  assert.ok(result); assert.ok(Math.abs(result.gm) < 1e-10); assert.ok(Math.abs(result.frequency - 1e5) < 1e-6);
  assert.equal(gainMargin([[1, 10, 0], [10, -5, -100]]), null);
  assert.equal(gainMargin([[1, 5, -160], [10, 3, -180], [100, 1, -200]])?.gm, -3);
});

test('Generalized poles preserve RC scale, oscillatory pairs and unstable roots', () => {
  const rc = generalizedPoles([[1e-3]], [[1e-12]]);
  assert.ok(Math.abs(rc.poles[0].re + 1e9) < 1e-4); assert.ok(rc.residual < 1e-10);
  for (const damping of [.2, -.2]) {
    // dx/dt = 1e9 * [[0,1],[-1,-2ζ]] x
    const result = generalizedPoles([[0, -1], [1, 2 * damping]], [[1e-9, 0], [0, 1e-9]]);
    assert.equal(result.poles.length, 2);
    for (const p of result.poles) { assert.ok(Math.abs(p.re / 1e9 + damping) < 1e-9); assert.ok(Math.abs(Math.abs(p.im) / 1e9 - Math.sqrt(1 - damping ** 2)) < 1e-9); }
    assert.ok(result.residual < 1e-10);
  }
  assert.throws(() => generalizedPoles([[1]], [[0]]));
});

const makeStep = (offset = 0, lateRinging = false) => Array.from({ length: 1001 }, (_, i) => {
  const t = i * .02, y = t < 1 ? 0 : .01 * (1 - Math.exp(-(t - 1) / .1)) + (lateRinging && Math.abs(t - 2) < .011 ? .001 : 0);
  return [t * 1e-6, t < 1 ? 1.65 : 1.66, 1.65 + offset + y];
});

test('ADC settling uses the last excursion, and separates static offset from dynamic residual', () => {
  const ordinary = measureStep(makeStep()), ringing = measureStep(makeStep(0, true));
  assert.ok(ordinary.finalConfirmed && ringing.finalConfirmed);
  assert.ok(settlingTime(ordinary, .0002)! < .5);
  assert.ok(settlingTime(ringing, .0002)! > 1, 'late excursion prevents an early first-crossing pass');
  const offset = measureStep(makeStep(-.001));
  const adc = adcSettling(offset, 12, 1, 2);
  assert.ok(adc.dynamicUs !== null && adc.dynamicLsb! <= .5);
  assert.equal(adc.totalUs, null); assert.ok(adc.totalLsb! > .5);
  assert.ok(Math.abs(offset.staticErrorV + .001) < 1e-10);
  assert.ok(adcSettling(ordinary, 16, 1, 0).dynamicLsb! > .5);
  assert.equal(adcSettling(ordinary, 12, 1, 20).dynamicLsb, null, 'no extrapolation outside recorded window');
  for (const args of [[7, 1, 1], [12, 0, 1], [12, 1, NaN], [12, 1, 21]]) assert.throws(() => adcSettling(ordinary, ...args as [number, number, number]));
});

test('Unsettled tail cannot certify ADC precision or an overshoot percentage', () => {
  const drift = measureStep(Array.from({ length: 1001 }, (_, i) => [i * .02e-6, 1.66, 1.65 + i * 1e-5]));
  assert.equal(drift.finalConfirmed, false); assert.equal(drift.overshootPct, null);
  assert.equal(settlingTime(drift, .1), null); assert.equal(adcSettling(drift, 12, 1, 1).totalLsb, null);
});

test('Envelope compression retains the beginning of a plateau and the full observation horizon', () => {
  const step = measureStep([[0, 1, 0], [1e-6, 1, 0], [2e-6, 1, .9], [3e-6, 1, .9], [4e-6, 1, 1], [5e-6, 1, 1]]);
  assert.ok(step.finalConfirmed);
  assert.equal(settlingTime(step, .10001), 1, 'plateau enters the band at its first sample');
  assert.ok(Math.abs(step.envelope.at(-1)![0] - 4) < 1e-10, 'constant final tail cannot shorten the observation window');
});

test('Edge measurements handle either polarity, interpolate crossings, and expose ringing separately', () => {
  for (const sign of [1, -1]) {
    const rows = [[0, 1.5, 1.5], [1e-6, 1.5, 1.5], [1.2e-6, 1.5 + sign * .5, 1.5 + sign * .1], [1.8e-6, 1.5 + sign * .5, 1.5 + sign * .4], [2e-6, 1.5 + sign * .5, 1.5 + sign * .5], [2.2e-6, 1.5 + sign * .5, 1.5 + sign * .6], [3e-6, 1.5 + sign * .5, 1.5 + sign * .5], [10e-6, 1.5 + sign * .5, 1.5 + sign * .5]];
    const step = measureStep(rows), e = measureEdge(rows, step);
    assert.ok(Math.abs(e.t10Us! - .1) < 1e-10); assert.ok(Math.abs(e.t90Us! - .9) < 1e-10);
    assert.ok(Math.abs(e.averageVus! - .5) < 1e-10);
    assert.ok(Math.abs(step.overshootPct! - 20) < 1e-10);
    assert.ok(e.peakForwardVus >= .5 - 1e-10 && e.peakReverseVus > .12);
    assert.equal(measureEdge(rows, { ...step, finalConfirmed: false }).averageVus, null);
    assert.equal(measureEdge(rows, { ...step, deltaV: -sign * .5 }).averageVus, null);
  }
});

test('Capacitor charge uses both terminals and rejects misaligned SPICE vectors', () => {
  const rows = [[0, 1, 0, 0, 0], [1e-6, 1, 0, 0, 0], [2e-6, 2, 1, .25, 0], [3e-6, 2, 2, .5, 0]];
  const currents = [[0, 0, 0], [1e-6, 1.5e-6, 4e-6], [2e-6, 1.5e-6, 4e-6], [3e-6, 1.5e-6, 4e-6]];
  const m = measureLargeSignal(rows, currents, 2, 4, 0);
  assert.ok(Math.abs(m.cc.chargeC - 3e-12) < 1e-25 && m.cc.chargeErrorC < 1e-25);
  assert.ok(Math.abs(m.cl.chargeC - 8e-12) < 1e-25 && m.cl.chargeErrorC < 1e-25);
  assert.throws(() => measureLargeSignal(rows, currents.slice(1), 2, 4, 0));
  assert.throws(() => measureLargeSignal(rows, currents.map((r, i) => i === 2 ? [r[0] + 1e-9, ...r.slice(1)] : r), 2, 4, 0));
});


test('Waveform comparison catches off-grid peaks, subtracts DC and uses the common observation window', () => {
  const coarse = [[0, 0, 1.5], [1, 0, 1.5], [3, 0, 1.5]];
  const fine = [[0, 0, 0], [1.5, 0, 0], [1.6, 0, -.2], [1.7, 0, 0], [2, 0, .01]];
  const d = waveformDifference(coarse, fine, 1.5, 1);
  assert.equal(d.maxAbsV, .2, 'an excursion existing only at a fine-grid knot must not be missed');
  assert.equal(d.finalDifferenceV, -.01); assert.equal(d.endUs, 1e6);
  assert.ok(Math.abs(waveformDifference(fine, coarse, -1.5, 1).finalDifferenceV - .01) < 1e-12);
  const linear = [[0, 0, 0], [2, 0, 2]];
  assert.ok(Math.abs(waveformDifference(linear, [[.5, 0, .5], [1, 0, 1]], 0, .75).maxAbsV) < 1e-12, 'interpolation compares equivalent ramps on different grids');
  for (const bad of [[], [[0, 0, 0]], [[0, 0, 0], [0, 0, 1]], [[1, 0, 0], [0, 0, 1]], [[0, 0, 0], [2, 0, NaN]]]) assert.throws(() => waveformDifference(bad, linear, 0, 0));
  assert.throws(() => waveformDifference(linear, [[3, 0, 0], [4, 0, 0]], 0, 0));
  assert.throws(() => waveformDifference(linear, linear, Infinity, 0));
});
