import { test } from 'node:test';
import assert from 'node:assert/strict';
import { simulate, SpiceSimulationError } from '../server/spice.ts';
import { defaults } from '../src/models.ts';

test('A failed engine process preserves its stderr for the simulation log', async () => {
  // Node is a deliberately misconfigured engine: it rejects the ngspice -b flag.
  await assert.rejects(simulate('mos', defaults.mos, process.execPath), error => {
    assert.ok(error instanceof SpiceSimulationError);
    assert.match(error.message, /SPICE 执行失败/);
    assert.match(error.log, /\[stderr\]/);
    assert.match(error.log, /bad option: -b/);
    return true;
  });
});
