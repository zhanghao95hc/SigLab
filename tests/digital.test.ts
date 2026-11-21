import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaults,validateParams } from '../src/models.ts';
import { digitalModel,digitalChallenge,logicValue,measureDigital,sarControlTrace } from '../src/digital.ts';
import type { DigitalRow } from '../src/digital.ts';
import { digitalDevices,makeDigitalNetlist } from '../src/digitalNetlist.ts';
import { validateCourseParams,validateExperiments } from '../src/storage.ts';
const p=defaults.digital,near=(a:number,b:number)=>assert.ok(Math.abs(a-b)<1e-9,`${a} != ${b}`);
test('digital truth tables exhaust every input and MOS terminal topology matches the generated netlist',()=>{
  const expected=[[1,1,0,0],[1,1,1,0],[1,0,0,0]];
  for(let gate=0;gate<3;gate++)for(let a=0;a<2;a++)for(let b=0;b<2;b++)assert.equal(logicValue(gate,a,b),expected[gate][a*2+b]);
  for(let gate=0;gate<3;gate++){const cfg={...p,gate},devices=digitalDevices(cfg),netlist=makeDigitalNetlist(cfg);
    assert.equal(devices.length,gate?4:2);for(const d of devices)assert.ok(netlist.includes(`${d.id} ${d.d} ${d.g} ${d.s} ${d.b}`));
  }
});
test('digital RC and capacitor supply energy obey scaling; sizing does not invent parasitic power',()=>{
  const m=digitalModel(p),cap=digitalModel({...p,load:100}),size=digitalModel({...p,wn:4}),slow=digitalModel({...p,clock:4});
  near(m.phl,Math.LN2*50e-15/(200e-6*2*1.4)*1e9);near(m.energyPj,.162);near(m.powerUw,20.25);
  near(cap.phl,2*m.phl);near(cap.powerUw,2*m.powerUw);near(size.phl,m.phl/2);near(size.powerUw,m.powerUw);near(slow.powerUw,m.powerUw/2);
  near(digitalModel({...p,gate:1}).phl,2*m.phl);near(digitalModel({...p,gate:2}).plh,2*m.plh);
});
test('clock skew trades setup for hold; a slower clock cannot repair hold',()=>{
  const m=digitalModel(p),skew=digitalModel({...p,skew:.2}),slow=digitalModel({...p,skew:.2,clock:10});
  near(m.setup,.68);near(m.hold,.13);near(skew.setup,m.setup+.2);near(skew.hold,m.hold-.2);near(slow.hold,skew.hold);
  assert.ok(skew.hold<0&&slow.hold<0);assert.ok(digitalChallenge(p).pass);assert.ok(!digitalChallenge({...p,logic:3}).pass);
});
test('SAR controller exhaustively converts eight bits and writes only after DONE',()=>{
  for(let code=0;code<256;code++){const trace=sarControlTrace((code+.25)/256);
    assert.equal(trace.filter(r=>r.state==='COMPARE').length,8);assert.equal(trace.filter(r=>r.we).length,1);
    assert.equal(trace.at(-1)!.code,code);assert.equal(trace.at(-1)!.state,'STORE');assert.equal(trace.at(-2)!.state,'DONE');
    assert.ok(trace.filter(r=>r.state==='SETTLE').every(r=>r.cmp===null&&r.we===0));
  }
  assert.equal(sarControlTrace(.63).at(-1)!.code,161);assert.equal(sarControlTrace(0).at(-1)!.code,0);
});
test('digital measurements interpolate crossings and preserve undefined delay and signed energy',()=>{
  const rows:DigitalRow[]=[[0,0,0,1.8,1e-6],[1,0,0,1.8,1e-6],[2,1.8,0,1.8,1e-6],[3,1.8,0,0,1e-6],[4,1.8,0,0,1e-6],[5,0,0,0,1e-6],[6,0,0,1.8,1e-6],[10,0,0,1.8,1e-6]];
  const m=measureDigital(rows,p);near(m.phl!,1);near(m.plh!,1);near(m.rise!,.8);near(m.fall!,.8);near(m.energyPj,.018);
  const flat=rows.map(r=>[r[0],r[1],r[2],1.8,-1e-6] as DigitalRow),f=measureDigital(flat,p);
  assert.equal(f.phl,null);assert.equal(f.plh,null);near(f.energyPj,-.018);near(f.peakUa,0);
});
test('digital migration adds defaults, records round-trip and rejects unsafe parameter values',()=>{
  for(const invalid of [{gate:.5},{a:2},{load:0},{slew:NaN},{clock:Infinity},{foreign:1}])assert.throws(()=>validateParams('digital',invalid));
  const old=Object.fromEntries(Object.entries(defaults).filter(([id])=>id!=='digital'));
  assert.deepEqual(validateCourseParams(old).digital,p);assert.deepEqual(validateCourseParams(old).sram,defaults.sram);
  const record={id:'digital',lesson:'digital',modelVersion:1,params:p,at:'2026-10-11T00:00:00Z',note:'setup and hold'};
  assert.deepEqual(validateExperiments(JSON.parse(JSON.stringify([record])))[0].params,p);
});
