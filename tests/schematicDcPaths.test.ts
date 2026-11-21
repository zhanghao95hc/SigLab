import test from 'node:test';
import assert from 'node:assert/strict';
import { circuitConnections, compileSchematic, newDevice, newSubcircuitDevice, pinKey, schematicExample } from '../src/schematic.ts';
import type { DeviceKind,Schematic,Terminal,SubcircuitDefinition } from '../src/schematic.ts';
import { checkDcPaths } from '../src/schematicDcPaths.ts';
import { advancedSchematicExample } from '../src/schematicExamples.ts';
import { transformSelection } from '../src/workbenchEditing.ts';

const pin=(s:string):Terminal=>{const [device,pin]=s.split(':');return {device,pin};};
function fixture(parts:[DeviceKind,string][],wires:[string,string][]):Schematic{
 return {...schematicExample('blank'),devices:parts.map(([kind,id],i)=>newDevice(kind,id,i*160,140)),
  wires:wires.map(([a,b],i)=>({id:'w'+i,a:pin(a),b:pin(b)}))};
}
function findings(g:Schematic,external:Terminal[]=[]){
 const c=circuitConnections(g,external);
 const results=checkDcPaths(g,c.pinNodes,external);
 return {c,results,at:(key:string)=>results.find(f=>f.node===c.pinNodes[key])};
}
test('unwired gate and a wired but undriven gate pair remain distinguishable',()=>{
 const g=fixture([['NMOS','M1'],['PMOS','M2'],['GND','G']],[['M1:s','G:p'],['M2:b','G:p']]);
 let {c,at}=findings(g);
 assert.ok(c.markers.some(m=>m.kind==='unconnected'&&m.anchors.some(p=>pinKey(p)==='M1:g')));
 assert.equal(at('M1:g')?.kind,'floating-gate');
 g.labels=['M1:g','M2:g'].map((p,i)=>({id:'a'+i,name:i?'sense':'SENSE',anchor:pin(p),dx:0,dy:0}));
 ({c,at}=findings(g));
 assert.ok(!c.markers.some(m=>m.kind==='unconnected'&&m.anchors.some(p=>p.pin==='g')));
 assert.deepEqual(at('M1:g')?.gates,['M1:g','M2:g']);
});
test('cap chains, unreachable capacitor islands and recovery through a bleed resistor',()=>{
 const g=fixture([['C','C1'],['C','C2'],['C','C3'],['GND','G'],['NMOS','M1'],['R','RB']],
  [['C1:n','C2:p'],['C2:n','G:p'],['M1:g','C1:p'],['RB:p','M1:g']]);
 let {at}=findings(g);
 assert.equal(at('M1:g')?.kind,'capacitive-only');
 assert.ok(at('M1:g')?.gates.includes('M1:g'));
 assert.equal(at('C3:p')?.kind,'no-dc-path');
 g.wires.push({id:'bleed',a:pin('RB:n'),b:pin('G:p')});
 ({at}=findings(g));
 assert.equal(at('M1:g'),undefined);
 assert.equal(at('C2:p')?.kind,'capacitive-only');
});
test('a voltage source or inductor can reference a node, an ideal current source cannot, and channel paths are conditional',()=>{
 const g=fixture([['V','V1'],['I','I1'],['L','L1'],['S','S1'],['NMOS','M1'],['GND','G']],
  [['V1:n','G:p'],['I1:n','G:p'],['L1:n','G:p'],['M1:s','G:p'],['S1:n','G:p'],['I1:p','M1:g']]);
 const {at}=findings(g);
 for(const p of ['V1:p','L1:p'])assert.equal(at(p),undefined);
 assert.equal(at('I1:p')?.kind,'floating-gate');
 for(const p of ['S1:p','M1:d'])assert.equal(at(p)?.kind,'conditional');
 assert.equal(at('S1:cp')?.kind,'no-dc-path');
 g.wires=g.wires.filter(w=>w.a.device!=='V1');
 assert.equal(findings(g).at('V1:p')?.kind,'no-dc-path');
});
test('ground label on one pin is a valid reference; equal labels on the same solitary pin add no second connection',()=>{
 const g=fixture([['C','C1']],[]);
 g.labels=[{id:'a',name:'GND',anchor:pin('C1:n'),dx:0,dy:0},...['b','c'].map(id=>({id,name:'CAP',anchor:pin('C1:p'),dx:0,dy:0}))];
 const {c,at}=findings(g);
 assert.equal(at('C1:p')?.kind,'capacitive-only');
 assert.ok(c.markers.some(m=>m.kind==='unconnected'&&m.anchors[0].pin==='p'));
 assert.ok(!c.markers.some(m=>m.anchors.some(p=>p.pin==='n')));
});
test('subcircuit ports trace internal capacitance, instance-local ground binding, and external input gates',()=>{
 const core=fixture([['C','C1'],['NMOS','M1'],['GND','G1']], [['C1:n','G1:p'],['M1:g','C1:p'],['M1:b','G1:p'],['M1:s','G1:p'],['M1:d','G1:p']]);
 const def:SubcircuitDefinition={id:'cell',name:'cell',library:'test',description:'',shape:'box',devices:core.devices,wires:core.wires,
  ports:[{name:'IN',side:'left',anchor:pin('M1:g')},{name:'REF',side:'right',anchor:pin('G1:p')}]};
 const g=fixture([['GND','G1']],[]);g.definitions=[def];
 g.devices.push(newSubcircuitDevice(def,'X1',0,0),newSubcircuitDevice(def,'X2',0,300));
 g.wires.push({id:'earth',a:pin('X1:REF'),b:pin('G1:p')});
 const {at}=findings(g);
 assert.equal(at('X1:IN')?.kind,'capacitive-only');assert.deepEqual(at('X1:IN')?.gates,['X1/M1:g']);
 assert.equal(at('X2:IN')?.kind,'floating-gate');assert.equal(at('X2:REF')?.kind,'no-dc-path');
 assert.equal(findings(core,def.ports.map(p=>p.anchor)).at('M1:g'),undefined);
});
test('moving an SRAM array symbol preserves the compiled netlist, pins, labels and static DC classifications',()=>{
 const g=advancedSchematicExample('sram-array'),symbol=g.devices.find(d=>d.id==='XCELL00')!;
 const moved=transformSelection(g,[symbol.id],'move',{x:80,y:-40});
 const before=compileSchematic(g),after=compileSchematic(moved);
 assert.equal(after.netlist,before.netlist);assert.deepEqual(after.pinNodes,before.pinNodes);
 assert.deepEqual(moved.labels,g.labels);assert.deepEqual(findings(moved).results,findings(g).results);
 assert.equal(findings(schematicExample('rc')).results.length,0);
});


test('capacitive return through a switch carries the additional bias qualification',()=>{
 const g=fixture([['S','S1'],['GND','G'],['C','C1']],[['S1:n','C1:p'],['C1:n','G:p']]);
 const {at}=findings(g);
 assert.equal(at('S1:p')?.kind,'capacitive-only');assert.equal(at('S1:p')?.needsSwitchOrBias,true);
 assert.equal(at('C1:p')?.needsSwitchOrBias,false);
});
