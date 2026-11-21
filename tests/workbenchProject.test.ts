import test from 'node:test';
import assert from 'node:assert/strict';
import { compileSchematic, schematicExample, validateSchematic } from '../src/schematic.ts';
import { advancedSchematicExample } from '../src/schematicExamples.ts';
import { cellPortChanges, replaceLibraryCell } from '../src/schematicSubcircuits.ts';
import { defaultExperiment, nominalGraph } from '../src/workbenchExperiment.ts';
import { instanceUsage, serializeWorkbenchProject, validateWorkbenchProject, workbenchProjectKey } from '../src/workbenchProject.ts';
import { validateProjectBackup } from '../src/projectBackup.ts';

test('project round trips active schematic, independent named tests and the library through both file formats',()=>{
 const graph=advancedSchematicExample('sc-integrator-dual'), rc=schematicExample('rc');
 const otaTest={...defaultExperiment(graph),name:'OTA comparison'}, rcTest={...defaultExperiment(rc),name:'RC baseline'};
 const input={format:'signal-lab-workbench-project',version:1,name:'Cells',active:'ota',cells:[
  {id:'rc',graph:rc,setup:rcTest,tests:[rcTest]},{id:'ota',graph,setup:otaTest,tests:[otaTest]}
 ],library:graph.definitions};
 const saved=validateWorkbenchProject(input);
 const backup=validateProjectBackup({format:'signal-lab-project',version:1,courseVersion:'0.14.0',buildId:'test',at:new Date().toISOString(),results:[],settings:{[workbenchProjectKey]:JSON.parse(serializeWorkbenchProject(saved))}});
 assert.deepEqual(backup.settings[workbenchProjectKey],saved);
 assert.deepEqual(saved.cells.map(c=>c.tests![0].name),['RC baseline','OTA comparison']);
 assert.deepEqual(instanceUsage(saved.cells,saved.library[0]).map(use=>use.path),['XOTA1','X1']);
 assert.throws(()=>validateWorkbenchProject({...input,active:'bad'}),/当前电路/);
 assert.throws(()=>validateWorkbenchProject({...input,cells:[input.cells[0],input.cells[0]]}),/重复/);
});

test('instance overrides use numeric validation and are independent variable targets',()=>{
 const graph=advancedSchematicExample('sc-integrator-dual'), defaults=defaultExperiment(graph);
 const nominal=nominalGraph(graph,{...defaults,variables:[{name:'Tail',value:'120u',targets:['XOTA1.MN5.w']}]});
 assert.ok(Math.abs(Number(nominal.devices.find(d=>d.id==='XOTA1')!.instanceValues!['MN5.w'])-120e-6)<1e-15);
 assert.equal(nominal.devices.find(d=>d.id==='X1')!.instanceValues!['MN5.w'],'160u');
 assert.equal(graph.devices.find(d=>d.id==='XOTA1')!.instanceValues,undefined);
 const compiled=compileSchematic(nominal);
 assert.deepEqual(compiled.errors,[]);
 assert.match(compiled.netlist,/X_XOTA1 .* SC_sl_instance_1/);
 assert.match(compiled.netlist,/X_X1 .* SC_sl_instance_2/);
 const device=nominal.devices.find(d=>d.id==='XOTA1')!;
 const invalid:Record<string,string>[]=[{'MN5.nf':'1.5'},{'MN5.w':'1u\n.end'},{'Missing.w':'2u'},{'MN5.value':'12'},{'MN5.nf':'1024','MN5.w':'1m'}];
 for (const instanceValues of invalid) {
  device.instanceValues=instanceValues;
  assert.throws(()=>validateSchematic(nominal));
 }
});

test('replacing one definition checks changed port names and keeps all parent terminal mappings',()=>{
 const graph=advancedSchematicExample('sc-integrator-dual'), original=graph.definitions![0];
 const next={...structuredClone(original),id:'ota5_v2',name:'OTA5_V2',ports:[...original.ports].reverse()};
 assert.deepEqual(cellPortChanges(original,next),{missing:[],added:[]});
 const changed=replaceLibraryCell(graph,'X1',next,[original,next]);
 assert.equal(changed.devices.find(d=>d.id==='X1')!.cell,next.id);
 assert.equal(changed.devices.find(d=>d.id==='XOTA1')!.cell,original.id);
 assert.deepEqual(compileSchematic(changed).pinNodes,compileSchematic(graph).pinNodes);
 assert.deepEqual(changed.devices.find(d=>d.id==='X1')!.instanceValues,{'MN5.w':'160u'});
 const incompatible={...next,ports:next.ports.map(p=>p.name==='OUT'?{...p,name:'OUTP'}:p)};
 assert.throws(()=>replaceLibraryCell(graph,'X1',incompatible,[original,incompatible]),/端口名称/);
});
