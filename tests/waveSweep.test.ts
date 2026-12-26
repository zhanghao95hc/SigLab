import assert from 'node:assert/strict';
import test from 'node:test';
import { displayWavePoints, nearestWavePoint, wavePath } from '../src/waveDisplay.ts';
import { adjacentSample } from '../src/waveTracks.ts';
import { clipWave, sampleAt } from '../src/workbenchWaveforms.ts';

type Point = { x: number; y: number | null };

// Use an independent, linear reference on the ascending acquisition order.
// Exact ties resolve to its first row. Never interpolate across a missing value.
function referenceAt(raw: Point[], x: number, log: boolean) {
  const index = raw.findIndex(point => point.x >= x);
  if (index < 0) return null;
  const right = raw[index], left = raw[index - 1];
  if (right.x === x) return right.y;
  if (!left || left.y === null || right.y === null) return null;
  const t = log ? Math.log(x / left.x) / Math.log(right.x / left.x) : (x - left.x) / (right.x - left.x);
  return left.y * (1 - t) + right.y * t;
}

function checkValue(actual: number | null, expected: number | null) {
  if (actual === null || expected === null) return assert.equal(actual, expected);
  const tolerance = 1e-8 * Math.max(1, Math.abs(actual), Math.abs(expected));
  assert.ok(Math.abs(actual - expected) < tolerance, 'Expected ' + expected + ', got ' + actual);
}

function checkEnvelope(points: Point[]) {
  const visible = displayWavePoints(points, 40);
  const kept = new Set(visible);
  let next = 0;
  for (const point of visible) {
    const index = points.indexOf(point, next);
    assert.ok(index >= next, 'Display points must stay in source order');
    next = index + 1;
  }
  let segments = 0;
  for (let i = 0; i < points.length;) {
    const start = i;
    const gap = points[i].y === null;
    while (i < points.length && (points[i].y === null) === gap) i++;
    assert.ok(kept.has(points[start]) && kept.has(points[i - 1]), 'Lost a run boundary');
    if (gap) continue;
    segments++;
    const run = points.slice(start, i);
    const values = run.map(point => point.y!);
    for (const extreme of [Math.min(...values), Math.max(...values)]) {
      assert.ok(run.some(point => kept.has(point) && point.y === extreme), 'Lost a peak');
    }
  }
  const path = wavePath(visible, x => x, y => y);
  assert.equal(path.match(/M/g)?.length ?? 0, segments);
  assert.doesNotMatch(path, /null|NaN|Infinity/);
}

test('seeded sweep matches linear readout and preserves gaps, single-sample pulses and extrema', () => {
  let seed = 84263;
  function random() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  for (let iteration = 0; iteration < 1500; iteration++) {
    const log = iteration % 4 < 2;
    const count = 20 + Math.floor(random() * 550);
    let coordinate = 1;
    const raw = Array.from({ length: count }, (_, i) => ({
      x: coordinate += Math.floor(random() * 5),
      y: random() < .14 ? null : Math.sin(i / 15) + (random() < .07 ? 100 * random() : 0),
    }));
    const points = iteration % 2 ? [...raw].reverse() : raw;
    const rows = points.map(point => [point.x]);
    const unique = [...new Set(raw.map(point => point.x))];
    const backwards = [...unique].reverse();
    try {
      for (let query = 0; query < 25; query++) {
        const x = query % 3 ? raw[Math.floor(random() * count)].x : coordinate * random();
        const nearest = points.reduce((a, b) => Math.abs(b.x - x) < Math.abs(a.x - x) ? b : a);
        assert.equal(nearestWavePoint(points, x), nearest);
        assert.equal(adjacentSample(rows, x, -1), backwards.find(value => value < x));
        assert.equal(adjacentSample(rows, x, 1), unique.find(value => value > x));
        checkValue(sampleAt(points, x, log), referenceAt(raw, x, log));
      }
      const lo = raw[0].x, span = coordinate - lo;
      const start = lo + span * random() * .4, stop = lo + span * (.5 + random() * .5);
      const cut = clipWave(points, start, stop, log);
      assert.deepEqual(cut.slice(1, -1), raw.filter(point => point.x > start && point.x < stop));
      checkValue(cut[0].y, referenceAt(raw, start, log));
      checkValue(cut.at(-1)!.y, referenceAt(raw, stop, log));
      checkEnvelope(points);
    } catch (cause) {
      throw new Error('Seed 84263, iteration ' + iteration, { cause });
    }
  }
});
