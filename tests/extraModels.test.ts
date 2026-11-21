import { test } from 'node:test';
import assert from 'node:assert/strict';
import katex from 'katex';
import { defaults, ranges, validateParams } from '../src/models.ts';
import type { Params } from '../src/models.ts';
import { lessonIds, isExtraLesson } from '../src/courseSchema.ts';
import { lessons, roadmap } from '../src/content.ts';
import { acquisitionChain, architectureRows, dacReference, deviceCurrent, extraChallenge, extraModel, firstOrderDelta, kBoltzmann, noiseBudget, pairCurrents, sampleParameters, temperature } from '../src/extraModels.ts';
import { validateCourseParams, validateExperiments } from '../src/storage.ts';
const near = (a: number, b: number, epsilon = 1e-9) => assert.ok(Math.abs(a - b) <= epsilon, a + ' != ' + b);

test('All fifteen units contain lessons, valid math, predictions, tasks and reference paths', () => {
  assert.equal(lessonIds.length, 15); assert.equal(roadmap.length, 15);
  lessonIds.forEach((id, i) => {
    const l = lessons[id]; assert.equal(Number(l.number), i + 1);
    assert.ok(l.theory.length >= 4 && l.tasks.length >= 3 && l.references.length >= 2);
    assert.equal(l.answers.length, 3); assert.ok(l.correct >= 0 && l.correct < 3);
    for (const t of l.theory) if (t.formula) assert.doesNotThrow(() => katex.renderToString(t.formula!, { throwOnError: true }));
    for (const ref of l.references) assert.ok(ref.url.startsWith('https://') && ref.chapter.length > 4);
  });
});
test('RC bandwidth, observed settling and AC phase agree with the same time constant', () => {
  const p = defaults.intro, m = extraModel('intro', p), doubled = extraModel('intro', { ...p, c: 2 * p.c });
  near(m.values.tau, 1); near(m.values.residual, Math.exp(-1)); near(doubled.values.fc, m.values.fc / 2);
  near(doubled.values.tau, 2 * m.values.tau);
  const response = m.views[0].series[1].points;
  near(response[0].y, 0); near(response.at(-1)!.y, 1 - Math.exp(-6));
});
test('MOS gm and gds match independent numerical derivatives in both conducting regions', () => {
  for (const vds of [.08, .9]) {
    const p: Params = { ...defaults.device, vds }, m = extraModel('device', p), h = 1e-6;
    const current = (vg: number, vd: number) => deviceCurrent(vg, vd, p.width, p.lambda);
    near(m.values.gm, (current(p.vgs + h, vds) - current(p.vgs - h, vds)) / (2 * h), 1e-10);
    near(m.values.gds, (current(p.vgs, vds + h) - current(p.vgs, vds - h)) / (2 * h), 1e-10);
  }
  near(deviceCurrent(.3, .9, 20, .04), 0);
});
test('Differential current steering conserves tail current and mirror balance is actually a root', () => {
  for (const vd of [-.7, -.1, 0, .1, .7]) {
    const [a, b] = pairCurrents(vd, 50e-6, .2); near(a + b, 50e-6, 1e-18); assert.ok(a >= 0 && b >= 0);
  }
  const p = defaults.bias, m = extraModel('bias', p), [a, b] = pairCurrents(m.values.offset, p.tail * 1e-6, p.ov);
  near(a * (1 + p.mismatch / 100) - b, 0, 1e-18);
  assert.ok(m.values.offset < 0);
  assert.ok(extraModel('bias', { ...p, vcm: .5 }).warnings.length > 0);
});
test('Noise integration and cubic harmonic powers follow analytic identities', () => {
  const p: Params = { ...defaults.noise, corner: 0 }, a = noiseBudget(p);
  near(a.inputRms, p.en * 1e-9 * Math.sqrt(p.bw * 1000 - 10), 1e-15);
  const b = noiseBudget({ ...p, gain: 2 * p.gain }), c = noiseBudget({ ...p, amplitude: 2 * p.amplitude });
  near(b.sndr, a.sndr); near(b.thd, a.thd); near(b.outputRms, a.outputRms * 2, 1e-15);
  near(c.third, a.third * 8, 1e-15);
});
test('Alias candidates agree at sample instants and sampling obeys RC / kT-C scaling', () => {
  const p = defaults.sampling, a = sampleParameters(p);
  near(a.alias, 30);
  for (let n = 0; n < 30; n++) near(Math.cos(2 * Math.PI * n * p.fin / p.fs), Math.cos(2 * Math.PI * n * a.alias / p.fs), 1e-12);
  const b = sampleParameters({ ...p, cap: 4 * p.cap });
  near(b.noise, a.noise / 2, 1e-15); near(b.tau, a.tau * 4);
  near(a.noise ** 2, kBoltzmann * temperature / (p.cap * 1e-12), 1e-22);
  near(a.errorLsb, 2 ** p.bits * Math.exp(-a.acq / a.tau));
});
test('Comparator distinguishes metastability, wrong-polarity decisions and reference recovery', () => {
  const p = defaults.comparator;
  const meta = extraModel('comparator', { ...p, vdiff: 1, offset: -1, deadline: 40 });
  assert.equal(meta.values.delay, Infinity); assert.equal(meta.metrics[2][1], '未决');
  const wrong = extraModel('comparator', { ...p, vdiff: .2, offset: -3, tau: .1, deadline: 10 });
  assert.equal(wrong.metrics[2][1], '0'); assert.equal(wrong.values.correct, 0);
  const good = extraModel('comparator', { ...p, vdiff: 2, offset: 0, tau: 1, deadline: 8 });
  assert.equal(good.values.correct, 1);
  near(good.values.droop, (p.charge / p.cref) * Math.exp(-8 / (p.rref * p.cref * .001)));
});
test('DAC ideal endpoints, DNL / INL, reproducible mismatch and local trim are consistent', () => {
  const p = defaults.dac, ideal = dacReference({ ...p, mismatch: 0 });
  for (let code = 0; code < 256; code++) { near(ideal.outputs[code], code / 256); near(ideal.inl[code], 0, 3e-14); }
  near(ideal.maxDnl, 0, 3e-14);
  const actual = dacReference(p), same = dacReference(p), trimmed = dacReference({ ...p, trim: .5 });
  assert.deepEqual(actual, same); near(actual.inl[255], 0);
  assert.notEqual(actual.weights[0], trimmed.weights[0]); assert.deepEqual(actual.weights.slice(1), trimmed.weights.slice(1));
  assert.equal(actual.dnl.length, 255); assert.equal(actual.inl.length, 256);
});
test('Architecture counts, throughput, latency and odd pipeline resolution follow stated clock assumptions', () => {
  const rows = architectureRows(defaults.architectures);
  assert.equal(rows[0].comparators, 4095); assert.equal(rows[1].comparators, 1); assert.equal(rows[2].comparators, 18);
  near(rows[1].latency, 1.4); near(rows[1].capacity, 10000 / 14); near(rows[2].latency, .6); near(rows[2].capacity, 10000);
  assert.equal(architectureRows({ ...defaults.architectures, bits: 11 })[2].comparators, 16);
  assert.equal(rows[0].pass, false); assert.equal(rows[1].pass, true);
});
test('Actual first-order delta-sigma loop is causal, binary and preserves low-level DC', () => {
  const d = firstOrderDelta(0, .25, 32);
  assert.ok(d.output.every(v => v === 1 || v === -1)); near(d.mean, .25, 1 / 8192);
  for (let i = 1; i < d.state.length; i++) near(d.state[i] - d.state[i - 1], d.input[i] - d.output[i - 1], 1e-12);
  assert.ok(d.state.every(v => Math.abs(v) < 2));
});
test('NTF integrated noise approaches OSR^-3 while unshaped variance follows OSR^-1', () => {
  const a = firstOrderDelta(.5, 0, 32), b = firstOrderDelta(.5, 0, 64);
  near(a.white / b.white, 2); near(a.shaped / b.shaped, 8, .004);
  const gain = 10 * Math.log10(a.shaped / b.shaped); near(gain, 9.03, .01);
  near(b.reduction - a.reduction, 6.02, .01);
  assert.ok(a.sndr > 20 && b.sndr > 20);
});
test('Acquisition budget counts kT/C once, separates deterministic settling and matches FFT noise trend', () => {
  const p: Params = { ...defaults.delta, source: 1 }, a = acquisitionChain(p), b = acquisitionChain({ ...p, frontnoise: 1 });
  near(a.rms ** 2, a.sources.reduce((sum, v) => sum + v * v, 0), 1e-20);
  near(a.errorLsb, Math.exp(-p.acq / (p.source * p.cap * .001)) * 4096);
  assert.ok(b.sndr > a.sndr + 5); assert.ok(b.enob > a.enob);
  assert.deepEqual(a.output, acquisitionChain(p).output);
});
test('All extra-lesson challenges have feasible designs', () => {
  const solutions = {
    intro: { r: 1, measure: 1 }, device: { vgs: .6, width: 20 }, bias: { mismatch: 0 }, folded: {},
    noise: { en: 2, cubic: 0 }, sampling: { fin: 10, ron: 1 },
    comparator: { vdiff: 2, offset: 0, tau: 1, deadline: 8 }, dac: { mismatch: .2 },
    architectures: { arch: 1 }, delta: { osr: 64, source: 1, frontnoise: 50 },
  };
  for (const id of lessonIds.filter(isExtraLesson)) {
    const p = validateParams(id, { ...defaults[id], ...solutions[id] });
    assert.ok(extraChallenge(id, p).pass, id);
  }
});
test('All new parameter extrema produce finite plot data and protect integer parameters', () => {
  for (const id of lessonIds.filter(isExtraLesson)) {
    const schema = ranges[id];
    for (const edge of [0, 1]) {
      const p = validateParams(id, Object.fromEntries(Object.entries(schema).map(([key, r]) => [key, r[edge]])));
      const m = extraModel(id, p);
      assert.ok(m.views.length >= 2 && m.metrics.length === 4);
      for (const view of m.views) for (const s of view.series) for (const point of s.points) assert.ok(Number.isFinite(point.x) && Number.isFinite(point.y), id + ':' + view.id);
    }
  }
  for (const [id, p] of [['dac', { code: 2.5 }], ['sampling', { bits: 12.5 }], ['architectures', { arch: .5 }], ['delta', { osr: 12.5 }]] as const) assert.throws(() => validateParams(id, p));
});
test('Course expansion preserves original parameters and isolates corrupted unit storage', () => {
  const old = { mos: { ...defaults.mos, vgs: .7 }, opamp: { cc: 3.6, cl: 4, mode: 1, gmb: .5 }, sar: { ...defaults.sar, vin: .4 } };
  const p = validateCourseParams(old); assert.equal(Object.keys(p).length, 15); assert.deepEqual(p.opamp, old.opamp); near(p.sar.vin, .4);
  const corrupt = validateCourseParams({ ...old, device: { vgs: 99 } }); assert.deepEqual(corrupt.device, defaults.device); near(corrupt.mos.vgs, .7);
  const records = lessonIds.map(id => ({ id, lesson: id, modelVersion: id === 'opamp' ? 2 : 1, params: defaults[id], at: '2026-10-10T02:00:00Z', note: 'test' }));
  assert.deepEqual(validateExperiments(JSON.parse(JSON.stringify(records))), records);
});
