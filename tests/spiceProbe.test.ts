import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test, { afterEach, beforeEach } from 'node:test';
import { createSpiceProbe } from '../server/spiceProbe.ts';

const original = process.env.NGSPICE_PATH;
beforeEach(() => { delete process.env.NGSPICE_PATH; });
afterEach(() => {
  if (original === undefined) delete process.env.NGSPICE_PATH;
  else process.env.NGSPICE_PATH = original;
});
const banner = { stdout: '', stderr: '** ngspice-46.1 **' };

test('discovery and provenance share one concurrent version probe and refresh expired results', async () => {
  let calls = 0, now = 0;
  const { findSpice, getSpiceVersion } = createSpiceProbe('bundle', async () => { calls++; return banner; }, () => now);
  assert.deepEqual(await Promise.all([findSpice(), getSpiceVersion('bundle'), findSpice()]), ['bundle', '46.1', 'bundle']);
  assert.equal(await findSpice(), 'bundle');
  assert.equal(calls, 1);
  now += 30_001;
  assert.equal(await getSpiceVersion('bundle'), '46.1');
  assert.equal(calls, 2);
});

test('a temporary override takes priority and a replaced or removed executable invalidates its version', async t => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'spice-probe-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const custom = path.join(dir, 'custom.exe');
  let version = '42';
  const { findSpice, getSpiceVersion } = createSpiceProbe('bundle', async executable => {
    if (executable === 'bundle') return banner;
    if (!version) throw Object.assign(Error('missing'), { code: 'ENOENT' });
    return { stdout: 'ngspice ' + version, stderr: '' };
  });
  assert.equal(await findSpice(), 'bundle');
  await writeFile(custom, version);
  process.env.NGSPICE_PATH = custom;
  assert.equal(await findSpice(), custom);
  assert.equal(await getSpiceVersion(custom), '42');
  version = '44.2';
  await writeFile(custom, version);
  assert.equal(await getSpiceVersion(custom), '44.2');
  await rm(custom);
  version = '';
  assert.equal(await findSpice(), 'bundle');
  delete process.env.NGSPICE_PATH;
  assert.equal(await getSpiceVersion(await findSpice() ?? ''), '46.1');
});

test('timeouts retry once per concurrent group, then yield to fallback and allow later recovery', async () => {
  let calls = 0;
  const { findSpice } = createSpiceProbe('bundle', async executable => {
    if (executable === 'bundle' && ++calls <= 2) throw Object.assign(Error('timeout'), { killed: true });
    return banner;
  });
  assert.deepEqual(await Promise.all([findSpice(), findSpice()]), ['ngspice', 'ngspice']);
  assert.equal(calls, 2);
  assert.equal(await findSpice(), 'bundle');
  assert.equal(calls, 3);
});

test('missing engines are not retried or cached, and unknown banners allow later version detection', async () => {
  const calls: string[] = [];
  process.env.NGSPICE_PATH = 'bundle';
  const { findSpice, getSpiceVersion } = createSpiceProbe('bundle', async executable => {
    calls.push(executable);
    if (calls.length <= 2) throw Object.assign(Error('missing'), { code: 'ENOENT' });
    return calls.length === 3 ? { stdout: 'custom build', stderr: '' } : banner;
  });
  assert.equal(await findSpice(), null);
  assert.deepEqual(calls, ['bundle', 'ngspice']);
  assert.equal(await findSpice(), 'bundle');
  assert.equal(await getSpiceVersion('bundle'), '46.1');
});
