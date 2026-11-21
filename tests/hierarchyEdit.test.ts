import test from 'node:test';
import assert from 'node:assert/strict';
import { compileSchematic, newSubcircuitDevice, validateSchematic } from '../src/schematic.ts';
import type { SubcircuitDefinition } from '../src/schematic.ts';
import { advancedSchematicExample } from '../src/schematicExamples.ts';
import { findEditInstances, openCellDraft, saveCellRevision } from '../src/hierarchyEdit.ts';

const integrator=()=>validateSchematic(advancedSchematicExample('sc-integrator-dual'));

test('selecting a physical path forks only its ancestors across nested and standalone testbenches',()=>{
 const plain=integrator(), ota=plain.definitions![0];
 const wrapper:SubcircuitDefinition={...ota,id:'wrap',name:'WRAP',
  devices:[newSubcircuitDevice(ota,'INNER',0,0)], wires:[],labels:[],
  ports:ota.ports.map(p=>({...p,anchor:{device:'INNER',pin:p.name}}))};
 const nested=validateSchematic({...plain,definitions:[ota,wrapper],devices:plain.devices.map(d=>
  d.kind==='X'?{...d,cell:wrapper.id,instanceValues:undefined}:d)});
 const roots=[{id:'a',graph:nested},{id:'b',graph:plain}];
 const candidates=findEditInstances(roots,ota,plain.definitions!);
 assert.deepEqual(candidates.map(c=>c.path),['XOTA1/INNER','X1/INNER','XOTA1','X1']);
 const draft=openCellDraft(ota,plain.definitions!);
 draft.graph.devices.find(d=>d.id==='MN1')!.values.w='35u';
 const changes=saveCellRevision(roots,ota,plain.definitions!,draft,[candidates[0],candidates[3]]);
 const n=changes.get('a')!, p=changes.get('b')!;
 assert.equal(n.devices.find(d=>d.id==='X1')!.cell,wrapper.id);
 const editedParent=n.definitions!.find(def=>def.id===n.devices.find(d=>d.id==='XOTA1')!.cell)!;
 const revision=p.devices.find(d=>d.id==='X1')!.cell!;
 assert.equal(editedParent.devices[0].cell,revision);
 assert.equal(p.devices.find(d=>d.id==='XOTA1')!.cell,ota.id);
 assert.deepEqual(p.devices.find(d=>d.id==='X1')!.instanceValues,{'MN5.w':'160u'});
 assert.deepEqual(n.wires,nested.wires);assert.deepEqual(p.wires,plain.wires);
 assert.deepEqual(compileSchematic(n).errors,[]);assert.deepEqual(compileSchematic(p).errors,[]);
 assert.deepEqual(plain.definitions!.map(d=>d.id),[ota.id]);
});

test('incompatible definition snapshots and invalid port anchors cannot partially update the project',()=>{
 const graph=integrator(), definitions=graph.definitions!,source=definitions[0], other=structuredClone(graph);
 other.definitions![0].devices.find(d=>d.id==='MN1')!.values.w='43u';
 const roots=[{id:'a',graph},{id:'b',graph:other}], before=JSON.stringify(roots), draft=openCellDraft(source,definitions);
 const choices=findEditInstances(roots,source,definitions);
 assert.deepEqual(choices.map(c=>c.root),['a','a']);
 assert.throws(()=>saveCellRevision(roots,source,definitions,draft,[choices[0],{...choices[1],root:'b'}]),/变更/);
 draft.ports[0].anchor={device:'missing',pin:'g'};
 assert.throws(()=>saveCellRevision(roots,source,definitions,draft,choices),/XOTA1.INP.*missing:g/);
 assert.equal(JSON.stringify(roots),before);
});

test('repeated saves retain stable ports, increasing revision names and a bounded dependency bundle',()=>{
 let graph=integrator();
 for(let i=2;i<=6;i++){
  const def=graph.definitions![0],roots=[{id:'main',graph}],draft=openCellDraft(def,graph.definitions!);
  draft.graph.devices.find(d=>d.id==='MN1')!.values.w=i+'0u';
  graph=saveCellRevision(roots,def,graph.definitions!,draft,findEditInstances(roots,def,graph.definitions!)).get('main')!;
  assert.equal(graph.definitions!.length,1);
  assert.equal(graph.definitions![0].name,'OTA5_r'+i);
  assert.deepEqual(graph.definitions![0].ports.map(p=>p.name),['INP','INM','OUT','VDD','VSS','VBN']);
 }
});

