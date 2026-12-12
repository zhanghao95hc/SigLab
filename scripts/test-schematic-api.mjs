import assert from 'node:assert/strict';
import { schematicExample } from '../src/schematic.ts';
import { advancedSchematicExample, extraExampleNames } from '../src/schematicExamples.ts';
const origin = process.argv[2] || 'http://127.0.0.1:5194';
if (new URL(origin).hostname !== '127.0.0.1') throw Error('Use localhost.');
const checks = [];
async function post(body, headers = {}) { return fetch(origin + '/api/schematic', { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) }); }
for (const [name, kind] of [['rc','tran'], ['rc','ac'], ['inverter','dc'], ['mos','op']]) {
 const graph=schematicExample(name); graph.analysis.kind=kind;
 if (kind==='ac') Object.assign(graph.analysis,{start:'10',stop:'1meg'});
 const response=await post({graph}), data=await response.json();assert.equal(response.status,200,JSON.stringify(data));assert.equal(data.engine,'ngspice');assert.ok(data.rows.length);assert.ok(data.log.includes('No. of Data Rows'));assert.ok(data.netlist.includes('.control'));assert.equal(data.snapshot.format,'signal-lab-schematic');checks.push(name+' '+kind);
}
for (const name of extraExampleNames) {
 const response=await post({graph:advancedSchematicExample(name)}),data=await response.json();
 assert.equal(response.status,200,JSON.stringify(data));
 const outputs=name.startsWith('folded-')?['OUTP','OUTN']:name==='sram-array'?['DOUT']:name==='sc-integrator-dual'?['OUT','OUT_copy1']:['OUT'];
 for(const output of outputs)assert.ok(data.nodes.includes(output),name+' missing '+output);
 assert.equal(data.snapshot.version,3);assert.ok(data.snapshot.labels.length);checks.push('example '+name);
}
const labeled=schematicExample('rc');labeled.wires.shift();labeled.labels=[{id:'a',name:'VIN',anchor:{device:'V1',pin:'p'},dx:12,dy:-16},{id:'b',name:'vin',anchor:{device:'R1',pin:'n'},dx:12,dy:-16}];
const labeledResponse=await post({graph:labeled}),labeledResult=await labeledResponse.json();assert.equal(labeledResponse.status,200,JSON.stringify(labeledResult));assert.ok(labeledResult.nodes.some(n=>n.toLowerCase()==='vin'));checks.push('same-name remote Label');
const missing=schematicExample('rc');missing.wires.pop();let response=await post({graph:missing});assert.equal(response.status,400);assert.match((await response.json()).error,/未连接/);checks.push('unconnected rejected');
const injected=schematicExample('rc');injected.devices[1].values.dc='0\n.include private';response=await post({graph:injected});assert.equal(response.status,400);checks.push('netlist injection rejected');
response=await post({graph:schematicExample('rc')},{Origin:'https://example.com'});assert.equal(response.status,403);checks.push('foreign origin rejected');
response=await post({graph:schematicExample('rc'),padding:'x'.repeat(2200000)});assert.equal(response.status,413);checks.push('oversize rejected');
// A contradictory pair of ideal sources reaches the real solver and must return its diagnostics.
const conflict=schematicExample('rc'),v=structuredClone(conflict.devices.find(d=>d.kind==='V'));v.id='V2';v.values={...v.values,dc:'2',wave:'DC'};conflict.devices.push(v);conflict.analysis.kind='op';
conflict.wires.push({id:'c1',a:{device:'V2',pin:'p'},b:{device:'V1',pin:'p'}},{id:'c2',a:{device:'V2',pin:'n'},b:{device:'V1',pin:'n'}});
response=await post({graph:conflict});const failure=await response.json();assert.equal(response.status,400);assert.ok(failure.log.includes('stdout'));assert.match(failure.log,/singular|failed|error/i);checks.push('solver failure preserves real log');
console.log(JSON.stringify({origin,passed:checks.length,checks},null,2));
