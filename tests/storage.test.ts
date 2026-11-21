import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isLegacyOpamp, validateExperiments } from '../src/storage.ts';
import { defaults } from '../src/models.ts';
const example = { id: 'test', lesson: 'mos', params: defaults.mos, modelVersion: 1, at: '2026-10-09T09:00:00Z', note: 'prediction' };
test('Experiment backup round-trips, rejecting incompatible records and duplicate keys', () => {
  assert.equal(validateExperiments(JSON.parse(JSON.stringify([example])))[0].params.vgs, .65);
  for (const invalid of [[{ ...example, modelVersion: 9 }], [{ ...example, params: { vgs: 8 } }], [{ ...example, at: 'bad' }], [example, example], [{ ...example, lesson: '__proto__' }], {}]) assert.throws(() => validateExperiments(invalid));
});
test('Old opamp records are preserved without being reinterpreted as compensation v2', () => {
  const legacy = { ...example, lesson: 'opamp', params: { cc: 3.6, cl: 4 }, note: 'old two-pole result' };
  const current = { ...legacy, id: 'current', modelVersion: 2, params: { ...defaults.opamp, mode: 1, gmb: .005 } };
  const records = validateExperiments(JSON.parse(JSON.stringify([legacy, current])));
  assert.equal(isLegacyOpamp(records[0]), true); assert.deepEqual(records[0].params, legacy.params);
  assert.equal(records[0].note, legacy.note);
  assert.equal(isLegacyOpamp(records[1]), false); assert.equal(records[1].params.mode, 1);
  assert.equal(records[1].params.gmb, .005); assert.equal(records[1].modelVersion, 2);
  assert.throws(() => validateExperiments([{ ...current, modelVersion: 1 }]));
});
