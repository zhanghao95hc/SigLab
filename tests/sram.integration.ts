import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulateSram } from '../server/sramSpice.ts';
import { defaults } from '../src/models.ts';
import { sramTransfer, simulateSramBehavior } from '../src/sram.ts';
const p = defaults.sram;

test('real 6T MOS hold/read/write agree with polarity and the browser equations', async () => {
  for (const mode of [0, 1, 2]) {
    const cfg = { ...p, mode }, r = await simulateSram(cfg), b = simulateSramBehavior(cfg);
    assert.equal(r.measurement.finalBit, b.measurement.finalBit);
    assert.equal(r.measurement.writeSucceeded, b.measurement.writeSucceeded);
    if (mode === 1) {
      assert.ok(Math.abs(r.measurement.lowRise - b.measurement.lowRise) < 1e-5);
      assert.ok(Math.abs(r.measurement.readDelay! - b.measurement.readDelay!) < .0002);
    }
    if (mode === 2) assert.ok(Math.abs(r.measurement.writeDelay! - b.measurement.writeDelay!) < .005, 'finite peripheral resistance changes the write timing');
    assert.ok(r.refinementMv < 1);
    assert.ok(r.log.includes('2 ps stdout') && r.log.includes('1 ps stdout'));
    assert.ok(r.waveform.length <= 1201 && r.waveform.at(-1)![0] > 3);
    assert.equal(r.controls.length, r.waveform.length); assert.equal(r.currents.length, r.waveform.length);
    assert.ok(r.controls.every((row, i) => row[0] === r.waveform[i][0] && Math.abs(row[1] - r.waveform[i][5]) < 1e-8));
    assert.ok(r.currents.every((row, i) => row[0] === r.waveform[i][0] && row.every(Number.isFinite)));
    assert.ok(mode === 2 ? r.controls.some(row => row[3] > p.vdd * .99) : r.controls.every(row => row[3] === 0));
    for (const row of r.vtc) {
      assert.ok(Math.abs(row[1] - sramTransfer(cfg, row[0])) < 1e-5);
      assert.ok(Math.abs(row[2] - sramTransfer(cfg, row[0], true)) < 1e-5);
    }
  }
});
test('real MOS preserves write failure and missing read threshold without inventing metrics', async () => {
  const failed = await simulateSram({ ...p, mode: 2, pu: 4, pg: .5 });
  assert.equal(failed.measurement.writeSucceeded, false); assert.equal(failed.measurement.writeDelay, null); assert.equal(failed.measurement.finalBit, p.initial);
  const short = await simulateSram({ ...p, mode: 1, cbl: 500, pulse: .2, sense: 150 });
  assert.equal(short.measurement.readDelay, null); assert.equal(short.measurement.retained, true);
  const opposite = await simulateSram({ ...p, mode: 2, initial: 0, data: 1 });
  assert.equal(opposite.measurement.finalBit, 1); assert.ok(opposite.measurement.writeSucceeded);
});
