import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultStepFigure, principleGuides } from '../src/principleGuides.ts';
import { buildPrincipleExample, principleStairs, principleValueAt } from '../src/principleExamples.ts';
import { lessonIds } from '../src/courseSchema.ts';
import { validateParams } from '../src/models.ts';
import type { LessonId } from '../src/models.ts';
import { cmfbParameters, cmfbDefaults } from '../src/cmfb.ts';
import { digitalModel } from '../src/digital.ts';

const get = (lesson: LessonId, guide: string, figure: string, series = 0) => buildPrincipleExample(lesson, guide).figures.find(v => v.id === figure)!.series[series].points;
const near = (a: number | null, b: number, tolerance = 1e-8) => assert.ok(a !== null && Math.abs(a - b) < tolerance, `${a} differs from ${b}`);

for (const lesson of lessonIds) test(`${lesson}: all guide plots and markers have finite, valid data and isolated parameters`, () => {
  for (const guide of principleGuides[lesson]) {
    const example = buildPrincipleExample(lesson, guide.id);
    assert.deepEqual(validateParams(lesson, example.params), example.params);
    assert.ok(example.conditions && example.scope && example.figures.length);
    assert.equal(new Set(example.figures.map(v => v.id)).size, example.figures.length);
    for (const v of example.figures) {
      assert.ok(v.series.length, `${guide.id}/${v.id}`);
      for (const series of v.series) {
        assert.ok(series.points.length);
        for (const [i, p] of series.points.entries()) {
          assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y), `${guide.id}/${v.id}/${i}`);
          if (i) assert.ok(p.x >= series.points[i - 1].x);
        }
      }
    }
    guide.steps.forEach((step, i) => {
      validateParams(lesson, { ...example.params, ...step.patch });
      const selected = defaultStepFigure(guide, example, i);
      assert.ok(example.figures.some(v => v.id === selected), `${lesson}/${guide.id} step ${i + 1}: missing default figure ${selected}`);
      for (const [id, mark] of Object.entries({ ...step.marks, ...example.stepMarks?.[i] })) {
        const figure = example.figures.find(v => v.id === id);
        assert.ok(figure, `${lesson}/${guide.id} step ${i + 1}: missing figure ${id}`);
        assert.ok(figure.series.some(s => principleValueAt(s.points, mark) !== null), `${id}: marker outside data`);
      }
    });
    const pristine = buildPrincipleExample(lesson, guide.id).params;
    example.params[Object.keys(example.params)[0]] += .01;
    assert.deepEqual(buildPrincipleExample(lesson, guide.id).params, pristine);
  }
});

test('Guide steps show the plot discussed, including shared markers and unmarked spectra', () => {
  const cases: [LessonId, string, number, string][] = [
    ['intro', 'rc', 4, 'error'],
    ['device', 'regions', 4, 'iv'],
    ['folded', 'cmfb-design', 4, 'loop'],
    ['noise', 'noise-distortion', 4, 'harmonics'],
    ['sampling', 'hold', 5, 'alias'],
    ['sampling', 'charge', 2, 'phases'],
    ['dac', 'weights', 4, 'dnl'],
    ['sar', 'search', 4, 'residual'],
    ['delta', 'loop', 5, 'spectrum'],
    ['sram', 'read', 3, 'bitlines'],
    ['sram', 'write', 5, 'controls'],
  ];
  for (const [lesson, id, number, expected] of cases) {
    const guide = principleGuides[lesson].find(g => g.id === id)!;
    const example = buildPrincipleExample(lesson, id);
    assert.equal(defaultStepFigure(guide, example, number - 1), expected, `${lesson}/${id} step ${number}`);
  }
});

