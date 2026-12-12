import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lessons } from '../src/content.ts';
import type { LessonId } from '../src/courseSchema.ts';
import { runDesignScan, scanValues } from '../src/deepAnalysis.ts';
import { deepLessons } from '../src/deepContent.ts';
import { sarControlTrace } from '../src/digital.ts';
import { extraChallenge, extraModel, sampleParameters } from '../src/extraModels.ts';
import { foldedDevices } from '../src/folded.ts';
import { lessonIntroductions } from '../src/lessonIntroductions.ts';
import { challenge, defaults, mosModel, sarModel } from '../src/models.ts';
import { parseEngineering, schematicExample } from '../src/schematic.ts';

const examples = (id: LessonId) => deepLessons[id].topics.map(topic => topic.example).join('\n');
const theory = (id: LessonId) => lessons[id].theory.map(topic => topic.text).join('\n');

test('RC examples distinguish the lesson and workbench presets and match the scan units', () => {
  const p = defaults.intro, { fc, gain, residual } = extraModel('intro', p).values;
  const { devices } = schematicExample('rc');
  const value = (kind: 'R' | 'C') => parseEngineering(devices.find(d => d.kind === kind)!.values.value);
  const workbenchKHz = 1e-3 / (2 * Math.PI * value('R') * value('C'));
  for (const freq of [fc, workbenchKHz]) assert.ok(examples('intro').includes(freq.toFixed(2) + ' kHz'));
  assert.ok(lessonIntroductions.intro.example.includes((p.amplitude * (1 - residual)).toFixed(3) + ' V'));
  assert.ok(theory('intro').includes(gain.toFixed(3) + ' V/V'));
  const scan = runDesignScan('intro', p, 'c', 10, 70);
  const passing = scan.rows.filter(({ metrics: [, db, percent] }) =>
    db !== null && db >= 20 * Math.log10(.9) && percent !== null && percent <= .5);
  assert.deepEqual(passing.map(row => row.x), [10]);
  assert.deepEqual(passing, scan.rows.filter(row => extraChallenge('intro', row.params).pass));
  assert.ok(extraChallenge('intro', { ...p, measure: 5.3 }).pass);
});

test('common-source sweep reproduces the quoted DC voltages, gain magnitudes and saturation limit', () => {
  const points = [10, 14, 22].map(rd => ({ ...defaults.mos, rd }));
  const models = points.map(mosModel);
  for (const { vd, gain } of models) {
    assert.ok(examples('mos').includes(vd.toFixed(3)));
    assert.ok(examples('mos').includes(Math.abs(gain).toFixed(2)));
  }
  assert.ok(theory('mos').includes((models[0].id * 1e6).toFixed(2) + ' μA'));
  assert.deepEqual(models.map(m => m.vd >= m.ov), [true, true, false]);
  assert.deepEqual(points.map(p => challenge('mos', p).pass), [false, true, false]);
});

test('sampling error is expressed in LSB and comparator timeout is distinct from a wrong decision', () => {
  const { errorLsb } = sampleParameters(defaults.sampling);
  assert.ok(theory('sampling').includes(errorLsb.toFixed(2) + ' LSB'));
  const { delay, droop } = extraModel('comparator', defaults.comparator).values;
  assert.ok(examples('comparator').includes(delay.toFixed(2) + ' ns'));
  assert.ok(examples('comparator').includes(droop.toFixed(3) + ' mV'));
  assert.ok(droop <= 500 / 2 ** 10 && delay > defaults.comparator.deadline);
  const late = extraModel('comparator', { ...defaults.comparator, deadline: 12 }).values;
  assert.ok(late.delay <= 12 && late.effective < 0 && !late.correct);
});

test('folded core count and SRAM read time use the specified device models', () => {
  const core = foldedDevices(defaults.folded);
  assert.ok(lessons.folded.theory[0].title.includes(core.length + ' 管'));
  const { cbl, sense } = defaults.sram;
  const constantCurrentNs = cbl * 1e-15 * sense * 1e-3 / 50e-6 * 1e9;
  const [, readNs] = scanValues('sram', defaults.sram).metrics;
  assert.ok(readNs !== null);
  assert.ok(examples('sram').includes(constantCurrentNs.toFixed(1) + ' ns'));
  assert.ok(examples('sram').includes(readNs.toFixed(3) + ' ns'));
});

test('the ideal SAR example matches both the ADC result and the clocked STORE cycle', () => {
  const { code } = sarModel(defaults.sar);
  const trace = sarControlTrace(defaults.sar.vin).filter(cycle => cycle.state !== 'IDLE');
  assert.equal(trace.at(-1)?.state, 'STORE');
  assert.equal(trace.at(-1)?.code, code);
  assert.ok(lessonIntroductions.sar.example.includes(String(code)));
  assert.ok(theory('digital').includes(trace.length + ' 拍'));
});
