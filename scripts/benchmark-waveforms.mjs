import assert from 'node:assert/strict';
import { sampleAt } from '../src/workbenchWaveforms.ts';
import { waveWindowInterior } from '../src/waveDisplay.ts';

// Measure only the vector operations. Correctness is mandatory, timing is diagnostic.
function compare(name, baseline, optimized) {
  const runs = [[], []];
  for (let round = 0; round < 9; round++) {
    const values = [];
    for (const index of round % 2 ? [1, 0] : [0, 1]) {
      const run = index ? optimized : baseline;
      const start = performance.now();
      values[index] = run();
      if (round >= 2) runs[index].push(performance.now() - start);
    }
    assert.deepEqual(values[0], values[1]);
  }
  const [baselineMs, optimizedMs] = runs.map(samples => +samples.sort((a, b) => a - b)[3].toFixed(3));
  return { name, baselineMs, optimizedMs };
}

const descending = Array.from({ length: 10001 }, (_, i) => ({ x: 10000 - i, y: Math.sin(i / 32) }));
const queries = Array.from({ length: 3000 }, (_, i) => i * 7919 % 10000 + 0.375);
const lookup = compare('3000 descending cursor queries',
  () => queries.map(x => sampleAt([...descending].reverse(), x)),
  () => queries.map(x => sampleAt(descending, x)));

const points = Array.from({ length: 65536 }, (_, x) => ({ x, y: x % 233 ? Math.cos(x) : null }));
const starts = Array.from({ length: 1000 }, (_, i) => i * 131 % 65000);
const windows = compare('1000 windows of 256 samples',
  () => starts.map(start => points.filter(p => p.x > start && p.x < start + 257)),
  () => starts.map(start => waveWindowInterior(points, start, start + 257)));

console.log(JSON.stringify({ node: process.version, platform: process.platform, warmups: 2, medianOf: 7, lookup, windows }, null, 2));
