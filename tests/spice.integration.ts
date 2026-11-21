import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findSpice, simulate } from '../server/spice.ts';
import { defaults, mosModel, opampModel } from '../src/models.ts';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { makeOpampMosNetlist, opampMosDevices } from '../src/opampMos.ts';
import { sampleParameters } from '../src/extraModels.ts';
import { loopMetrics } from '../src/spiceAnalysis.ts';
import { defaultMosDesign, mosPresets } from '../src/mosDesign.ts';
import { defaultMosStimulus } from '../src/mosStimulus.ts';
import { simulateCmfb } from '../server/cmfbSpice.ts';
import { cmfbDefaults } from '../src/cmfb.ts';

test('SC-CMFB real switches reproduce charge sensing polarity and explicit post-share injection', async () => {
  const engine = await findSpice(); assert.ok(engine);
  for (const [change, first] of [[{}, .7], [{ cmStepMv: -150 }, .6], [{ chargeFc: 5 }, .70125]] as const) {
    const r = await simulateCmfb({ ...cmfbDefaults, ...change }, engine);
    assert.equal(r.samples.length, 32);
    assert.ok(Math.abs(r.samples[0].fb - first) < 1e-6);
    assert.ok(r.maxChargeErrorMv < .002, 'fully settled switch circuit agrees within 2 uV');
    assert.ok(r.maxRefinementMv < .001);
    assert.ok(r.log.includes('1000 steps/cycle stdout') && r.log.includes('2000 steps/cycle stdout'));
  }
});
test('SC-CMFB real capacitor imbalance converts differential excitation into bias ripple', async () => {
  const engine = await findSpice(); assert.ok(engine);
  const balanced = await simulateCmfb({ ...cmfbDefaults, cmStepMv: 0 }, engine);
  const imbalanced = await simulateCmfb({ ...cmfbDefaults, cmStepMv: 0, mismatchPct: 5 }, engine);
  assert.ok(Math.abs(balanced.samples[0].fb - .65) < 1e-6);
  assert.ok(Math.abs(imbalanced.samples[0].fb - (.65 + .05 * .2 / 3)) < 1e-6);
  assert.ok(imbalanced.maxChargeErrorMv < .002);
  assert.ok(Math.max(...imbalanced.samples.slice(24).map(s => s.fb)) - Math.min(...imbalanced.samples.slice(24).map(s => s.fb)) > .005);
});
test('SC-CMFB finite Ron error remains visible while the numerical mesh converges', async () => {
  const engine = await findSpice(); assert.ok(engine);
  const r = await simulateCmfb({ ...cmfbDefaults, ronOhm: 100000, fsKHz: 5000, csPf: 5, holdPf: .2 }, engine);
  assert.ok(r.maxChargeErrorMv > 1, 'insufficient phase settling must not be silently replaced by the ideal recurrence');
  assert.ok(r.maxRefinementMv < .001, 'physical-model discrepancy is distinct from numerical sensitivity');
  assert.ok(r.waveform.every(row => row.length === 6 && row.every(Number.isFinite)));
});

