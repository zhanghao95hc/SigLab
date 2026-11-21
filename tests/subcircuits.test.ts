import test from 'node:test';
import assert from 'node:assert/strict';
import { schematicExample,compileSchematic,validateSchematic,validateSubcircuitDefinitions,localPins,newSubcircuitDevice } from '../src/schematic.ts';
import { inspectEncapsulation,encapsulateDevices,libraryFile,validateLibraryFile,mergeCellLibrary,dependencyClosure,placeLibraryCell } from '../src/schematicSubcircuits.ts';
import { advancedSchematicExample } from '../src/schematicExamples.ts';
import { validateProjectBackup } from '../src/projectBackup.ts';
function rcCell(){const g=schematicExample('rc'),ports=inspectEncapsulation(g,['R1','C1']).map(p=>({...p,include:true,name:p.net==='0'?'VSS':p.net==='n1'?'IN':'OUT',side:p.net==='n2'?'right' as const:p.side}));return encapsulateDevices(g,['R1','C1'],{id:'user_rc_v1',name:'RC_FILTER',library:'MyLibrary',ports});}
test('packaging discovers boundaries, preserves wires/labels, and emits an actual SUBCKT call',()=>{
 const p=rcCell(),c=compileSchematic(p.graph);assert.deepEqual(c.errors,[]);assert.equal(p.definition.ports.length,3);assert.equal(p.graph.devices.filter(d=>d.kind==='X').length,1);assert.equal(p.graph.devices.filter(d=>d.kind==='R'||d.kind==='C').length,0);assert.match(c.netlist,/\.subckt SC_user_rc_v1/);assert.match(c.netlist,/X_X1 .*SC_user_rc_v1/);assert.match(c.netlist,/P_IN/);
 assert.equal(localPins(p.graph.devices.find(d=>d.kind==='X')!).length,3);assert.ok(c.nodes.includes('n2'));
});
test('library export carries dependencies, validates atomically, and whole-project backup retains it',()=>{
 const p=rcCell(),round=validateLibraryFile(JSON.parse(JSON.stringify(libraryFile(p.bundle))));assert.deepEqual(round,p.bundle);
 const snapshot=validateProjectBackup({format:'signal-lab-project',version:1,courseVersion:'0.6.0',buildId:'test',at:new Date().toISOString(),settings:{'schematic-v1':p.graph,'subcircuit-library-v1':round},results:[]});assert.ok(snapshot.settings['subcircuit-library-v1']);
 const tampered=structuredClone(round);tampered[0].devices[0].values.value='99k';assert.throws(()=>mergeCellLibrary(round,tampered),/冲突/);assert.equal(round[0].devices[0].values.value,'10k');
});
test('nested cells retain dependency closure and deterministic canonical symbol terminals',()=>{
 const p=rcCell(),ids=p.graph.devices.filter(d=>d.kind==='X').map(d=>d.id),ports=inspectEncapsulation(p.graph,ids).map(q=>({...q,include:true}));
 const nested=encapsulateDevices(p.graph,ids,{id:'nested_rc',name:'NESTED_RC',library:'MyLibrary',ports});assert.equal(nested.bundle.length,2);assert.equal(dependencyClosure(['nested_rc'],nested.bundle).length,2);assert.deepEqual(compileSchematic(nested.graph).errors,[]);
 const raw=structuredClone(nested.graph);raw.devices.find(d=>d.kind==='X')!.symbol!.ports=[];assert.equal(validateSchematic(raw).devices.find(d=>d.kind==='X')!.symbol!.ports.length,3);
});
test('SC integrator uses one six-port OTA symbol with five internal MOS and explicit VSS',()=>{
 const g=advancedSchematicExample('sc-integrator'),x=g.devices.find(d=>d.id==='XOTA1')!,def=g.definitions![0];assert.equal(x.kind,'X');assert.deepEqual(def.ports.map(p=>p.name),['INP','INM','OUT','VDD','VSS','VBN']);assert.equal(def.devices.filter(d=>d.kind==='NMOS'||d.kind==='PMOS').length,5);assert.equal(g.devices.filter(d=>d.kind==='NMOS'||d.kind==='PMOS').length,0);
 const netlist=compileSchematic(g).netlist;assert.match(netlist,/M_MN5 .*P_VSS .*P_VSS EDU_N/);assert.ok(!netlist.includes('P_VBP'));assert.match(netlist,/N_VBP/);
});
test('invalid library definitions and cycles never reach the SPICE generator',()=>{
 const p=rcCell();const mutations=[(d:typeof p.bundle)=>{d[0].ports[0].name='x\n.control';},(d:typeof p.bundle)=>{d[0].ports[0].anchor.pin='missing';},(d:typeof p.bundle)=>{d[0].ports[1].name=d[0].ports[0].name;},(d:typeof p.bundle)=>{d[0].id='bad;quit';}];
 for(const mutate of mutations){const d=structuredClone(p.bundle);mutate(d);assert.throws(()=>validateSubcircuitDefinitions(d));}
 const cyc=structuredClone(p.bundle),d=cyc[0],inst=newSubcircuitDevice(d,'LOOP',0,0);d.devices=[inst];d.wires=[];d.labels=[];d.ports=d.ports.map(p=>({...p,anchor:{device:'LOOP',pin:p.name}}));assert.throws(()=>validateSubcircuitDefinitions(cyc),/循环/);
 const bad=structuredClone(p.graph);bad.definitions=[];assert.throws(()=>validateSchematic(bad),/缺少定义/);
});
test('placing another instance embeds a complete definition snapshot and does not mutate library',()=>{
 const p=rcCell(),before=JSON.stringify(p.bundle),next=placeLibraryCell(p.graph,p.definition,p.bundle,800,400);assert.equal(next.instance.id,'X2');assert.equal(next.graph.definitions!.length,1);assert.equal(JSON.stringify(p.bundle),before);
});
