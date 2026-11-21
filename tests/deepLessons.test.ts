import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lessonIds } from '../src/courseSchema.ts';
import { defaults, ranges } from '../src/models.ts';
import { deepLessons } from '../src/deepContent.ts';
import { runDesignScan, scanCsv, scanValues } from '../src/deepAnalysis.ts';
test('all lessons have bounded, reproducible one-axis scans and full point snapshots', () => {
  for (const id of lessonIds) {
    const original = { ...defaults[id] };
    for (const [axis] of deepLessons[id].axes) {
      const [low, high] = ranges[id][axis], scan = runDesignScan(id, original, axis, low, high);
      assert.ok(scan.rows.length >= 2 && scan.rows.length <= 7, id + ':' + axis);
      assert.deepEqual(scan.rows[0].metrics, scanValues(id, { ...original, [axis]: low }).metrics);
      assert.deepEqual(scan.rows.at(-1)!.metrics, scanValues(id, { ...original, [axis]: high }).metrics);
      assert.equal(new Set(scan.rows.map(r => r.x)).size, scan.rows.length);
      for (const row of scan.rows) {
        for (const key of Object.keys(original)) if (key !== axis) assert.equal(row.params[key], original[key]);
        assert.equal(row.metrics.length, 3);
        assert.ok(row.metrics.every(v => v === null || Number.isFinite(v)));
      }
      assert.deepEqual(original, defaults[id]);
      assert.ok(scanCsv(scan).includes('fixed_params'));
    }
  }
});
test('scan rejects foreign axes, unbounded values and fractional discrete endpoints', () => {
  for (const [axis, lo, hi] of [['mode', 0, 1], ['cc', 0, 4], ['cc', 4, 4], ['cc', 1, Infinity]] as const) assert.throws(() => runDesignScan('opamp', defaults.opamp, axis, lo, hi));
  assert.throws(() => runDesignScan('dac', defaults.dac, 'seed', 1.5, 5));
  assert.equal(runDesignScan('dac', defaults.dac, 'seed', 1, 2).rows.length, 2);
});
test('undefined metrics stay undefined and unit conversions match analytical references', () => {
  const cutoff = scanValues('device', { ...defaults.device, vgs: .2 }).metrics;
  assert.deepEqual(cutoff, [null, null, null]);
  assert.equal(scanValues('device', { ...defaults.device, lambda: 0 }).metrics[1], null);
  assert.equal(scanValues('comparator', { ...defaults.comparator, vdiff: 0, offset: 0 }).metrics[0], null);
  const rc = scanValues('intro', defaults.intro).metrics;
  assert.ok(Math.abs(rc[0]! - 159.154943) < 1e-5);
  assert.ok(Math.abs(rc[2]! - 100 / Math.E) < 1e-10);
  assert.ok(Math.abs(scanValues('sampling', { ...defaults.sampling, cap: 10 }).metrics[2]! - 20.3517739) < 1e-5);
});