test('Real MOS large-signal edges preserve polarity, DC/AC conditions and capacitor charge', async () => {
  const engine = await findSpice(); assert.ok(engine);
  for (const mode of [0, 1]) {
    const small = await simulate('opamp', { ...defaults.opamp, mode }, engine, 'opamp-mos');
    for (const stimulus of [{ ...defaultMosStimulus, stepMv: 500 }, { ...defaultMosStimulus, stepMv: -500 }, { ...defaultMosStimulus, stepMv: 500, riseNs: 1000 }, { baselineV: 1.45, stepMv: 250, riseNs: 1000 }]) {
      const r = await simulate('opamp', { ...defaults.opamp, mode }, engine, 'opamp-mos', defaultMosDesign, stimulus);
      assert.deepEqual(r.stimulus, stimulus);
      assert.ok(Math.abs(r.transient[0][1] - stimulus.baselineV) < 1e-10);
      assert.ok(Math.abs(r.transient.at(-1)![1] - stimulus.baselineV - stimulus.stepMv / 1000) < 1e-10);
      assert.ok(r.step!.finalConfirmed && Math.abs(r.step!.deltaV - stimulus.stepMv / 1000) < 1e-4);
      assert.ok(r.largeSignal!.edge.averageVus! > 0 && r.convergence!.fineLargeSignal!.edge.averageVus! > 0);
      assert.ok(r.currents!.every(row => row.length === 3 && row.every(Number.isFinite)));
      for (const m of [r.largeSignal!, r.convergence!.fineLargeSignal!]) {
        for (const key of ['cc', 'cl'] as const) {
          assert.ok(m[key].peakAbsA > 1e-7);
          assert.equal(Math.sign(m[key].chargeC), Math.sign(stimulus.stepMv));
          assert.ok(m[key].chargeErrorC < Math.abs(m[key].voltageChargeC) * .003 + 1e-17, 'actual saved capacitor current integrates to C times terminal voltage change');
        }
      }
      if (stimulus.baselineV === defaultMosStimulus.baselineV) { assert.deepEqual(r.ac, small.ac, 'amplitude and edge time do not change the AC operating point'); assert.equal(r.op.vout, small.op.vout); }
      else assert.ok(Math.abs(r.op.vout - small.op.vout) > .1, 'input baseline changes actual DC bias');
      if (stimulus.riseNs === 1000) assert.ok(r.largeSignal!.edge.averageVus! < Math.abs(stimulus.stepMv) / 1000 * 1.05, 'a slow input edge limits measured output slope');
    }
  }
});

test('MOS workbench presets and custom biases change the actual circuit and expose internal nodes', async () => {
  const engine = await findSpice(); assert.ok(engine);
  const results = [];
  for (const preset of mosPresets) {
    for (const mode of [0, 1]) {
      const p = { ...defaults.opamp, cc: preset.cc, cl: preset.cl, mode };
      const r = await simulate('opamp', p, engine, 'opamp-mos', preset.design);
      assert.deepEqual(r.design, preset.design);
      assert.ok(r.transient.every(row => row.length === (mode ? 6 : 5) && row.every(Number.isFinite)));
      assert.ok(Math.abs(r.transient[0][3] - r.op.v1) < 1e-8);
      assert.ok(Math.abs(r.transient[0][4] - r.op.tail) < 1e-8);
      if (mode) assert.ok(Math.abs(r.transient[0][5] - r.op.vb) < 1e-8);
      assert.ok(r.linear && r.linear.maxGainErrorDb < 1e-5 && r.linear.maxPhaseErrorDeg < 1e-5, 'custom geometry still independently matches extracted AC');
      results.push(r);
    }
  }
  assert.ok(Math.abs(results[4].op.idd / results[0].op.idd - .5) < .001, 'halving all widths halves DC current');
  assert.ok(results[7].devices!.find(m => m.id === 'M8')!.gm > results[1].devices!.find(m => m.id === 'M8')!.gm * 1.2, 'buffer control changes actual gm');
  const changed = await simulate('opamp', defaults.opamp, engine, 'opamp-mos', { ...defaultMosDesign, vbp: 2.7, length: 1.2 });
  assert.ok(Math.abs(changed.op.idd - results[0].op.idd) > 1e-6, 'bias and channel length change current');
  assert.ok(changed.netlist.includes('L=1.2u') && changed.netlist.includes('VBP vbp 0 2.7'));
  const cutoff = await simulate('opamp', { ...defaults.opamp, cc: 4, cl: 4 }, engine, 'opamp-mos', { ...defaultMosDesign, vbp: 3.1 });
  assert.ok(cutoff.devices!.filter(m => ['M5', 'M7'].includes(m.id)).every(m => m.region === '截止'), 'allowed voltage range still exposes invalid operating regions');
  assert.equal(cutoff.step!.finalConfirmed, false, 'a nonsettled cutoff circuit cannot certify ADC precision');
});

