import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loopMetrics } from '../src/spiceAnalysis.ts';
import { sameOpampMosParams, validateSpiceCircuit } from '../src/spiceTypes.ts';
import { defaults } from '../src/models.ts';

test('Only the opamp unit accepts the MOS reference circuit selector', () => {
  assert.equal(validateSpiceCircuit('opamp', 'opamp-mos'), 'opamp-mos');
  assert.equal(validateSpiceCircuit('mos', undefined), 'default');
  for (const id of ['intro', 'sampling', 'mos', 'sar', '__proto__']) assert.throws(() => validateSpiceCircuit(id, 'opamp-mos'));
  for (const value of ['other', null, {}, ['opamp-mos']]) assert.throws(() => validateSpiceCircuit('opamp', value));
});

test('MOS result freshness follows only connected circuit controls, including compensation mode', () => {
  const p = defaults.opamp;
  assert.ok(sameOpampMosParams(p, { ...p, gmb: .005 }));
  for (const key of ['cc', 'cl', 'mode']) assert.equal(sameOpampMosParams(p, { ...p, [key]: p[key] + 1 }), false);
});

test('AC metrics interpolate on log frequency and use the worst downward unity crossing', () => {
  const first = loopMetrics([[10, 20, -30], [100, -20, -130]]);
  assert.ok(first);
  assert.ok(Math.abs(first.unity - Math.sqrt(1000)) < 1e-10);
  assert.equal(first.pm, 100);
  const worst = loopMetrics([[1, 10, -80], [10, -10, -120], [100, 10, -160], [1000, -10, -200]]);
  assert.ok(worst); assert.equal(worst.pm, 0);
  assert.equal(loopMetrics([[1, 10, -20], [10, 5, -40]]), null);
});
