import test from 'node:test';
import assert from 'node:assert/strict';
import { compatibleSimulationProvenance, createSimulationProvenance, validateSimulationProvenance } from '../src/simulationProvenance.ts';
import { compileSchematic, schematicExample } from '../src/schematic.ts';
import type { CircuitResult } from '../src/schematic.ts';
import { validateCircuitResult, validateWorkbenchHistory } from '../src/workbenchHistoryModel.ts';
import { validateArchive } from '../src/resultArchive.ts';
import { defaultExperiment, experimentJobs } from '../src/workbenchExperiment.ts';
import { measureSweepPoint, newSweepReport, validateSweepReports } from '../src/workbenchSweep.ts';
import { computeOutput, defaultOutput } from '../src/workbenchWaveforms.ts';
import { createMontePlan, newMonteReport, validateMonteReport } from '../src/monteCarlo.ts';
import { runMonteBatch } from '../src/monteCarloRunner.ts';

const provenance = createSimulationProvenance({ name: 'ngspice', version: '47' }, {}, 'win32-x64');

function result(): CircuitResult {
 const snapshot = schematicExample('rc'), compiled = compileSchematic(snapshot);
 return {
  provenance, at: '2026-12-02T00:00:00.000Z', snapshot, analysis: snapshot.analysis, engine: 'ngspice',
  netlist: compiled.netlist, log: 'fixture', nodes: compiled.nodes,
  columns: ['time', ...compiled.nodes], rows: [[0, ...compiled.nodes.map(() => 0)], [1, ...compiled.nodes.map(() => 1)]],
  originalPoints: 2, operatingPoint: Object.fromEntries(compiled.nodes.map(node => [node, 0])), mosOperatingPoints: [],
 };
}

function montePlan() {
 const graph = schematicExample('rc'), setup = defaultExperiment(graph);
 setup.version = 2;
 setup.variables = [{ name: 'R', value: '10k', targets: ['R1.value'] }];
 setup.monteCarlo = {
  version: 1, enabled: true, count: 2, seed: 7, assignments: [],
  rules: [{ id: 'resistor', parameter: 'variable', target: 'R', distribution: 'normal', scope: 'shared', spread: '1', scale: 'relative' }],
 };
 return createMontePlan(graph, setup);
}

test('numerical compatibility follows protocols and engine identity across UI builds', () => {
 const next = { ...provenance, buildId: 'ui-only-build' };
 assert.equal(compatibleSimulationProvenance(provenance, next), true);
 for (const field of ['modelVersion', 'measurementVersion', 'samplingVersion', 'platform'] as const) {
  assert.equal(compatibleSimulationProvenance(provenance, { ...next, [field]: 'changed' }), false, field);
 }
 assert.equal(compatibleSimulationProvenance(provenance, { ...next, solver: { name: 'ngspice', version: '48' } }), false);
 assert.equal(compatibleSimulationProvenance(undefined, next, next.buildId), true);
 assert.equal(compatibleSimulationProvenance(undefined, next, provenance.buildId), false);
 const unknown = { ...provenance, solver: { name: 'ngspice' as const, version: null } };
 assert.equal(compatibleSimulationProvenance(unknown, unknown), true);
 assert.equal(compatibleSimulationProvenance(unknown, { ...unknown, buildId: 'different-build' }), false);
});

test('version records survive circuit, run and course archive validation without fabricating legacy metadata', () => {
 const original = result();
 assert.deepEqual(validateCircuitResult(original).provenance, provenance);
 const legacy = { ...original, provenance: undefined };
 assert.equal(validateCircuitResult(legacy).provenance, undefined);
 const run = { id: 'done', state: 'done', at: original.at, label: 'TRAN', point: 'nominal', result: original, provenance };
 const history = validateWorkbenchHistory({ version: 1, runs: [run], activeId: 'done', referenceId: null });
 assert.deepEqual(history.runs[0].provenance, provenance);
 const entry = { id: 'archived', endpoint: '/api/schematic', at: original.at, payload: {}, result: original };
 assert.deepEqual(validateArchive([entry])[0].provenance, provenance);
 assert.throws(() => validateCircuitResult({ ...original, provenance: { ...provenance, solver: { name: 'ngspice' } } }));
 assert.throws(() => validateSimulationProvenance({ ...provenance, measurementVersion: '' }));
});