test('Online MOS opamp runner returns both compensation circuits, actual bias, return gain and steps', async () => {
  const engine = await findSpice(); assert.ok(engine);
  const baseline = [];
  for (const mode of [0, 1]) {
    const result = await simulate('opamp', { ...defaults.opamp, mode }, engine, 'opamp-mos');
    assert.equal(result.circuit, 'opamp-mos');
    assert.equal(result.devices?.length, mode ? 10 : 7);
    assert.deepEqual(result.nodes?.names, ['nmir']);
    assert.equal(result.nodes?.rows.length, result.transient.length);
    assert.ok(result.nodes!.rows.every((r, i) => r.length === 2 && r.every(Number.isFinite) && r[0] === result.transient[i][0]));
    assert.ok(result.nodes!.rows[0][1] > .45 && result.nodes!.rows[0][1] < 1);
    assert.ok(result.devices?.every(m => m.region === '饱和' && m.margin > .02 && m.gm > 0 && m.current > 5e-6));
    assert.ok(Math.abs(result.op.vout - 1.65) < .005);
    assert.ok(Math.abs(result.op.idd - result.devices!.filter(m => ['M5', 'M7', 'M10'].includes(m.id)).reduce((sum, m) => sum + m.current, 0)) < 1e-9);
    assert.ok(result.ac.length > 500 && result.ac.every(row => row.length === 5 && row.every(Number.isFinite)));
    assert.ok(result.ac[0][1] > 80 && Math.abs(result.ac[0][2]) < 1);
    assert.ok(Math.abs(result.ac[0][3]) < .01 && Math.abs(result.ac[0][4]) < .1);
    const metrics = loopMetrics(result.ac); assert.ok(metrics && metrics.pm > 0 && metrics.pm < 100);
    assert.ok(Math.abs(result.transient.at(-1)![2] - result.transient[0][2] - .01) < 1e-4);
    assert.match(result.log, /@m1\[gm\]/i);
    assert.ok(result.linear && result.linear.maxGainErrorDb < 1e-5 && result.linear.maxPhaseErrorDeg < 1e-5, 'operating-point network reproduces independent MOS AC');
    assert.equal(result.linear.poles.length, mode ? 5 : 4);
    assert.ok(result.linear.poles.every(p => p.re < 0) && result.linear.poleResidual < 1e-8, 'closed poles pass original G/C determinant check');
    assert.ok(result.devices!.every(m => m.cgs > 0 && m.cgd >= 0));
    assert.ok(result.step?.finalConfirmed && result.step.envelope.length > 10);
    assert.ok(result.convergence && result.convergence.peakDeltaPct < 1 && result.convergence.finalDeltaV < 1e-6);
    assert.ok(result.convergence.fineStep.finalConfirmed && result.convergence.fineStep.envelope.at(-1)![0] > 19.99);
    assert.match(result.log, /减半步长验证/);
    if (mode) {
      assert.ok(Math.abs(result.devices!.find(m => m.id === 'M8')!.current - result.devices!.find(m => m.id === 'M9')!.current) < 1e-9);
      assert.ok(result.op.vb > .15);
      const changedMacroGm = await simulate('opamp', { ...defaults.opamp, mode, gmb: .005 }, engine, 'opamp-mos');
      assert.deepEqual(changedMacroGm.ac, result.ac, 'unconnected macro gmB cannot change MOS data');
    }
    baseline.push(metrics);
    for (const [cc, cl] of [[.2, 1], [.2, 50], [12, 1], [12, 50]]) {
      const edge = await simulate('opamp', { ...defaults.opamp, mode, cc, cl }, engine, 'opamp-mos');
      assert.ok(edge.ac.every(row => row.every(Number.isFinite)) && edge.transient.every(row => row.every(Number.isFinite)));
      assert.ok(edge.linear && edge.linear.maxGainErrorDb < 1e-5 && edge.linear.maxPhaseErrorDeg < 1e-5, 'extracted AC also agrees at parameter boundaries');
      assert.equal(edge.linear.poles.length, mode ? 5 : 4);
      assert.ok(edge.linear.poleResidual < 1e-8);
    }
  }
  assert.ok(Math.abs(baseline[0].unity - baseline[1].unity) > 1e6, 'MOS compensation actually changes loop response');
});
test('Passive RC AC and step match independent ngspice across time-constant extremes', async () => {
  const engine = await findSpice(); assert.ok(engine);
  for (const p of [defaults.intro, { ...defaults.intro, r: .1, c: 10, amplitude: .4, measure: .1 }, { ...defaults.intro, r: 30, c: 2000, amplitude: .7, measure: 100 }]) {
    const r = await simulate('intro', p, engine), tau = p.r * p.c * 1e-9;
    for (const row of r.ac) {
      const ratio = 2 * Math.PI * row[0] * tau;
      assert.ok(Math.abs(row[1] + 10 * Math.log10(1 + ratio * ratio)) < 2e-5);
      assert.ok(Math.abs(row[2] + Math.atan(ratio) * 180 / Math.PI) < 2e-5);
    }
    for (const row of r.transient) {
      const theory = p.amplitude * -Math.expm1(-Math.max(0, row[0] - 1.0005e-9) / tau);
      assert.ok(Math.abs(row[2] - theory) < .0002, 'RC step discrepancy');
    }
  }
});
test('Ideal sampling switch independently validates acquire and hold, including fast RC', async () => {
  const engine = await findSpice(); assert.ok(engine);
  for (const p of [defaults.sampling, { ...defaults.sampling, ron: .1, cap: 1, duty: 90 }, { ...defaults.sampling, ron: 20, cap: 1000, duty: 5 }]) {
    const r = await simulate('sampling', p, engine), a = sampleParameters(p);
    assert.ok(r.transient.length > 100);
    for (const row of r.transient) {
      const elapsed = Math.min(a.acq, Math.max(0, row[0] * 1e6 - .0010005));
      const theory = -Math.expm1(-elapsed / a.tau);
      assert.ok(Math.abs(row[2] - theory) < .0001, 'switch step discrepancy ' + Math.abs(row[2] - theory));
    }
    const last = r.transient.at(-1)!;
    assert.ok(last[0] * 1e6 > a.acq);
    assert.ok(Math.abs(last[2] - (1 - a.alpha)) < .0001);
  }
});
test('Real SPICE validates long-channel model across all working regions', async () => {
  const engine = await findSpice(); assert.ok(engine, 'SPICE integration requires installed ngspice');
  for (const vgs of [.2, .65, 1.2]) {
    const p = { ...defaults.mos, vgs }, m = mosModel(p), r = await simulate('mos', p, engine);
    assert.match(r.log, /\[stdout\][\s\S]*v\(out\)/i);
    assert.match(r.log, /\[stderr\]/);
    assert.ok(Math.abs(r.op.vd - m.vd) < 1e-5);
    assert.ok(Math.abs(r.op.id - m.id) < 1e-9);
    if (vgs > .45) assert.ok(Math.abs(10 ** (r.ac[0][1] / 20) - Math.abs(m.gain)) < 1e-4);
    assert.ok(r.transient.length > 100);
  }
});

