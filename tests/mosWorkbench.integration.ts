import test from 'node:test';
import assert from 'node:assert/strict';
import { simulateSchematic } from '../server/schematicSpice.ts';
import { schematicExample, newSubcircuitDevice, newDevice, compileSchematic } from '../src/schematic.ts';
import { advancedSchematicExample } from '../src/schematicExamples.ts';
import { encapsulateDevices,inspectEncapsulation } from '../src/schematicSubcircuits.ts';
import type { SubcircuitDefinition } from '../src/schematic.ts';

function fixedMos(){
 const g=schematicExample('mos');g.devices=g.devices.filter(d=>d.id!=='RD');g.wires=g.wires.filter(w=>w.a.device!=='RD'&&w.b.device!=='RD');
 g.wires.push({id:'clamp',a:{device:'VDD',pin:'p'},b:{device:'MN1',pin:'d'}});g.analysis.kind='op';return g;
}
test('MOS OP gm agrees with numerical dID/dVGS and native m multiplies current and small signal',async()=>{
 const g=fixedMos(),a=(await simulateSchematic(g)).mosOperatingPoints[0];
 const vin=g.devices.find(d=>d.id==='VIN')!;vin.values.dc='.75001';const plus=(await simulateSchematic(g)).mosOperatingPoints[0];vin.values.dc='.74999';const minus=(await simulateSchematic(g)).mosOperatingPoints[0];vin.values.dc='.75';
 assert.ok(Math.abs((plus.values.id-minus.values.id)/.00002/a.values.gm-1)<1e-6);
 g.devices.find(d=>d.id==='MN1')!.values.m='3';const triple=(await simulateSchematic(g)).mosOperatingPoints[0];
 for(const key of ['id','gm','gds','gmbs'] as const)if(a.values[key]!==0)assert.ok(Math.abs(triple.values[key]/a.values[key]-3)<1e-6,key);
 assert.equal(a.values.vgs,.75);assert.equal(a.values.vds,1.8);assert.equal(a.values.vbs,0);
});
test('finger count changes real current/gm as W*nf and combines with m',async()=>{
 const g=fixedMos(),base=(await simulateSchematic(g)).mosOperatingPoints[0];Object.assign(g.devices.find(d=>d.id==='MN1')!.values,{nf:'4',m:'2'});
 const r=await simulateSchematic(g),eight=r.mosOperatingPoints[0];assert.ok(Math.abs(eight.values.id/base.values.id-8)<1e-6);assert.ok(Math.abs(eight.values.gm/base.values.gm-8)<1e-8);assert.equal(eight.device.values.nf,'4');
});
test('PMOS exposes physical voltages and drain current rather than MOS1 normalized signs',async()=>{
 const r=await simulateSchematic(advancedSchematicExample('ota5')),mp=r.mosOperatingPoints.find(p=>p.path==='MP1')!,mn=r.mosOperatingPoints.find(p=>p.path==='MN1')!;
 assert.ok(mp.values.vgs<-.45&&mp.values.vds<-.45&&mp.values.id<0);assert.equal(mp.values.vbs,0);assert.ok(mp.values.gm>0&&mp.values.von<0&&mp.values.vdsat<0);assert.ok(mn.values.id>0);
 assert.ok(Math.abs(mp.values.id+mn.values.id)<1e-10);
});
test('MOS OP is the initial DC point in all four analyses, not the end of a sweep/transient',async()=>{
 const g=schematicExample('inverter');g.devices.find(d=>d.id==='VIN')!.values.dc='.7';let expected:number|undefined;
 for(const kind of ['op','dc','ac','tran'] as const){g.analysis={...g.analysis,kind,start:kind==='ac'?'10':'0',stop:kind==='ac'?'1meg':'1.8',source:'VIN'};const r=await simulateSchematic(g),m=r.mosOperatingPoints.find(p=>p.path==='MN1')!;expected??=m.values.gm;assert.ok(Math.abs(m.values.vgs-.7)<1e-12);assert.ok(Math.abs(m.values.gm-expected)<1e-12);}
});
test('hierarchical MOS OP matches flat SC core with real internal source/body voltages',async()=>{
 const flat=await simulateSchematic(advancedSchematicExample('sc-integrator',{packOta:false})),boxed=await simulateSchematic(advancedSchematicExample('sc-integrator'));
 assert.equal(boxed.mosOperatingPoints.length,5);for(const a of flat.mosOperatingPoints){const b=boxed.mosOperatingPoints.find(b=>b.path==='XOTA1/'+a.path)!;for(const k of Object.keys(a.values) as (keyof typeof a.values)[])assert.ok(Math.abs(a.values[k]-b.values[k])<1e-9,k);}
});
test('dual switched-capacitor testbench resolves each OTA instance with its own tail geometry',async()=>{
 const graph=advancedSchematicExample('sc-integrator-dual');
 const boxed=await simulateSchematic(graph);
 assert.equal(boxed.mosOperatingPoints.length,10);
 assert.ok(boxed.nodes.includes('OUT')&&boxed.nodes.includes('OUT_copy1'));
 const a=boxed.mosOperatingPoints.find(p=>p.path==='XOTA1/MN5')!,b=boxed.mosOperatingPoints.find(p=>p.path==='X1/MN5')!;
 assert.equal(a.device.values.w,'80u');assert.equal(b.device.values.w,'160u');
 assert.ok(b.values.id/a.values.id>1.9&&b.values.id/a.values.id<2.1);
 assert.ok(b.values.gm>a.values.gm*1.9);
 assert.equal(graph.definitions![0].devices.find(d=>d.id==='MN5')!.values.w,'80u');
 const flat=await simulateSchematic({...graph,version:4,analysis:{...graph.analysis,kind:'op'},mosOverrides:{'XOTA1/MN5':{vto:.45}}});
 assert.ok(Math.abs(flat.mosOperatingPoints.find(p=>p.path==='X1/MN5')!.values.id-b.values.id)<1e-10);
});
test('two nested MOS instances return distinct OP values under different gate biases',async()=>{
 const g=fixedMos(),c=compileSchematic(g),ports=inspectEncapsulation(g,['MN1']).map(p=>({...p,include:true}));
 const pack=encapsulateDevices(g,['MN1'],{id:'mos_cell',name:'MOSCELL',library:'test',ports}),cell=pack.bundle.find(d=>d.id==='mos_cell')!;
 const outer:SubcircuitDefinition={id:'wrapper',name:'WRAPPER',library:'test',description:'',shape:'box',devices:[newSubcircuitDevice(cell,'INNER',0,0)],wires:[],labels:[],ports:cell.ports.map(p=>({...p,anchor:{device:'INNER',pin:p.name}}))};
 const first=pack.graph.devices.find(d=>d.kind==='X')!,wrapped=newSubcircuitDevice(outer,first.id,first.x,first.y);pack.graph.devices=pack.graph.devices.map(d=>d===first?wrapped:d);pack.graph.definitions!.push(outer);
 const second=newSubcircuitDevice(outer,'SECOND',700,300),vg=newDevice('V','VG2',800,400);vg.values.dc='.85';pack.graph.devices.push(second,vg);
 const gatePort=ports.find(p=>p.net===c.pinNodes['MN1:g'])!.name;
 for(const port of cell.ports){const root=pack.graph.wires.find(w=>w.a.device===first.id&&w.a.pin===port.name||w.b.device===first.id&&w.b.pin===port.name)!;const other=root.a.device===first.id?root.b:root.a;
  pack.graph.wires.push({id:'s_'+port.name,a:{device:'SECOND',pin:port.name},b:port.name===gatePort?{device:'VG2',pin:'p'}:other});}
 pack.graph.wires.push({id:'vg_ground',a:{device:'VG2',pin:'n'},b:{device:'G1',pin:'p'}});
 const r=await simulateSchematic(pack.graph),a=r.mosOperatingPoints.find(p=>p.path===first.id+'/INNER/MN1')!,b=r.mosOperatingPoints.find(p=>p.path==='SECOND/INNER/MN1')!;
 assert.equal(a.values.vgs,.75);assert.equal(b.values.vgs,.85);assert.ok(b.values.gm>a.values.gm*1.3);
 const varied=await simulateSchematic({...pack.graph,version:4,mosOverrides:{[a.path]:{vto:.47}}}),va=varied.mosOperatingPoints.find(p=>p.path===a.path)!,vb=varied.mosOperatingPoints.find(p=>p.path===b.path)!;
 assert.ok(Math.abs(va.values.von-a.values.von-.02)<1e-10);assert.ok(va.values.gm<a.values.gm);assert.equal(vb.values.von,b.values.von);assert.ok(Math.abs(vb.values.gm-b.values.gm)<1e-12,'Independent instance model leaked across the shared cell');
});
