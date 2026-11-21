import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaults, ranges } from '../src/models.ts';
import { acquisitionResponse, foldFrequency, fullScaleSinePower, gainDb, holdGain, samplingSpectrum, samplingSpectrumCsv, spectrumLengths, windowedSpectrum } from '../src/samplingSpectrum.ts';
const near = (a: number, b: number, tolerance = 1e-10) => assert.ok(Math.abs(a - b) <= tolerance, `${a} != ${b}`);

test('Aliases preserve cosine sample values across Nyquist zones and boundaries', () => {
  for (const f of [0, 1, 30, 50, 70, 100, 150, 199, 200, 900]) {
    const alias = foldFrequency(f, 100);
    assert.ok(alias >= 0 && alias <= 50);
    for (let i = 0; i < 100; i++) near(Math.cos(2 * Math.PI * f * i / 100), Math.cos(2 * Math.PI * alias * i / 100), 2e-12);
  }
  near(foldFrequency(70, 100), 30);
  assert.deepEqual(samplingSpectrum({ ...defaults.sampling, fin: 70 }).acquired, samplingSpectrum({ ...defaults.sampling, fin: 30 }).acquired);
});

test('Single-sided FFT agrees with an independent DFT including DC / Nyquist weighting', () => {
  const values = Array.from({ length: 16 }, (_, i) => .5 + .21 * Math.cos(2 * Math.PI * 3 * i / 16) + .13 * (-1) ** i);
  for (const window of ['rect', 'hann'] as const) {
    const m = windowedSpectrum(values, window), n = values.length;
    const weights = values.map((_, i) => window === 'rect' ? 1 : .5 - .5 * Math.cos(2 * Math.PI * i / n));
    const cg = weights.reduce((a, b) => a + b) / n;
    for (let k = 0; k <= n / 2; k++) {
      let re = 0, im = 0;
      values.forEach((v, i) => { re += (v - .5) * weights[i] * Math.cos(2 * Math.PI * k * i / n); im -= (v - .5) * weights[i] * Math.sin(2 * Math.PI * k * i / n); });
      near(m.powers[k], (re ** 2 + im ** 2) / (n ** 2 * cg ** 2) * (k === 0 || k === n / 2 ? 1 : 2));
    }
    const weightedMeanSquare = values.reduce((sum, v, i) => sum + ((v - m.mean) * weights[i]) ** 2, 0) / weights.reduce((sum, v) => sum + v ** 2, 0);
    near(m.powers.reduce((a, b) => a + b) / m.enbw, weightedMeanSquare);
  }
  const rect = windowedSpectrum(values, 'rect');
  near(rect.powers[3], .21 ** 2 / 2); near(rect.powers[8], .13 ** 2);
});

test('Rectangular and periodic Hann windows correct coherent tone amplitude and ENBW', () => {
  for (const n of spectrumLengths) {
    const values = Array.from({ length: n }, (_, i) => .5 + .45 * Math.cos(2 * Math.PI * 17 * i / n));
    for (const window of ['rect', 'hann'] as const) {
      const m = windowedSpectrum(values, window);
      near(m.coherentGain, window === 'rect' ? 1 : .5);
      near(m.enbw, window === 'rect' ? 1 : 1.5);
      near(m.powers[17], .45 ** 2 / 2);
      near(m.rms, .45 / Math.sqrt(2));
    }
  }
  near(fullScaleSinePower, .125);
});

test('Hann reduces distant noncoherent leakage while broadening coherent main lobe', () => {
  const p = { ...defaults.sampling, fin: 17, fs: 100 };
  const r = samplingSpectrum(p, 1024, 'rect', 'half-bin'), h = samplingSpectrum(p, 1024, 'hann', 'half-bin');
  const distantPower = (m: typeof r) => m.ideal.powers.reduce((sum, power, k) => sum + (Math.abs(k - m.cycles) > 8 ? power : 0), 0);
  assert.ok(distantPower(h) < distantPower(r) / 1000);
  const rc = samplingSpectrum(p, 1024, 'rect', 'coherent'), hc = samplingSpectrum(p, 1024, 'hann', 'coherent');
  const bin = Math.round(rc.cycles);
  near(rc.ideal.powers[bin - 1], 0); near(hc.ideal.powers[bin - 1], hc.ideal.powers[bin] / 4);
  assert.equal(r.coherent, false); assert.equal(rc.coherent, true);
});