test('MOS compensation references establish saturated bias and the correct feedback polarity', async () => {
  const engine = await findSpice(); assert.ok(engine, 'MOS reference verification requires real ngspice');
  const runtime = path.resolve(import.meta.dirname, '../.runtime');
  await mkdir(runtime, { recursive: true });
  const run = promisify(execFile);
  for (const mode of [0, 1]) {
    const dir = await mkdtemp(path.join(runtime, 'mos-reference-'));
    try {
      await writeFile(path.join(dir, 'reference.cir'), makeOpampMosNetlist({ ...defaults.opamp, mode }));
      const { stdout } = await run(engine, ['-b', 'reference.cir'], { cwd: dir, timeout: 15000, windowsHide: true, maxBuffer: 1024 * 1024 });
      const value = (name: string) => {
        const row = stdout.split(/\r?\n/).find(line => line.toLowerCase().startsWith(name.toLowerCase() + ' ='));
        assert.ok(row, `missing operating point: ${name}`);
        const result = Number(row.split('=')[1]); assert.ok(Number.isFinite(result)); return result;
      };
      const ids: Record<string, number> = {};
      for (const m of opampMosDevices(mode)) {
        const prefix = '@' + m.id.toLowerCase();
        ids[m.id] = value(prefix + '[id]');
        assert.ok(ids[m.id] > 5e-6, `${m.id} must be conducting`);
        assert.ok(Math.abs(value(prefix + '[vgs]')) > .45, `${m.id} above threshold`);
        assert.ok(Math.abs(value(prefix + '[vds]')) > Math.abs(value(prefix + '[vdsat]')) + .02, `${m.id} saturation headroom`);
      }
      assert.ok(Math.abs(value('v(vout)') - 1.65) < .005, 'unity follower bias near input common mode');
      if (mode === 1) {
        assert.ok(value('v(vb)') > .15, 'buffer input is not DC ground');
        assert.ok(Math.abs(ids.M8 - ids.M9) < 1e-9, 'common-gate bias KCL');
        assert.ok(Math.abs(ids.M2 + ids.M10 - ids.M4 - ids.M8) < 1e-9, 'first-stage bias KCL');
      }
      const rows = (data: string) => data.split(/\r?\n/).map(line => line.trim().split(/\s+/).map(Number)).filter(row => row.length >= 3 && row.every(Number.isFinite));
      const ac = rows(await readFile(path.join(dir, 'mos-ac.dat'), 'utf8'));
      const transient = rows(await readFile(path.join(dir, 'mos-tran.dat'), 'utf8'));
      assert.ok(ac.length > 100 && transient.length > 100);
      assert.ok(Math.abs(ac[0][1]) < .01 && Math.abs(ac[0][2]) < .1, 'closed-loop DC gain and polarity');
      const delta = transient.at(-1)![2] - transient[0][2];
      assert.ok(Math.abs(delta - .01) < 1e-4, '10 mV positive input step follows and settles');
      assert.ok(transient.every(row => row[2] > 1.6 && row[2] < 1.7), 'small-step response stays near bias');
    } finally {
      const resolved = path.resolve(dir);
      if (resolved.startsWith(runtime + path.sep)) await rm(resolved, { recursive: true, force: true });
    }
  }
});
test('Both compensation topologies match independent SPICE open-loop AC and closed-loop transient', async () => {
  const engine = await findSpice(); assert.ok(engine);
  const cases = [
    { cc: .5, cl: 10, mode: 0, gmb: .5 }, { cc: 5, cl: 1, mode: 0, gmb: .5 }, { cc: 12, cl: 50, mode: 0, gmb: .5 },
    { cc: .5, cl: 10, mode: 1, gmb: .5 }, { cc: 2, cl: 50, mode: 1, gmb: .5 }, { cc: 5, cl: 1, mode: 1, gmb: .5 },
    { cc: 2, cl: 10, mode: 1, gmb: .005 }, { cc: 12, cl: 50, mode: 1, gmb: 2 },
  ];
  for (const p of cases) {
    const m = opampModel(p), r = await simulate('opamp', p, engine);
    for (const row of r.ac) {
      const v = m.response(row[0]), db = 20 * Math.log10(Math.hypot(v.re, v.im));
      assert.ok(Math.abs(row[1] - db) < 2e-4, `AC gain ${JSON.stringify(p)} @ ${row[0]}`);
      const phase = Math.atan2(v.im, v.re) * 180 / Math.PI;
      assert.ok(Math.abs(((row[2] - phase + 540) % 360) - 180) < 2e-4, 'open-loop phase agrees');
      const closed = m.response(row[0], true);
      assert.ok(Math.abs(row[3] - 20 * Math.log10(Math.hypot(closed.re, closed.im))) < 2e-4, 'closed-loop AC agrees');
    }
    let max = 0;
    for (const point of m.step.filter((_, i) => i > 0 && (i < 120 || i % 4 === 0))) {
      const t = point.x * 1e-6 + 1.0005e-6;
      const index = r.transient.findIndex(row => row[0] >= t);
      if (index < 1) continue;
      const a = r.transient[index - 1], b = r.transient[index], y = a[2] + (t - a[0]) / (b[0] - a[0]) * (b[2] - a[2]);
      max = Math.max(max, Math.abs(y - point.y));
    }
    assert.ok(max < .015, `transient deviation ${max}: ${JSON.stringify(p)}`);
    assert.ok(Math.abs(r.transient.at(-1)![2] - 1e4 / 10001) < .001);
  }
});


