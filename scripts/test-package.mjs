// Run against the actual EXE service, not an npm development server.
import assert from 'node:assert/strict';
import { defaults } from '../src/models.ts';
import { cmfbDefaults } from '../src/cmfb.ts';
import { peripheralDefaults } from '../src/sramPeripheral.ts';
import { biasDefaults } from '../src/biasGenerator.ts';
import { columnDefaults } from '../src/sramColumn.ts';
import { biasSystemDefaults } from '../src/biasSystem.ts';
import { buildId,courseVersion } from '../src/buildInfo.ts';
import { schematicExample } from '../src/schematic.ts';
import { defaultNoiseConfig } from '../src/noise.ts';
import { defaultPerformanceConfig } from '../src/foldedPerformance.ts';
const origin = process.argv[2] || 'http://127.0.0.1:5187';
assert.equal(new URL(origin).hostname, '127.0.0.1');
const health = await (await fetch(origin + '/api/health')).json();
assert.equal(health.app, 'signal-lab'); assert.equal(health.spice, true);
assert.equal(health.buildId,buildId,'EXE service must match the current source build');assert.equal(health.version,courseVersion);
const cases = [
  ['schematic-noise','/api/schematic-noise',{graph:schematicExample('rc'),config:defaultNoiseConfig('V1','n2')}],
  ['folded-performance-noise','/api/folded-performance',{params:defaults.folded,config:{...defaultPerformanceConfig,mode:'noise'}}],
  ...[0,1].map(startup=>['self-bias-startup-'+startup,'/api/bias-system',{config:{...biasSystemDefaults,startup}}]),
  ['folded-mos-cmfb','/api/folded',{params:defaults.folded,biasMode:'generated',cmfbMode:'mos'}],
  ...[0,1].flatMap(initial=>[['column-read-'+initial,'/api/sram-column',{config:{...columnDefaults,operation:'read',initial}}],['column-write-read-'+initial,'/api/sram-column',{config:{...columnDefaults,initial,data:1-initial}}]]),
  ...['vbp','vbpc','vbnc'].flatMap(kind=>['diode','replica'].map(mode=>['bias-'+kind+'-'+mode,'/api/bias-generator',{config:{...biasDefaults,kind,mode}}])),
  ['folded-generated','/api/folded',{params:defaults.folded,biasMode:'generated'}],
  ['folded-cascode','/api/folded',{params:defaults.folded}],
  ...['intro', 'sampling', 'mos'].map(id => [id, '/api/spice', { id, params: defaults[id] }]),
  ...[0, 1].map(mode => ['opamp-mos-' + mode, '/api/spice', { id: 'opamp', params: { ...defaults.opamp, mode }, circuit: 'opamp-mos' }]),
  ['cmfb', '/api/cmfb', { config: cmfbDefaults }],
  ['sram-write', '/api/sram', { params: { ...defaults.sram, mode: 2 } }],
  ...['precharge', 'write', 'sense'].map(bench => ['peripheral-' + bench, '/api/sram-peripheral', { config: { ...peripheralDefaults, bench } }]),
  ...[0, 1, 2].map(gate => ['digital-' + gate, '/api/digital', { params: { ...defaults.digital, gate } }]),
];
const results = [];
for (const [name, route, body] of cases) {
  const response = await fetch(origin + route, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(60000) });
  const data = await response.json();
  assert.equal(response.status, 200, name + ': ' + JSON.stringify(data).slice(0, 1500));
  assert.ok(data.log?.length > 10, name + ': missing engine log');
  if(route==='/api/schematic-noise')assert.ok(data.noise?.outputRms>0&&data.noise?.rows.length>100,'Missing packaged NOISE vectors');
  if(route==='/api/folded-performance')assert.ok(data.circuit?.noise?.inputRms>0&&data.circuit?.mosOperatingPoints.length===16,'Missing packaged folded NOISE');
  const arrays = Object.entries(data).filter(([key, value]) => Array.isArray(value) && value.length > 0).map(([key, value]) => [key, value.length]);
  assert.ok(arrays.length, name + ': no result vectors');
  results.push({ name, status: response.status, logCharacters: data.log.length, vectors: Object.fromEntries(arrays) });
}
console.log(JSON.stringify({ origin, health, passed: results.length, results }, null, 2));
