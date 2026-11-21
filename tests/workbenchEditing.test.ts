import test from 'node:test';
import assert from 'node:assert/strict';
import { compileSchematic, pins, schematicExample, validateSchematic } from '../src/schematic.ts';
import { boxSelection, copySelection, deleteSelection, transformSelection } from '../src/workbenchEditing.ts';
import { defaultWorkspaceLayout, validateWorkspaceLayout } from '../src/workbenchLayout.ts';

test('marquee selection requires complete symbol bounds and is direction independent',()=>{
 const g=schematicExample('rc'),r=g.devices.find(d=>d.id==='R1')!;assert.deepEqual(boxSelection(g,{x:r.x-50,y:r.y-50},{x:r.x+50,y:r.y+50}),['R1']);assert.deepEqual(boxSelection(g,{x:r.x+50,y:r.y+50},{x:r.x-50,y:r.y-50}),['R1']);assert.deepEqual(boxSelection(g,{x:r.x-5,y:r.y-5},{x:r.x+5,y:r.y+5}),[]);
});
test('group movement translates internal routes while preserving every terminal and netlist',()=>{
 const g=schematicExample('rc'),ids=g.devices.map(d=>d.id);g.wires[0].points=[{x:400,y:80},{x:500,y:80}];const before=JSON.stringify(g),next=transformSelection(g,ids,'move',{x:100,y:60});assert.equal(JSON.stringify(g),before);assert.equal(next.wires[0].points![0].x,500);assert.equal(next.wires[0].points![0].y,140);assert.deepEqual(next.wires.map(w=>[w.a,w.b]),g.wires.map(w=>[w.a,w.b]));assert.equal(compileSchematic(next).netlist,compileSchematic(g).netlist);
});
test('mirror and rotate preserve physical pin identities and geometry',()=>{
 const g=schematicExample('mos'),ids=g.devices.map(d=>d.id),m=transformSelection(g,ids,'mirror'),r=transformSelection(m,ids,'rotate');assert.equal(compileSchematic(g).netlist,compileSchematic(r).netlist);const original=g.devices.find(d=>d.id==='MN1')!,mirrored=m.devices.find(d=>d.id==='MN1')!;assert.equal(pins(original).find(p=>p.pin==='g')!.x-original.x,-(pins(mirrored).find(p=>p.pin==='g')!.x-mirrored.x));assert.ok(validateSchematic(m).devices.find(d=>d.id==='MN1')!.mirror);assert.throws(()=>validateSchematic({...g,devices:g.devices.map(d=>({...d,mirror:'yes'}))}));
});
test('group transformations reject out of bounds without mutating the original',()=>{const g=schematicExample('rc'),before=JSON.stringify(g);assert.throws(()=>transformSelection(g,g.devices.map(d=>d.id),'move',{x:99999,y:0}),/坐标范围/);assert.equal(JSON.stringify(g),before);});
test('copy duplicates only internal wires and renames ordinary labels as independent networks',()=>{
 const g=schematicExample('rc');g.labels=[{id:'out1',name:'OUT',anchor:{device:'C1',pin:'p'},dx:12,dy:-16},{id:'out2',name:'OUT',anchor:{device:'R1',pin:'p'},dx:12,dy:-16}];const copy=copySelection(g,['R1','C1']);assert.equal(copy.graph.devices.length,g.devices.length+2);assert.equal(copy.graph.wires.length,g.wires.length+1);assert.deepEqual(copy.graph.labels!.slice(-2).map(l=>l.name),['OUT_copy1','OUT_copy1']);assert.ok(compileSchematic(copy.graph).nodes.includes('OUT_copy1'));assert.notEqual(compileSchematic(copy.graph).pinNodes['C1:p'],compileSchematic(copy.graph).pinNodes[copy.ids[1]+':p']);assert.ok(copy.graph.wires.at(-1)!.a.device!==g.wires[1].a.device);assert.ok(validateSchematic(copy.graph));
});
test('copy handles case-insensitive ID/label collisions and rejects capacity overflow atomically',()=>{
 const g=schematicExample('rc');g.labels=[{id:'l',name:'out_copy1',anchor:{device:'C1',pin:'p'},dx:0,dy:0},{id:'l2',name:'OUT',anchor:{device:'R1',pin:'p'},dx:0,dy:0}];const c=copySelection(g,['R1']);assert.equal(c.graph.labels!.at(-1)!.name,'OUT_copy2');const big={...g,devices:Array.from({length:80},(_,i)=>({...g.devices[1],id:'V'+i}))};assert.throws(()=>copySelection(big,['V0']),/超出/);assert.equal(big.devices.length,80);
});
test('group delete removes dangling wires and labels without touching outside devices',()=>{const g=schematicExample('rc');g.labels=[{id:'l',name:'OUT',anchor:{device:'C1',pin:'p'},wire:'w2',at:.5,dx:12,dy:0}];const next=deleteSelection(g,['R1','C1']);assert.equal(next.devices.length,2);assert.ok(next.wires.every(w=>!['R1','C1'].includes(w.a.device)&&!['R1','C1'].includes(w.b.device)));assert.equal(next.labels!.length,0);});
test('workspace layout is bounded and independent of circuit data',()=>{assert.deepEqual(validateWorkspaceLayout(defaultWorkspaceLayout),defaultWorkspaceLayout);assert.throws(()=>validateWorkspaceLayout({...defaultWorkspaceLayout,ratio:NaN}));assert.throws(()=>validateWorkspaceLayout({...defaultWorkspaceLayout,mode:'external'}));});