test('Refining real MOS timesteps reduces waveform discrepancy and preserves physical conditions and the local linear reference', async () => {
  const engine = await findSpice(); assert.ok(engine);
  const p = { ...defaults.opamp, mode: 1, cc: 4, cl: 4 }, stimulus = { baselineV: 1.45, stepMv: -250, riseNs: 10 };
  const results = [];
  for (const maxStepNs of [.5, .25, .125]) {
    const r = await simulate('opamp', p, engine, 'opamp-mos', defaultMosDesign, stimulus, { maxStepNs });
    assert.deepEqual(r.numerics, { maxStepNs }); assert.deepEqual(r.stimulus, stimulus);
    assert.equal(r.convergence!.stepNs, maxStepNs); assert.equal(r.convergence!.halfStepNs, maxStepNs / 2);
    assert.ok(r.netlist.includes(`tran ${maxStepNs}n 21u 0 ${maxStepNs}n`));
    assert.ok(r.linear!.netlist.includes(`tran ${maxStepNs}n 21u 0 ${maxStepNs}n`));
    for (const rows of [r.transient, r.linear!.transient!]) {
      assert.ok(rows.length > 8000 && rows.every(row => row.every(Number.isFinite)));
      for (let i = 1; i < rows.length && rows[i][0] <= 4e-6; i++) assert.ok(rows[i][0] - rows[i - 1][0] <= maxStepNs * 1e-9 + 1e-15, 'actual solver timesteps obey the selected maximum before display decimation');
    }
    assert.ok(r.linear!.deviation!.maxAbsV > .04 && r.linear!.deviation!.maxAbsV < .07, 'large negative step departs from the frozen-parameter prediction');
    assert.ok(Math.abs(r.linear!.deviation!.finalDifferenceV) < 1e-5);
    assert.equal(r.linear!.deviation!.endUs, 20);
    results.push(r);
  }
  for (let i = 1; i < results.length; i++) {
    assert.deepEqual(results[i].ac, results[0].ac); assert.deepEqual(results[i].op, results[0].op);
    assert.ok(results[i].convergence!.waveformDeltaV! < results[i - 1].convergence!.waveformDeltaV! * .4, 'mesh refinement decreases the measured full-waveform error on this fixture');
  }
  const small = await simulate('opamp', p, engine, 'opamp-mos', defaultMosDesign, { ...stimulus, stepMv: 1 });
  assert.ok(small.linear!.deviation!.maxAbsV < 5e-6, '1 mV local prediction agrees to within 0.5 percent of the input');
  assert.deepEqual(small.ac, results[0].ac);
});
