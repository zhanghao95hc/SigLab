import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCmfbMotion, buildMotionDemo, motionSample, motionVariants } from '../src/motionModels.ts';
import { defaults, ranges, sarConvert, dacWeights, opampModel } from '../src/models.ts';
import type { Params } from '../src/models.ts';
import { lessonIds } from '../src/courseSchema.ts';
import { firstOrderDelta, noiseBudget, dacReference, sampleParameters } from '../src/extraModels.ts';
import { cmfbBehavior, cmfbDefaults } from '../src/cmfb.ts';
import { simulateSramBehavior } from '../src/sram.ts';

test('All lesson animation variants have finite timelines, ordered stops and renderable frames at parameter boundaries', () => {
  for (const id of lessonIds) {
    if(id==='folded')continue; // This chapter has manual schematics, not an animation player.
    const configurations = [defaults[id], ...Object.entries(ranges[id]).flatMap(([key, [low, high]]) => [{ ...defaults[id], [key]: low }, { ...defaults[id], [key]: high }])];
    for (const p of configurations) for (const variant of motionVariants[id] || [{ id: undefined }]) {
      const demo = buildMotionDemo(id, p, variant.id);
      assert.ok(Number.isFinite(demo.end) && demo.end > 0, `${id}: valid duration`);
      assert.equal(demo.stops[0].at, 0); assert.equal(demo.stops.at(-1)!.at, demo.end);
      assert.ok(demo.stops.every((v, i, a) => Number.isFinite(v.at) && (!i || v.at > a[i - 1].at)), `${id}: stops ordered`);
      for (const s of demo.traces) { assert.ok(s.points.length > 1); assert.ok(s.points.every((p, i, a) => Number.isFinite(p.x) && Number.isFinite(p.y) && (!i || p.x >= a[i - 1].x)), `${id}: ${s.label}`); }
      for (const x of [0, ...demo.stops.map(s => s.at), demo.end * .237]) {
        const frame = demo.frame(x);
        assert.ok(frame.headline && frame.blocks.length && frame.values.length);
        assert.doesNotMatch(JSON.stringify(frame), /NaN|Infinity|undefined/);
      }
    }
  }
});
test('RC animation starts continuously and reaches one time constant at 63.2 percent', () => {
  const d = buildMotionDemo('intro', defaults.intro), out = d.traces[1].points, tau = defaults.intro.r * defaults.intro.c * .001;
  assert.equal(motionSample(out, 0), 0);
  assert.ok(Math.abs(motionSample(out, tau) / defaults.intro.amplitude - .6321205588) < 1e-5);
});
test('Sampling switch closes for acquisition and holds exactly after opening; no boundary voltage jump', () => {
  const p = defaults.sampling, d = buildMotionDemo('sampling', p), a = sampleParameters(p);
  const vc = (t: number) => Number.parseFloat(d.frame(t).values.find(v => v.label === 'Vc')!.value);
  assert.equal(d.frame(0).phase, 1);
  assert.equal(d.frame(a.acq).phase, 0);
  assert.equal(vc(a.acq), vc(a.period - 1e-6));
  assert.equal(vc(a.period - 1e-6), vc(a.period));
  const step = buildMotionDemo('sampling', p, 'step');
  assert.equal(Number.parseFloat(step.frame(step.end).values.find(v => v.label === '瞬时误差')!.value), Number(a.errorLsb.toFixed(3)));
});
test('Comparator does not resolve zero effective input, and exposes a resolved reversed decision', () => {
  const zero = buildMotionDemo('comparator', { ...defaults.comparator, vdiff: 1, offset: -1, deadline: 40 });
  assert.equal(zero.frame(40).values.at(-1)!.value, '未决');
  assert.equal(motionSample(zero.traces[0].points, 40), 0);
  const wrong = buildMotionDemo('comparator', { ...defaults.comparator, vdiff: 1, offset: -2, deadline: 40 });
  assert.equal(wrong.frame(40).values.at(-1)!.value, '0');
  assert.match(wrong.frame(40).headline, /失调/);
});
test('SAR registers update after comparison, including exact fractional stop points', () => {
  for (const vin of [0, .501, .63, 1]) {
    const p: Params = { ...defaults.sar, vin }, d = buildMotionDemo('sar', p), s = sarConvert(vin, p.offset / 1000, dacWeights(p.mismatch));
    for (let i = 0; i < 8; i++) {
      assert.equal(d.frame(i).resolved, i);
      const after = d.frame(i + .6);
      assert.equal(after.resolved, i + 1);
      assert.equal(after.values.at(-1)!.value, s.steps[i].code.toString(2).padStart(8, '0'));
    }
    assert.equal(d.frame(8).values.at(-1)!.value, s.code.toString(2).padStart(8, '0'));
  }
});
test('DAC, noise and both compensation traces reach the existing chapter-model results', () => {
  const p = defaults.dac, dac = buildMotionDemo('dac', p), v = Number.parseFloat(dac.frame(8).values[2].value);
  assert.ok(Math.abs(v - dacReference(p).outputs[p.code]) < .000006);
  const n = buildMotionDemo('noise', defaults.noise);
  assert.ok(Math.abs(motionSample(n.traces[0].points, n.end) - noiseBudget(defaults.noise).inputRms * 1e6) < 1e-10);
  const op = buildMotionDemo('opamp', defaults.opamp, 'long');
  for (const mode of [0, 1]) assert.equal(motionSample(op.traces[mode].points, 50), opampModel({ ...defaults.opamp, mode }).step.at(-1)!.y);
});
test('Delta-sigma observation preserves the startup feedback and each discrete recurrence', () => {
  const p = defaults.delta, d = firstOrderDelta(p.amplitude, p.dc, p.osr), motion = buildMotionDemo('delta', p);
  assert.equal(Math.abs(d.initialFeedback), 1);
  for (let i = 1; i < 64; i++) assert.ok(Math.abs(d.state[i] - d.state[i - 1] - d.input[i] + d.output[i - 1]) < 1e-12);
  assert.equal(Number.parseFloat(motion.frame(0).values[2].value), d.initialFeedback);
  assert.equal(motion.frame(p.osr - .001).values[3].value, '尚未满一块');
  assert.equal(Number.parseFloat(motion.frame(p.osr).values[3].value), Number(d.decimated[0].toFixed(3)));
});
test('SRAM playback follows final read/write/hold nodes and reports unsuccessful write honestly', () => {
  for (const mode of [0, 1, 2]) {
    const p = { ...defaults.sram, mode }, d = buildMotionDemo('sram', p), sim = simulateSramBehavior(p), last = sim.rows.at(-1)!;
    assert.equal(Number.parseFloat(d.frame(d.end).values[0].value), Number(last[1].toFixed(3)));
    assert.equal(d.frame(d.end).phase, 0);
  }
  const weak = buildMotionDemo('sram', { ...defaults.sram, initial: 1, data: 0, mode: 2, pg: .3, pu: 3, pulse: .2 });
  assert.match(weak.frame(weak.end).detail, /未成功/);
});
test('CMFB uses nonoverlapping phases and holds behavior states until each full-cycle update', () => {
  const d = buildCmfbMotion(cmfbDefaults), rows = cmfbBehavior(cmfbDefaults);
  assert.equal(d.frame(0).phase, 0); assert.equal(d.frame(.1).phase, 1); assert.equal(d.frame(.5).phase, 0); assert.equal(d.frame(.6).phase, 2); assert.equal(d.frame(.99).phase, 0);
  assert.equal(d.frame(.99).values[1].value, d.frame(0).values[1].value);
  assert.equal(Number.parseFloat(d.frame(1).values[1].value), Number(rows[1].fb.toFixed(3)));
  assert.equal(Number.parseFloat(d.frame(32).values[0].value), Number(rows[32].vcm.toFixed(3)));
});
test('Digital controller sends only one clock of WE and withdraws it at the end; blocking gates stay unchanged', () => {
  const d = buildMotionDemo('digital', { ...defaults.digital, motionVin: .63 }, 'controller');
  assert.equal(d.frame(18).values[3].value, '0');
  assert.equal(d.frame(19).values[3].value, '1');
  assert.equal(d.frame(20).values[3].value, '0');
  assert.equal(d.frame(20).values[1].value, '10100001');
  const gate = buildMotionDemo('digital', { ...defaults.digital, gate: 1, b: 0 }, 'gate');
  assert.ok(gate.traces[1].points.every(p => p.y === defaults.digital.vdd));
});
