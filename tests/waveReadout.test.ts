import test from 'node:test';
import assert from 'node:assert/strict';
import {adjacentSample,revealCoordinate} from '../src/waveTracks.ts';
import {displayWavePoints,displayWaveWindow,nearestWavePoint,wavePath} from '../src/waveDisplay.ts';
import {clipWave,computeOutput,defaultOutput,outputCsv} from '../src/workbenchWaveforms.ts';
import type {CircuitResult} from '../src/schematic.ts';

test('sample stepping uses the displayed direction, skips ties and stops at both boundaries',()=>{
 const data=[[1],[2],[2],[3],[5]];
 for(const rows of [data,[...data].reverse()]){
  assert.equal(adjacentSample(rows,1,-1),undefined);
  assert.equal(adjacentSample(rows,5,1),undefined);
  assert.equal(adjacentSample(rows,2,1),3);
  assert.equal(adjacentSample(rows,2,-1),1);
  assert.equal(adjacentSample(rows,2.3,-1),2);
  assert.equal(adjacentSample(rows,2.3,1),3);
 }
 assert.equal(adjacentSample([],0,1),undefined);
});

test('placing a cursor beyond the visible interval preserves a linear or logarithmic zoom',()=>{
 const interval:[number,number]=[10,100],domain:[number,number]=[1,10000];
 assert.equal(revealCoordinate(12,interval,domain,false),interval);
 assert.deepEqual(revealCoordinate(2,interval,domain,false),[1,91]);
 assert.deepEqual(revealCoordinate(1,interval,domain,true),[1,10]);
 assert.deepEqual(revealCoordinate(9800,interval,domain,true),[1000,10000]);
});

test('the envelope preserves both sides of every gap and each pulse inside a single bucket',()=>{
 const ys=[0,3,60,1,2,null,null,10,20,-3,4,null,7,null,0,100,0];
 const points=ys.map((y,x)=>({x,y}));
 const visible=displayWavePoints(points,4);
 assert.deepEqual(visible.map(p=>p.x),[0,2,4,5,6,7,8,9,10,11,12,13,14,15,16]);
 assert.deepEqual(displayWavePoints([...points].reverse(),4),[...visible].reverse());
 const path=wavePath(visible,x=>x,y=>y);
 assert.equal(path.match(/M/g)?.length,4);
 assert.ok(!/null|NaN/.test(path));
 assert.ok(path.includes('M12.00,7.00 h0'),'one isolated sample should have a drawable stroke');
 const allMissing=Array.from({length:5000},(_,x)=>({x,y:null}));
 assert.deepEqual(displayWavePoints(allMissing),[allMissing[0],allMissing.at(-1)]);
});

test('duplicate samples at a displayed edge remain visible and nearest ties return the first original row',()=>{
 const points=[0,1,1,1,1,2,3,3,3,3,4].map((x,y)=>({x,y}));
 for(const rows of [points,[...points].reverse()]){
  for(const x of [-1,0,1,1.1,1.5,2.9,3,3.5,4,5]){
   assert.equal(nearestWavePoint(rows,x),rows.reduce((a,b)=>Math.abs(b.x-x)<Math.abs(a.x-x)?b:a));
  }
  const crop=displayWaveWindow(rows,1,3);
  assert.deepEqual(crop.filter(p=>p.x===1||p.x===3),rows.filter(p=>p.x===1||p.x===3));
 }
});

test('window extraction respects descending, duplicated, missing and logarithmic samples',()=>{
 const points=[{x:100,y:4},{x:10,y:2},{x:10,y:1},{x:1,y:0}];
 assert.deepEqual(clipWave(points,1,10,true),[{x:1,y:0},{x:10,y:1}]);
 const partial=clipWave(points,Math.sqrt(10),Math.sqrt(1000),true);
 assert.deepEqual(partial.map(p=>p.y),[.5,1,2,3]);
 assert.deepEqual(clipWave([{x:0,y:0},{x:1,y:null},{x:2,y:1}],.5,1.5).map(p=>p.y),[null,null,null]);
});

test('differentials, signed currents, AC references and quoted full CSV values survive column preselection',()=>{
 const result={nodes:['in','out','ref'],rows:[[0,1,4,2],[1,3,2,1]],analysis:{kind:'tran'},branchCurrents:{sources:['V1'],rows:[[0,-2],[1,3]]}} as CircuitResult;
 const spec={...defaultOutput('out'),negative:'in',label:'=A,"B"'};
 const diff=computeOutput(result,spec),current=computeOutput(result,{...spec,kind:'current',positive:'V1'});
 assert.deepEqual(diff.points.map(p=>p.y),[3,-1]);
 assert.deepEqual(current.points.map(p=>p.y),[-2,3]);
 assert.deepEqual(computeOutput(result,{...spec,positive:'0'}).points.map(p=>p.y),[-1,-3]);
 const ac={...result,analysis:{...result.analysis,kind:'ac' as const},rows:[[1,3,1,8,4,1,0],[2,0,0,1,0,0,0]]};
 const gain=computeOutput(ac,{...spec,kind:'gain',reference:'in,ref',display:'real'});
 assert.deepEqual(gain.points.map(p=>p.y),[2.6,null]);
 const csv=outputCsv([{...diff,points:[...diff.points,{x:2,y:null}]}]);
 assert.equal(csv,['output,expression,unit,x,y',...['0,3','1,-1','2,'].map(s=>'"\'=A,""B""","V(out,in)","V",'+s)].join('\n'));
});