test('replaying saved specifications retains the original settling protocol and blocks mixed-version retries', () => {
 const legacy={...provenance,measurementVersion:'signal-lab-measurements-v1'};
 assert.equal(provenance.measurementVersion,'signal-lab-measurements-v2');
 assert.equal(compatibleSimulationProvenance(legacy,provenance),false);
 const data=result(),setup=defaultExperiment(data.snapshot);
 data.rows.splice(1,0,[.90,...data.nodes.map(()=>.96)]);
 data.originalPoints=data.rows.length;
 const spec={...defaultOutput(data.nodes[0]),measure:'settling' as const,upper:'.96'};
 setup.outputs=[spec];
 const run={id:'tran',state:'done',at:data.at,label:'TRAN',point:'nominal',setup};
 for(const record of [
  {...run,result:{...data,provenance:legacy}},
  {...run,provenance:legacy,result:{...data,provenance:undefined}},
 ]){
  const [saved]=validateWorkbenchHistory({version:1,runs:[record],activeId:run.id,referenceId:null}).runs;
  const [metric]=measureSweepPoint(saved.result!,saved.setup!.outputs);
  assert.equal(metric.status,'unavailable');
  assert.match(metric.message,/v1/);
  assert.equal(computeOutput(saved.result!,spec).value,null);
 }
 const [current]=measureSweepPoint(data,[spec]);
 assert.equal(current.status,'pass');
 assert.ok(Math.abs(current.value!-.95)<1e-12);
 const future={...data,provenance:{...provenance,measurementVersion:'unknown'}};
 assert.equal(computeOutput(future,spec).status,'unavailable');
});

test('sweep and Monte Carlo reports retain solver version and protocol records through restore', () => {
 const graph = schematicExample('rc'), setup = defaultExperiment(graph);
 setup.variables = [{ name: 'R', value: '10k', targets: ['R1.value'] }];
 setup.sweep = { enabled: true, target: 'R', spacing: 'list', values: '10k,20k', start: '', stop: '', count: 2 };
 const jobs = experimentJobs(graph, setup).jobs;
 const report = newSweepReport(graph, setup, jobs, null, provenance.buildId, provenance.courseVersion, provenance);
 assert.deepEqual(validateSweepReports([report])[0].provenance, provenance);
 const plan = montePlan();
 const monte = newMonteReport(plan, 'mc', report.at, provenance.buildId, provenance.courseVersion, provenance);
 assert.equal(monte.engineVersion, '47');
 assert.deepEqual(validateMonteReport(monte).provenance, provenance);
 assert.equal(newMonteReport(plan, 'legacy', report.at, 'old', 'old').provenance, undefined);
});

test('a Monte Carlo run records actual successful and failed execution versions', async () => {
 const plan = montePlan();
 const initial = newMonteReport(plan, 'mc', result().at, provenance.buildId, provenance.courseVersion);
 const runs: { provenance?: unknown }[] = [];
 const report = await runMonteBatch(plan, initial, {
  solve: async () => result(), stopped: () => false, onProgress: () => {}, onRun: run => runs.push(run),
 });
 assert.deepEqual(report.provenance, provenance);
 assert.equal(report.engineVersion, '47');
 assert.ok(runs.every(run => JSON.stringify(run.provenance) === JSON.stringify(provenance)));
 const failedRuns: { provenance?: unknown }[] = [];
 const failed = await runMonteBatch(plan, { ...initial, provenance }, {
  solve: async () => { throw Object.assign(Error('solver failed'), { provenance }); },
  stopped: () => false, onProgress: () => {}, onRun: run => failedRuns.push(run),
 });
 assert.ok(failed.samples.every(sample => sample.state === 'failed'));
 assert.ok(failedRuns.every(run => JSON.stringify(run.provenance) === JSON.stringify(provenance)));
});
