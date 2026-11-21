import test from 'node:test';
import assert from 'node:assert/strict';
import { compileSchematic, schematicExample, validateSchematic } from '../src/schematic.ts';
import type { MosOperatingPoint } from '../src/schematic.ts';
import { advancedSchematicExample } from '../src/schematicExamples.ts';
import { mosDimensions, mosPerformance, formatMosValue } from '../src/schematicMos.ts';

test('legacy MOS documents and nested library definitions migrate nf/m to one',()=>{
 for(const g of [schematicExample('mos'),advancedSchematicExample('sc-integrator')]){
  for(const d of [...g.devices,...g.definitions?.flatMap(d=>d.devices)||[]]){delete d.values.nf;delete d.values.m;}
  const r=validateSchematic(g),mos=[...r.devices,...r.definitions?.flatMap(d=>d.devices)||[]].filter(d=>['NMOS','PMOS'].includes(d.kind));
  assert.ok(mos.length);for(const d of mos){assert.equal(d.values.nf,'1');assert.equal(d.values.m,'1');}
 }
});
test('finger width and native multiplicity are compiled with distinct semantics',()=>{
 const g=schematicExample('mos'),d=g.devices.find(d=>d.id==='MN1')!;Object.assign(d.values,{w:'2u',l:'.5u',nf:'4',m:'3'});
 const c=compileSchematic(g),line=c.netlist.split('\n').find(l=>l.startsWith('M_MN1 '))!;
 assert.match(line,/W=0.000008 L=5e-7 M=3/);assert.equal(mosDimensions(d)!.totalWidth,24e-6);assert.equal(mosDimensions(d)!.ratio,4);
 assert.ok(c.netlist.indexOf('wrdata mos-0.dat')<c.netlist.indexOf('ac dec'));
});
test('nf/m reject fractional, zero, negative, excessive and injected values',()=>{
 for(const key of ['nf','m'])for(const value of ['0','-1','1.5','1025','NaN','Infinity','1\nquit','',null]){
  const g=schematicExample('mos');g.devices.find(d=>d.id==='MN1')!.values[key]=value as string;assert.throws(()=>validateSchematic(g),`${key}=${value}`);
 }
 const g=schematicExample('mos');Object.assign(g.devices.find(d=>d.id==='MN1')!.values,{w:'.1',nf:'2'});assert.throws(()=>validateSchematic(g),/总宽度/);
});
test('equivalent total W still preserves per-finger dimensions in the snapshot signature',()=>{
 const g=schematicExample('mos'),d=g.devices.find(d=>d.id==='MN1')!;Object.assign(d.values,{w:'10u',nf:'2'});const a=compileSchematic(g);
 Object.assign(d.values,{w:'5u',nf:'4'});const b=compileSchematic(g);
 const mosLine=(s:string)=>s.split('\n').find(l=>l.startsWith('M_MN1 '));
 assert.equal(mosLine(a.netlist),mosLine(b.netlist));assert.notEqual(a.netlist,b.netlist);
 assert.equal(b.mosDevices[0].device.values.w,'5u');assert.equal(b.mosDevices[0].device.values.nf,'4');
});
test('MOS extraction names instances unambiguously and uses physical differential voltages',()=>{
 const c=compileSchematic(advancedSchematicExample('sc-integrator'));
 assert.equal(c.mosDevices.length,5);assert.equal(c.mosDevices[0].path,'XOTA1/MN1');assert.equal(c.mosDevices[0].spiceName,'m.x_xota1.m_mn1');
 assert.match(c.mosDevices[0].nodes.s,/x_xota1\.n_tail/i);assert.ok(!c.netlist.includes('v(0)'));assert.match(c.netlist,/let __sl_op_vgs = v\(VCM\) - v\(x_xota1.n_TAIL\)/);
});
test('PMOS and NMOS operating region use polarity and never label cutoff/reverse as saturated',()=>{
 const d=schematicExample('inverter').devices.find(d=>d.id==='MP1')!;
 const op:MosOperatingPoint={path:'MP1',spiceName:'m_mp1',device:d,values:{id:-20e-6,gm:200e-6,gds:2e-6,gmbs:40e-6,vgs:-.7,vds:-.8,vbs:0,von:-.45,vdsat:-.25}};
 const p=mosPerformance(op);assert.equal(p.region,'饱和区');assert.ok(Math.abs(p.margin!-.55)<1e-12);assert.equal(p.ro,500000);assert.equal(p.gmId,10);assert.ok(Math.abs(p.intrinsicGain!-100)<1e-10);
 op.values.vds=-.1;assert.equal(mosPerformance(op).region,'线性区');op.values.vgs=-.2;assert.equal(mosPerformance(op).region,'截止区');assert.equal(mosPerformance(op).margin,null);
 op.values.vds=.3;assert.equal(mosPerformance(op).region,'反向工作');assert.equal(mosPerformance(op).overdrive,null);
 op.values.id=0;op.values.gds=0;assert.equal(mosPerformance(op).gmId,null);assert.equal(mosPerformance(op).ro,null);
 op.values.vgs=0;op.values.vds=.009;assert.equal(mosPerformance(op).region,'截止区');
});
test('incomplete property edits do not crash annotations; SI values preserve signs and unavailable data',()=>{
 const d=schematicExample('mos').devices.find(d=>d.id==='MN1')!;d.values.w='';assert.equal(mosDimensions(d),null);
 assert.equal(formatMosValue(-.0002,'A'),'-200 µA');assert.equal(formatMosValue(null,'Ω'),'—');assert.equal(formatMosValue(Infinity),'—');assert.equal(formatMosValue(0,'S'),'0 S');
});
