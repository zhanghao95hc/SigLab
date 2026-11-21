import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lessonIds } from '../src/courseSchema.ts';
import { defaults } from '../src/models.ts';
import { maxExperimentBackupBytes, validateExperiments } from '../src/storage.ts';
import { scanValues } from '../src/deepAnalysis.ts';
import { explorationParams, explorations, findingNote, metricTrend, sameParams, validateExplorationProgress, validateExplorationSessions } from '../src/explorations.ts';

test('45 guided experiments isolate one variable and their predictions match actual models', () => {
  const ids = new Set<string>();
  for (const lesson of lessonIds) {
    assert.equal(explorations[lesson].length, 3);
    for (const spec of explorations[lesson]) {
      assert.ok(!ids.has(spec.id)); ids.add(spec.id);
      const a = explorationParams(lesson, spec, 'a'), b = explorationParams(lesson, spec, 'b');
      assert.deepEqual(Object.keys(a).filter(k => a[k] !== b[k]), [spec.axis], spec.id);
      assert.equal(sameParams(a, b), false);
      const av = scanValues(lesson, a).metrics[spec.metric], bv = scanValues(lesson, b).metrics[spec.metric];
      assert.equal(metricTrend(av, bv), spec.trend, `${spec.id}: ${av} → ${bv}`);
      assert.ok(spec.explanation.length > 40 && spec.observe.length > 15);
    }
  }
  assert.equal(ids.size, 45);
});
test('exploration progress filters obsolete, malformed and duplicate entries', () => {
  for (const input of [null, [], { version: 2, done: ['mos-1'] }, { version: 1, done: 'mos-1' }]) assert.deepEqual(validateExplorationProgress(input), { version: 1, done: [] });
  assert.deepEqual(validateExplorationProgress({ version: 1, done: ['mos-1', 'unknown', '__proto__', null, 'mos-1', 'digital-3'] }), { version: 1, done: ['mos-1', 'digital-3'] });
});
test('recoverable exploration backups reject invalid parameters and cross-lesson experiment IDs', () => {
  const valid = { id: 'sram-1', original: { ...defaults.sram, cbl: 500 }, originalCompare: { ...defaults.sram, pg: 2 } };
  assert.deepEqual(validateExplorationSessions({ sram: valid }), { sram: valid });
  assert.deepEqual(validateExplorationSessions({ sram: { ...valid, id: 'digital-1' } }), {});
  assert.deepEqual(validateExplorationSessions({ sram: { ...valid, original: { ...defaults.sram, cbl: Infinity } } }), {});
  assert.deepEqual(validateExplorationSessions({ sram: { ...valid, originalCompare: { foreign: 1 } } }), {});
  assert.deepEqual(validateExplorationSessions({ sram: { ...valid, original: {} } }), {});
  assert.deepEqual(validateExplorationSessions({ sram: { ...valid, originalCompare: null } }), { sram: { ...valid, originalCompare: null } });
});
test('long learner notes cannot displace the reproducible A/B finding or exceed record limits', () => {
  const spec = explorations.sram[2], b = explorationParams('sram', spec, 'b');
  const note = findingNote('sram', spec, 'up', b, '长笔记'.repeat(10000));
  assert.ok(note.length <= 20000); assert.ok(note.includes('参考 A 参数：')); assert.ok(note.includes('试验 B 参数：'));
  assert.ok(note.includes('我的预测：增大')); assert.ok(note.includes('未作为 SPICE 验证')); assert.ok(note.endsWith('（笔记节选）'));
  assert.ok(findingNote('sram', spec, null, b, '我的原始解释').endsWith('我的原始解释'));
});
test('undefined readouts are never treated as a zero or a direction of improvement', () => {
  assert.equal(metricTrend(1, null), 'undefined'); assert.equal(metricTrend(null, 1), 'undefined');
  assert.equal(metricTrend(1, 1 + 1e-10), 'same'); assert.equal(metricTrend(-1, 0), 'up');
  assert.equal(sameParams({ a: 1 }, { a: 1, b: 2 }), false);
});
test('a full notebook with JSON-escaped notes fits the backup import limit', () => {
  const records = Array.from({ length: 100 }, (_, i) => ({ id: `full-notebook-${i}`, lesson: 'intro', params: defaults.intro, at: '2026-10-11T00:00:00.000Z', modelVersion: 1, note: '\u0000'.repeat(20000) }));
  const backup = JSON.stringify(records, null, 2);
  assert.ok(Buffer.byteLength(backup, 'utf8') < maxExperimentBackupBytes);
  assert.equal(validateExperiments(JSON.parse(backup))[99].note.length, 20000);
});
