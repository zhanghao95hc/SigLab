import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulatePeripheral } from '../server/sramPeripheralSpice.ts';
import { peripheralDefaults as p } from '../src/sramPeripheral.ts';
test('MOS precharge restores rails; isolated equalization conserves bitline charge', async () => {
  const full = await simulatePeripheral(p);
  assert.ok(full.measurement.outputA >= .99 * p.vdd && full.measurement.outputB >= .99 * p.vdd);
  assert.ok(full.measurement.delayNs !== null && full.measurement.energyPj > .3);
  const eq = await simulatePeripheral({ ...p, precharge: 0 });
  assert.ok(Math.abs(eq.measurement.outputA + eq.measurement.outputB - .9 * p.vdd) < 1e-5);
  assert.ok(eq.measurement.outputA < .5 * p.vdd && eq.measurement.outputB < .5 * p.vdd);
  assert.ok(Math.abs(eq.measurement.energyPj) < 1e-5);
  assert.ok(full.refinementMv < 1 && eq.refinementMv < 1);
});
test('MOS tristate write driver reverses either polarity and holds after disable without forced low', async () => {
  for (const data of [0, 1]) {
    const r = await simulatePeripheral({ ...p, bench: 'write', data });
    assert.deepEqual(r.nodes?.names, ['p0', 'n0', 'p1', 'n1', 'eb']);
    assert.ok(r.nodes!.rows.length === r.waveform.length && r.nodes!.rows.every((n, i) => n.length === 6 && n.every(Number.isFinite) && n[0] === r.waveform[i][0]));
    assert.ok(Math.abs(r.nodes!.rows.at(-1)![5] - p.vdd) < 1e-8, 'WEb returns high when WE falls');
    assert.equal(r.measurement.bit, data); assert.ok(r.measurement.delayNs! > 0 && r.measurement.delayNs! < .8);
    const end = r.waveform.at(-1)!;
    assert.equal(end[3], 0); assert.ok(data ? end[1] > .9 * p.vdd && end[2] < .1 * p.vdd : end[1] < .1 * p.vdd && end[2] > .9 * p.vdd);
    assert.ok(r.refinementMv < 1 && r.log.includes('1 ps stdout'));
  }
});
test('MOS sense latch resolves both signs, reports zero/early input undecided and threshold-induced wrong data', async () => {
  for (const diff of [-50, 50]) {
    const r = await simulatePeripheral({ ...p, bench: 'sense', load: 20, diff });
    assert.deepEqual(r.nodes?.names, ['x', 'xb', 'tail']);
    assert.ok(r.nodes!.rows.length === r.waveform.length && r.nodes!.rows.every((n, i) => n.length === 4 && n.every(Number.isFinite) && n[0] === r.waveform[i][0]));
    assert.equal(r.measurement.bit, diff > 0 ? 1 : 0);
    assert.ok(r.measurement.delayNs! > 0 && r.measurement.delayNs! < .5);
    assert.ok(r.refinementMv < 1);
  }
  const zero = await simulatePeripheral({ ...p, bench: 'sense', load: 20, diff: 0 });
  assert.equal(zero.measurement.bit, null); assert.equal(zero.measurement.delayNs, null);
  const early = await simulatePeripheral({ ...p, bench: 'sense', load: 20, sae: .2 });
  assert.equal(early.measurement.inputDiffMv, 0); assert.equal(early.measurement.bit, null);
  const wrong = await simulatePeripheral({ ...p, bench: 'sense', load: 20, diff: 20, offset: 50 });
  assert.equal(wrong.measurement.bit, 0); assert.ok(wrong.measurement.inputDiffMv > 0);
});
