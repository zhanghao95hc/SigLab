import test from 'node:test';
import assert from 'node:assert/strict';
import { findSpice, getSpiceVersion } from '../server/spice.ts';
import { simulationProvenance } from '../server/simulationProvenance.ts';

test('the execution record identifies the installed ngspice version and behavioral engine', async () => {
 const engine = await findSpice();
 assert.ok(engine, 'ngspice is required');
 const version = await getSpiceVersion(engine);
 assert.match(version ?? '', /^\d+(?:\.\d+)*/);
 const record = await simulationProvenance(engine);
 assert.equal(record.solver.name, 'ngspice');
 assert.equal(record.solver.version, version);
 assert.equal(record.platform, process.platform + '-' + process.arch);
 const behavioral = await simulationProvenance(null);
 assert.equal(behavioral.solver.name, 'behavioral');
 assert.equal(behavioral.solver.version, 'signal-lab-behavioral-v1');
});