test('RC FFT amplitude and phase agree with the recurrence and independent closed form', () => {
  const m = samplingSpectrum({ ...defaults.sampling, fs: 100, fin: 12.5, ron: 20, cap: 1000, duty: 5 }, 1024, 'rect');
  const omega = 2 * Math.PI * m.alias / 100, alpha = m.alpha;
  const expectedGain = (1 - alpha) / Math.sqrt(1 + alpha ** 2 - 2 * alpha * Math.cos(omega));
  near(m.actual.powers[128] / m.ideal.powers[128], expectedGain ** 2);
  let re = 0, im = 0;
  m.acquired.forEach((v, i) => { re += v * Math.cos(omega * i); im -= v * Math.sin(omega * i); });
  near(Math.atan2(im, re), m.response.phase);
  for (let i = 1; i < m.n; i++) near(m.acquired[i], alpha * m.acquired[i - 1] + (1 - alpha) * m.input[i]);
  const settled = samplingSpectrum({ ...defaults.sampling, ron: .1, cap: 1 });
  near(settled.response.gain, 1); near(acquisitionResponse(alpha, 0).gain, 1);
});

test('DC removal and Nyquist power handle degenerate inputs without inventing an AC peak', () => {
  const dc = samplingSpectrum({ ...defaults.sampling, fin: 100 }, 1024, 'rect');
  assert.equal(dc.atDc, true); assert.ok(dc.actual.powers.slice(1).every(p => p < 1e-25));
  const ny = samplingSpectrum({ ...defaults.sampling, fin: 50, ron: .1, cap: 1 }, 1024, 'rect');
  assert.equal(ny.atNyquist, true); near(ny.ideal.powers[512], .45 ** 2);
  near(holdGain(0), 1); near(holdGain(.5), 2 / Math.PI); near(holdGain(1), 0);
  near(gainDb(holdGain(.5)), -3.9223975406, 1e-9);
});

test('White kT/C reference has correct bandwidth, window and N scaling without adding noise', () => {
  const p = defaults.sampling, r = samplingSpectrum(p, 256, 'rect'), long = samplingSpectrum(p, 1024, 'rect'), h = samplingSpectrum(p, 256, 'hann');
  near(r.noiseBinPower / long.noiseBinPower, 4);
  near(r.noiseBinDbfs - long.noiseBinDbfs, 10 * Math.log10(4));
  near(h.noiseBinPower / r.noiseBinPower, 1.5);
  near(r.noiseDensity * p.fs * 1000 / 2, r.noise ** 2, 1e-20);
  near(samplingSpectrum({ ...p, cap: 4 * p.cap }).noise ** 2, r.noise ** 2 / 4, 1e-20);
  assert.deepEqual(r.acquired, samplingSpectrum(p, 256, 'rect').acquired);
});

test('Controls preserve course parameters, keep test tones in range and export reproducible metadata', () => {
  const p = { ...defaults.sampling }, before = { ...p };
  for (const n of spectrumLengths) for (const fin of [1, 900]) for (const fs of [10, 1000]) for (const tone of ['follow', 'coherent', 'half-bin'] as const) {
    const m = samplingSpectrum({ ...p, fs, fin }, n, 'hann', tone);
    assert.ok(m.frequency >= 1 && m.frequency <= 900);
    if (tone !== 'follow') assert.equal(m.coherent, tone === 'coherent');
  }
  const m = samplingSpectrum(p), csv = samplingSpectrumCsv(p, m);
  assert.deepEqual(p, before); assert.ok(csv.includes('# course_fin_kHz,70\n'));
  near(Number(csv.split('\n').find(row => row.startsWith('# ENBW_bins,'))!.split(',')[1]), 1.5);
  assert.ok(csv.includes('frequency_kHz,ideal_CG_corrected_V2')); assert.equal(csv.split('\n').filter(row => !row.startsWith('#')).length, 514);
  const rows = csv.split('\n').filter(row => !row.startsWith('#')).slice(1).map(row => row.split(','));
  assert.equal(rows[0].at(-1), ''); assert.equal(rows[1].at(-1), '');
  near(Number(rows[512].at(-1)), m.noiseBinPower / 2, 1e-25);
  for (const n of [0, 255, 8192]) assert.throws(() => samplingSpectrum(p, n));
  assert.throws(() => windowedSpectrum([1, NaN], 'rect'));
});

test('Parameter corner combinations produce finite spectra and stable gains', () => {
  const keys = ['fs', 'fin', 'ron', 'cap', 'duty'];
  for (let mask = 0; mask < 32; mask++) {
    const p = { ...defaults.sampling };
    keys.forEach((key, i) => { p[key] = ranges.sampling[key][mask & (1 << i) ? 1 : 0]; });
    const m = samplingSpectrum(p, 256);
    assert.ok(m.response.gain > 0 && m.response.gain <= 1 + 1e-10);
    for (const point of [...m.actualPoints, ...m.idealPoints]) assert.ok(Number.isFinite(point.x) && Number.isFinite(point.y));
    for (const point of m.responsePoints) assert.ok(Object.values(point).every(Number.isFinite));
  }
});
