import test from 'node:test';
import assert from 'node:assert/strict';
import { simulateSchematic } from '../server/schematicSpice.ts';
import { advancedSchematicExample,measureScIntegrator } from '../src/schematicExamples.ts';
import { schematicExample,newDevice,newSubcircuitDevice,validateSubcircuitDefinitions,compileSchematic } from '../src/schematic.ts';
import type { Schematic,SubcircuitDefinition } from '../src/schematic.ts';
import { encapsulateDevices,inspectEncapsulation } from '../src/schematicSubcircuits.ts';
test('SC OTA hierarchy reproduces the original transistor circuit charge-transfer waveform',async()=>{
 const flat=await simulateSchematic(advancedSchematicExample('sc-integrator',{packOta:false})),packed=await simulateSchematic(advancedSchematicExample('sc-integrator'));
 const a=measureScIntegrator(flat),b=measureScIntegrator(packed);assert.equal(a.length,b.length);for(let i=0;i<a.length;i++){assert.ok(Math.abs(a[i].output-b[i].output)<1e-6);if(i)assert.ok(Math.abs(a[i].delta!-b[i].delta!)<1e-6);}
 assert.ok(packed.netlist.includes('.subckt'));assert.ok(packed.netlist.includes('X_XOTA1'));
});
test('packaged RC remains numerically equivalent under AC and transient analyses',async()=>{
 const g=schematicExample('rc'),ports=inspectEncapsulation(g,['R1','C1']).map(p=>({...p,include:true})),packed=encapsulateDevices(g,['R1','C1'],{id:'RC_CELL',name:'RC_CELL',library:'test',ports}).graph;
 for(const kind of ['tran','ac'] as const){for(const c of [g,packed]){c.analysis.kind=kind;if(kind==='ac')Object.assign(c.analysis,{start:'10',stop:'1meg'});}const a=await simulateSchematic(g),b=await simulateSchematic(packed),ia=a.nodes.indexOf('n2'),ib=b.nodes.indexOf('n2');assert.equal(a.rows.length,b.rows.length);for(let i=0;i<a.rows.length;i+=19){const ac=kind==='ac';assert.ok(Math.abs(a.rows[i][ia*(ac?2:1)+1]-b.rows[i][ib*(ac?2:1)+1])<1e-6);}}
});
test('two nested instances keep identically named internal nets isolated in real ngspice',async()=>{
 const devices=['R1','R2','R3'].map((id,i)=>newDevice('R',id,0,i*100));
 const def:SubcircuitDefinition={id:'ladder',library:'test',name:'LADDER',description:'',shape:'box',devices,wires:[{id:'a',a:{device:'R1',pin:'n'},b:{device:'R2',pin:'p'}},{id:'b',a:{device:'R2',pin:'n'},b:{device:'R3',pin:'p'}}],labels:[{id:'mid',name:'MID',anchor:{device:'R1',pin:'n'},dx:12,dy:-16}],ports:[{name:'IN',side:'left',anchor:{device:'R1',pin:'p'}},{name:'OUT',side:'right',anchor:{device:'R3',pin:'p'}},{name:'VSS',side:'bottom',anchor:{device:'R3',pin:'n'}}]};
 const outer:SubcircuitDefinition={id:'wrapped',name:'WRAPPED',library:'test',description:'',shape:'box',devices:[newSubcircuitDevice(def,'INNER',0,0)],wires:[],labels:[],ports:def.ports.map(p=>({...p,anchor:{device:'INNER',pin:p.name}}))};
 const defs=validateSubcircuitDefinitions([def,outer]),g:Schematic={...schematicExample('blank'),analysis:{...schematicExample('blank').analysis,kind:'op'},definitions:defs,devices:[newDevice('V','V1',0,0),newDevice('V','V2',0,0),newSubcircuitDevice(outer,'A',300,0),newSubcircuitDevice(outer,'B',600,0)],wires:[],labels:[]};
 g.devices[0].values.dc='1.8';g.devices[1].values.dc='.9';const net=(name:string,anchors:string[])=>anchors.forEach(raw=>{const[device,pin]=raw.split(':');g.labels!.push({id:'l'+g.labels!.length,name,anchor:{device,pin},dx:12,dy:-16});});net('I1',['V1:p','A:IN']);net('I2',['V2:p','B:IN']);net('0',['V1:n','V2:n','A:VSS','B:VSS']);net('O1',['A:OUT']);net('O2',['B:OUT']);
 assert.deepEqual(compileSchematic(g).errors,[]);const r=await simulateSchematic(g);assert.ok(Math.abs(r.operatingPoint.O1-.6)<1e-6);assert.ok(Math.abs(r.operatingPoint.O2-.3)<1e-6);
});
