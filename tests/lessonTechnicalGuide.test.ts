import assert from 'node:assert/strict';
import test from 'node:test';
import { lessonTechnicalGuide } from '../src/lessonTechnicalGuide.ts';
import { courseHref, coursePages, readCourseLocation } from '../src/coursePages.ts';
import { lessonIds, type LessonId } from '../src/courseSchema.ts';
import { defaults, mosModel, opampModel, sarModel, validateParams } from '../src/models.ts';
import { extraModel, dacReference, architectureRows } from '../src/extraModels.ts';
import { sramModel } from '../src/sram.ts';
import { digitalModel } from '../src/digital.ts';

test('each technical question leads directly to a lab with adjustable parameters', () => {
  assert.deepEqual(Object.keys(lessonTechnicalGuide).sort(), [...lessonIds].sort());
  for (const lesson of lessonIds) {
    const guide = lessonTechnicalGuide[lesson];
    const page = guide.lab;
    assert.ok(coursePages(lesson, 'lab').find(item => item.id === page)?.controls, lesson);
    assert.deepEqual(readCourseLocation(courseHref(lesson, 'lab', page)), { lesson, tab: 'lab', page });
    for (const text of Object.values(guide)) assert.ok(text.trim(), lesson);
  }
});

// Check examples against the actual chapter models, including the rounding used in the UI.
function stated(lesson: LessonId, ...readings: string[]) {
  const text = lessonTechnicalGuide[lesson].check.replaceAll('−', '-');
  const numbers: string[] = text.match(/-?\d+(?:\.\d+)?/g) ?? [];
  for (const reading of readings) assert.ok(numbers.includes(reading), `${lesson} missing ${reading} in ${text}`);
}

test('analog examples reproduce the quoted changes in gain, currents and phase margin', () => {
  const rc = [10, 20].map(r => extraModel('intro', validateParams('intro', { r })).values);
  assert.equal(rc[1].tau, 2 * rc[0].tau);
  stated('intro', ...rc.map(m => m.fc.toFixed(2)));

  const devices = [20, 40].map(width => extraModel('device', validateParams('device', { width })).values);
  assert.equal(devices[1].gm, 2 * devices[0].gm);
  assert.equal(devices[1].efficiency, devices[0].efficiency);
  stated('device', devices[0].efficiency.toFixed(2));

  const amps = [1, 2].map(cl => mosModel(validateParams('mos', { cl })));
  assert.equal(amps[0].gain, amps[1].gain);
  stated('mos', amps[0].gain.toFixed(2), ...amps.map(m => (m.bandwidth / 1e6).toFixed(2)));

  const pair = extraModel('bias', validateParams('bias', { vdiff: 50 })).values;
  stated('bias', (pair.i1 * 1e6).toFixed(2), (pair.i2 * 1e6).toFixed(2));
  const folded = [100, 120].map(tail => extraModel('folded', validateParams('folded', { tail })));
  stated('folded', ...folded.map(m => String(m.values.fold)));

  const loops = [2, 4].map(cc => opampModel(validateParams('opamp', { mode: 0, cl: 10, cc })));
  assert.ok(loops[1].unity < loops[0].unity);
  stated('opamp', ...loops.map(m => m.pm.toFixed(1)));
});

test('signal and conversion examples reproduce the stated limits and transitions', () => {
  const noise = [100, 400].map(bw => extraModel('noise', validateParams('noise', { corner: 0, bw })).values);
  stated('noise', ...noise.map(m => (m.inputRms * 1e6).toFixed(3)));
  const aliases = [70, 30].map(fin => extraModel('sampling', validateParams('sampling', { fin })).values.alias);
  assert.deepEqual(aliases, [30, 30]);
  const balance = extraModel('comparator', validateParams('comparator', { vdiff: .5 })).values;
  assert.equal(balance.effective, 0);
  assert.equal(balance.delay, Infinity);

  const dac = dacReference(validateParams('dac', { mismatch: 0, trim: -1 }));
  assert.ok(dac.outputs[127] > dac.outputs[128]);
  stated('dac', dac.dnl[127].toFixed(2));
  const sar = [.499, .5].map(vin => sarModel(validateParams('sar', { vin })));
  assert.deepEqual(sar.map(m => m.steps[0].keep), [false, true]);
  stated('sar', ...sar.map(m => String(m.code)));

  const budgets = [12, 8].map(bits => architectureRows(validateParams('architectures', { bits })));
  assert.equal(budgets[0][2].capacity, budgets[1][2].capacity);
  stated('architectures', budgets[0][1].capacity.toFixed(2), String(budgets[1][1].capacity), String(budgets[1][2].capacity));
  const ntf = [16, 32].map(osr => extraModel('delta', validateParams('delta', { osr })).values);
  stated('delta', ...ntf.map(m => m.reduction.toFixed(2)));
});

test('memory and timing examples use the read threshold and opposing clock skew effects', () => {
  assert.equal(defaults.sram.sense, 50);
  for (const cbl of [100, 200]) {
    const delay = sramModel(validateParams('sram', { cbl })).read.measurement.readDelay;
    assert.ok(delay !== null);
    stated('sram', delay.toFixed(3));
  }
  const timing = [0, .1].map(skew => digitalModel(validateParams('digital', { skew })));
  assert.ok(timing[0].setup < timing[1].setup && timing[0].hold > timing[1].hold);
  stated('digital', ...timing.flatMap(m => [m.setup.toFixed(2), m.hold.toFixed(2)]));
});
