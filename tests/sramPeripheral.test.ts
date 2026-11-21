import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makePeripheralNetlist, measurePeripheral, peripheralAt, peripheralDefaults, validatePeripheral } from '../src/sramPeripheral.ts';
import type { PeripheralRow } from '../src/sramPeripheral.ts';
const c = peripheralDefaults;
test('peripheral configuration rejects malformed and unsafe inputs before netlist generation', () => {
  for (const input of [null, [], {}, { ...c, bench: 'arbitrary' }, { ...c, load: NaN }, { ...c, width: 9 }, { ...c, sae: Infinity }, { ...c, diff: '50' }, { ...c, data: .5 }, { ...c, path: 'file' }]) assert.throws(() => validatePeripheral(input));
  assert.deepEqual(validatePeripheral(c), c); assert.throws(() => makePeripheralNetlist(c, .5));
});
test('sense deadline is interpolated and ignores a later valid rail; energy retains its sign', () => {
  const config = { ...c, bench: 'sense' as const, sae: .2 };
  const rows: PeripheralRow[] = [[0, 1.8, 1.8, 0, 1.2, 1.2, 1e-6], [.5, 1, 1, 1.8, 1.2, 1.2, 1e-6], [.9, 1, 1, 1.8, 1.2, 1.2, 1e-6], [1.1, 0, 1.8, 1.8, 1.23, 1.2, 1e-6], [3, 0, 1.8, 1.8, 1.23, 1.2, 1e-6]];
  assert.equal(peripheralAt(rows, .7)[1], 1);
  const m = measurePeripheral(rows, config);
  assert.equal(m.bit, null); assert.equal(m.delayNs, null);
  assert.ok(Math.abs(m.energyPj - .0054) < 1e-12);
  const returned = measurePeripheral(rows.map(r => [...r.slice(0, 6), -1e-6] as PeripheralRow), config);
  assert.ok(returned.energyPj < 0); assert.equal(returned.peakUa, 0);
});
test('momentary sense threshold crossings are rejected when outputs become invalid before deadline', () => {
  const rows: PeripheralRow[] = [[0, 1.8, 1.8, 0, 1.3, 1.2, 0], [1.3, .1, 1.7, 1.8, 1.3, 1.2, 0], [1.5, .9, .9, 1.8, 1.3, 1.2, 0], [1.7, 1.7, .1, 1.8, 1.3, 1.2, 0], [3, 1.7, .1, 1.8, 1.3, 1.2, 0]];
  const m = measurePeripheral(rows, { ...c, bench: 'sense' });
  assert.equal(m.bit, 0); assert.ok(m.delayNs !== null && m.delayNs > .29);
});