test('A switching edge reads the new state and neither side turns into a ramp', () => {
  const values = principleStairs([{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 0 }]);
  near(principleValueAt(values, .999), 0); near(principleValueAt(values, 1), 1);
  near(principleValueAt(values, 1.999), 1); near(principleValueAt(values, 2), 0);
  near(principleValueAt([{ x: 0, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 }], 0), 1);
  assert.equal(principleValueAt(values, -1), null);
  assert.equal(principleValueAt(values, 3), null);
  assert.equal(principleValueAt([], 0), null);
});
test('RC numerical annotations distinguish 4 tau from 12-bit half-LSB settling', () => {
  const out = get('intro', 'rc', 'step', 1), error = get('intro', 'rc', 'error');
  near(principleValueAt(out, 1), 1 - 1 / Math.E);
  near(principleValueAt(out, 4), 1 - Math.exp(-4));
  near(principleValueAt(error, Math.log(8192)), 20 * Math.log10(1 / 8192));
  assert.ok(Math.exp(-4) * 4096 > 74);
});
test('Hold freezes the acquired voltage; SC preserves charge, including dead time', () => {
  const hold = get('sampling', 'hold', 'hold', 1), clocks = get('sampling', 'hold', 'clocks');
  near(principleValueAt(hold, 4), 1 - Math.exp(-4));
  near(principleValueAt(hold, 8), principleValueAt(hold, 4)!);
  near(principleValueAt(clocks, 3.99), 1); near(principleValueAt(clocks, 4), 0);
  const charge = buildPrincipleExample('sampling', 'charge'), [phi1, phi2] = charge.figures[1].series;
  for (const t of [.46, .48, .5, 1.48]) { near(principleValueAt(phi1.points, t), 0); near(principleValueAt(phi2.points, t), 0); }
  const out = charge.figures[0].series[1].points;
  near(principleValueAt(out, .8)! * 100 + 10 * .5, 0);
  near(principleValueAt(out, 1.8), -.1);
});
test('Aliased 70 and 30 kHz signals match exactly at the 100 kS/s sample instants', () => {
  const alias = buildPrincipleExample('sampling', 'hold').figures.find(v => v.id === 'alias')!;
  for (let t = 0; t <= 80; t += 10) near(principleValueAt(alias.series[0].points, t), principleValueAt(alias.series[1].points, t)!);
});
test('SC-CMFB detector update follows charge sharing and remains distinct from the closed loop', () => {
  const e = buildPrincipleExample('sampling', 'cmfb'), fb = e.figures[0].series[0].points;
  const alpha = cmfbParameters(cmfbDefaults).alpha;
  near(alpha, 1 / 3); near(principleValueAt(fb, 0), .65); near(principleValueAt(fb, 1), .7);
  near(principleValueAt(fb, 2), .65 + .15 * (1 - (1 - alpha) ** 2));
  assert.notEqual(principleValueAt(e.figures[1].series[0].points, 1), 1.05);
});
test('Comparator starts in the offset-reversed direction and reference droop decays by e', () => {
  const regeneration = get('comparator', 'regenerate', 'regeneration', 2);
  near(principleValueAt(regeneration, 1), -.003, 1e-5);
  assert.ok(principleValueAt(regeneration, 5)! > -.5);
  near(principleValueAt(regeneration, 12), -.5);
  near(principleValueAt(get('comparator', 'reference', 'reference'), 100), .5 / Math.E);
});
test('SAR example keeps 128 after a rejected 192 trial and finishes at code 161', () => {
  const e = buildPrincipleExample('sar', 'search'), [vin, trial, kept] = e.figures[0].series;
  near(principleValueAt(vin.points, 2), .63);
  near(principleValueAt(trial.points, 2), .75); near(principleValueAt(kept.points, 2), .5);
  near(principleValueAt(kept.points, 8), 161 / 256);
  assert.equal(e.table!.rows.length, 8);
  assert.equal(e.table!.rows[1][3], '撤销');
});
test('Architecture counts separate initial latency from steady output spacing', () => {
  const s = buildPrincipleExample('architectures', 'latency').figures[0].series;
  near(principleValueAt(s[0].points, 2), 1); near(principleValueAt(s[1].points, 6), 1);
  near(principleValueAt(s[1].points, 7), 2); near(principleValueAt(s[2].points, 13.9), 0);
  near(principleValueAt(s[2].points, 14), 1); near(principleValueAt(s[2].points, 28), 2);
});
test('Delta-sigma table and bitstream preserve causal state updates after warmup', () => {
  const e = buildPrincipleExample('delta', 'loop'), rows = e.table!.rows;
  for (let n = 1; n < 9; n++) {
    const x = Number(rows[n][1]), prevY = Number(rows[n][2]), state = Number(rows[n][3]);
    near(state, Number(rows[n - 1][3]) + x - prevY, .0002);
    assert.equal(Number(rows[n][4]), state >= 0 ? 1 : -1);
    near(principleValueAt(e.figures[0].series[1].points, n), Number(rows[n][4]));
  }
});
test('SRAM read correlates access, bitline discharge and retained data; write releases after WL', () => {
  const read = buildPrincipleExample('sram', 'read'), write = buildPrincipleExample('sram', 'write');
  const [q, qb] = read.figures[0].series, [bl, blb] = read.figures[1].series, [wl, pre] = read.figures[2].series;
  near(principleValueAt(wl.points, .6), 0); near(principleValueAt(pre.points, .6), 1.8);
  near(principleValueAt(pre.points, 1.2), 0); near(principleValueAt(wl.points, 1.2), 1.8);
  assert.ok(principleValueAt(bl.points, 1.8)! < principleValueAt(blb.points, 1.8)!);
  assert.ok(principleValueAt(q.points, 2.8)! < .18 && principleValueAt(qb.points, 2.8)! > 1.62);
  near(principleValueAt(write.figures[2].series[0].points, .95), 0);
  near(principleValueAt(write.figures[1].series[0].points, .95), 0);
  assert.ok(principleValueAt(write.figures[0].series[0].points, .95)! > 1.62);
  near(principleValueAt(write.figures[2].series[0].points, 2.1), 0);
  assert.ok(principleValueAt(write.figures[0].series[0].points, 2.8)! < .18);
});
test('Digital RC 50% marker matches propagation delay; timing window has both margins', () => {
  const e = buildPrincipleExample('digital', 'gate'), mark = e.stepMarks![2].gate;
  near(mark - 1, digitalModel(e.params).phl);
  near(principleValueAt(e.figures[0].series[1].points, mark), e.params.vdd / 2, .002);
  const timing = buildPrincipleExample('digital', 'timing'), d = digitalModel(timing.params);
  near(d.setup, 1.83 - 1.15); near(d.hold, .26 - .13);
});
