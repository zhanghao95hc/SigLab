import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaults, validateParams } from '../src/models.ts';
import { sramChannel, sramChallenge, sramModel, sramTransfer, sramTrip, simulateSramBehavior } from '../src/sram.ts';
import { makeSramNetlist } from '../src/sramNetlist.ts';
import { validateCourseParams, validateExperiments } from '../src/storage.ts';
const p = defaults.sram;
const near = (a: number, b: number, epsilon = 1e-6) => assert.ok(Math.abs(a - b) < epsilon, `${a} differs from ${b}`);

test('6T holds and reads either polarity and writes the complementary value', () => {
  for (const initial of [0, 1]) {
    const m = sramModel({ ...p, initial, data: 1 - initial });
    assert.equal(m.hold.measurement.finalBit, initial);
    assert.equal(m.read.measurement.finalBit, initial);
    assert.ok(m.read.measurement.readDelay !== null && m.read.measurement.readDelay > 0);
    assert.equal(Math.sign(m.read.measurement.differential), initial ? 1 : -1);
    assert.equal(m.write.measurement.finalBit, 1 - initial);
    assert.ok(m.write.measurement.writeSucceeded && m.write.measurement.writeDelay! > 0);
    assert.ok(sramChallenge({ ...p, initial, data: 1 - initial }).pass);
  }
});
test('cell sizing preserves the read stability and writability tradeoff', () => {
  const ref = sramModel(p), strongPd = sramModel({ ...p, pd: 4 }), strongPg = sramModel({ ...p, pg: 2 });
  assert.ok(strongPd.read.measurement.lowRise < ref.read.measurement.lowRise);
  assert.ok(strongPg.read.measurement.lowRise > ref.read.measurement.lowRise);
  assert.ok(strongPg.write.measurement.writeDelay! < ref.write.measurement.writeDelay!);
  const weakWrite = sramModel({ ...p, pu: 4, pg: .5 });
  assert.equal(weakWrite.write.measurement.writeSucceeded, false);
  assert.equal(weakWrite.write.measurement.writeDelay, null);
  assert.equal(weakWrite.write.measurement.finalBit, p.initial);
  assert.equal(sramChallenge({ ...p, pu: 4, pg: .5 }).pass, false);
});
test('finite bitline charge and pulse width can prevent a valid read threshold', () => {
  const small = sramModel({ ...p, cbl: 100 }), large = sramModel({ ...p, cbl: 500 });
  assert.ok(large.read.measurement.readDelay! > small.read.measurement.readDelay! * 4);
  const short = simulateSramBehavior({ ...p, cbl: 500, pulse: .2, sense: 150 }, 1);
  assert.equal(short.measurement.readDelay, null);
  assert.equal(short.measurement.retained, true);
});
test('VTC, trip point and symmetric channel currents agree with independent DC relations', () => {
  near(sramTrip(p), (1.4 + 2 * .4) / 3);
  near(sramTransfer(p, 0), p.vdd); near(sramTransfer(p, p.vdd), 0);
  assert.ok(sramTransfer(p, p.vdd, true) > 0);
  for (let i = 1; i <= 100; i++) assert.ok(sramTransfer(p, p.vdd * i / 100, true) <= sramTransfer(p, p.vdd * (i - 1) / 100, true) + 1e-10);
  near(sramChannel(1.8, .2, 1.8, 1), -sramChannel(.2, 1.8, 1.8, 1), 1e-12);
  near(sramChannel(1.8, .8, 0, 1, true), 100e-6 * (1.4 - .5), 1e-12);
});
test('behavior integration is stable under refinement and across parameter extrema', () => {
  for (const mode of [1, 2]) {
    const a = simulateSramBehavior({ ...p, mode }, mode), b = simulateSramBehavior({ ...p, mode }, mode, .0005);
    near(a.measurement.lowRise, b.measurement.lowRise, 2e-4);
    near(a.measurement.finalBit!, b.measurement.finalBit!);
    near((a.measurement.readDelay ?? a.measurement.writeDelay)!, (b.measurement.readDelay ?? b.measurement.writeDelay)!, .0002);
  }
  for (const change of [{ vdd: 2, pd: 6, pg: 4, pu: 4, cbl: 20 }, { vdd: 1, pd: .5, pg: .5, pu: .5, cbl: 500 }]) {
    const cfg = { ...p, ...change }, run = simulateSramBehavior(cfg, 2);
    assert.ok(run.rows.every(row => row.every(Number.isFinite) && row.slice(1).every(v => v >= 0 && v <= cfg.vdd)));
  }
});
test('same-data write has no fabricated flip delay and challenge requires a reversal', () => {
  const same = { ...p, data: p.initial }, run = simulateSramBehavior(same, 2);
  assert.equal(run.measurement.writeSucceeded, true); assert.equal(run.measurement.writeDelay, null);
  assert.equal(sramChallenge(same).pass, false);
});
test('SRAM expansion preserves legacy data and bounds all persisted and netlist parameters', () => {
  const old = Object.fromEntries(Object.entries(defaults).filter(([id]) => id !== 'sram'));
  const migrated = validateCourseParams({ ...old, mos: { ...defaults.mos, vgs: .77 } });
  assert.deepEqual(migrated.sram, p); assert.equal(migrated.mos.vgs, .77);
  for (const invalid of [{ mode: .5 }, { initial: 2 }, { data: -1 }, { cbl: 0 }, { pulse: Infinity }, { pg: NaN }, { foreign: 1 }]) assert.throws(() => validateParams('sram', invalid));
  const record = { id: 'sram', lesson: 'sram', modelVersion: 1, at: '2026-10-11T03:00:00Z', note: '读写尺寸取舍', params: p };
  assert.deepEqual(validateExperiments(JSON.parse(JSON.stringify([record]))), [record]);
  const netlist = makeSramNetlist({ ...p, mode: 2 });
  for (const name of ['MPQ', 'MNQ', 'MPB', 'MNB', 'MAL', 'MAR']) assert.ok(netlist.includes('\n' + name + ' '));
  assert.ok(netlist.includes('0 2p uic') && netlist.includes('dc VTEST'));
  assert.throws(() => makeSramNetlist(p, .5));
});
