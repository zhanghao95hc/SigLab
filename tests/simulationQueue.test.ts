import test from 'node:test';
import assert from 'node:assert/strict';
import { QueueFull, SimulationQueue } from '../server/simulationQueue.ts';

test('The shared queue runs accepted requests in order and removes a cancelled wait without running it', async () => {
  const queue = new SimulationQueue(1,2);
  const calls: string[] = [];
  let release!: () => void;
  const first = queue.submit(async () => {
    calls.push('first');
    await new Promise<void>(resolve => { release = resolve; });
    return 'first';
  });
  const skipped = queue.submit(async () => { calls.push('skipped'); });
  const second = queue.submit(async () => { calls.push('second'); return 'second'; });
  assert.equal(queue.position(second),2);
  assert.throws(() => queue.submit(async () => {}),QueueFull);
  const rejected = assert.rejects(skipped.completion,/取消/);
  queue.cancel(skipped);
  await rejected;
  assert.equal(skipped.state,'cancelled');
  assert.equal(queue.position(second),1);
  release();
  assert.deepEqual(await Promise.all([first.completion,second.completion]),['first','second']);
  assert.deepEqual(calls,['first','second']);
});

test('Cancelling a running batch leaves its current point and progress available', async () => {
  const queue = new SimulationQueue(1);
  let finishPoint!: () => void;
  const batch = queue.submit(async ({signal,progress}) => {
    await new Promise<void>(resolve => { finishPoint = resolve; });
    progress(1);
    return {partial:signal.aborted};
  },4);
  queue.cancel(batch);
  assert.equal(batch.state,'running');
  finishPoint();
  assert.deepEqual(await batch.completion,{partial:true});
  assert.equal(batch.state,'cancelled');
  assert.equal(batch.done,1);
});

test('Parallel jobs share a global limit and a free slot takes the next waiting job', async () => {
  const queue = new SimulationQueue(2);
  const started: number[] = [];
  const releases = new Map<number, () => void>();
  const jobs = [1,2,3].map(index => queue.submit(async () => {
    started.push(index);
    await new Promise<void>(resolve => { releases.set(index,resolve); });
    return index;
  }));
  assert.deepEqual(started,[1,2]);
  assert.deepEqual(queue.summary(),{ running:2, waiting:1, slots:2 });
  releases.get(2)!();
  await jobs[1].completion;
  await Promise.resolve();
  assert.deepEqual(started,[1,2,3]);
  releases.get(1)!();
  releases.get(3)!();
  assert.deepEqual(await Promise.all(jobs.map(job=>job.completion)),[1,2,3]);
});
