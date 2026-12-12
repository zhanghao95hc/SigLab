import test from 'node:test';
import assert from 'node:assert/strict';
import { SimulationQueue,QueueResourceLimit } from '../server/simulationQueue.ts';
import { estimateSchematicMemory } from '../server/simulationResources.ts';
import { schematicExample } from '../src/schematic.ts';
import { displayWavePoints,nearestWavePoint,waveMetadata,waveWindowInterior } from '../src/waveDisplay.ts';

test('visible samples exclude duplicate boundaries and preserve gaps and extrema in both directions',()=>{
 for(const xs of [[],[2],[1,1,1],[0,1,1,2,2,3,4,4,5],[0,4,2,3,1,5]]){
  const vector=xs.map((x,i)=>({x,y:i===3?null:i===4?1e6:i}));
  for(const points of [vector,[...vector].reverse()]){
   const original=structuredClone(points);
   for(const [start,stop] of [[1,4],[0.1,4.5],[2,2],[-1,9],[10,12],[-2,-1]]){
    const expected=points.filter(p=>p.x>start&&p.x<stop);
    if(points.length&&points[0].x>points.at(-1)!.x)expected.reverse();
    assert.deepEqual(waveWindowInterior(points,start,stop),expected);
   }
   assert.deepEqual(points,original);
  }
 }
});
import { putSimulationArchive,readResultArchive,replaceResultArchive,setSimulationArchivePinned,validateArchive } from '../src/resultArchive.ts';

test('weighted queue waits for memory without changing FIFO or the configured parallel ceiling',async()=>{
 const queue=new SimulationQueue(32,64,{memory:()=>({maximumBytes:200,availableBytes:200})});
 const started:number[]=[],release=new Map<number,()=>void>();
 const jobs=[120,120,40].map((bytes,i)=>queue.submit(async()=>{started.push(i);await new Promise<void>(r=>release.set(i,r));return i;},1,bytes));
 assert.deepEqual(started,[0]);assert.equal(queue.summary().resources!.limited,true);
 assert.equal(queue.summary().slots,32);
 release.get(0)!();await jobs[0].completion;await new Promise(r=>setImmediate(r));
 assert.deepEqual(started,[0,1,2]);assert.equal(queue.summary().resources!.reservedBytes,160);
 release.get(1)!();release.get(2)!();await Promise.all(jobs.map(j=>j.completion));
 assert.throws(()=>queue.submit(async()=>0,1,201),QueueResourceLimit);
});

test('a memory waiting request can cancel and longer vectors receive a larger estimate',async()=>{
 const queue=new SimulationQueue(32,64,{memory:()=>({maximumBytes:200,availableBytes:0})});
 const job=queue.submit(async()=>{throw Error('must remain queued');},1,100);
 assert.equal(job.state,'waiting');const rejected=assert.rejects(job.completion,/取消/);queue.cancel(job);await rejected;
 const graph=schematicExample('rc'),small=estimateSchematicMemory(graph);
 graph.analysis.duration='10m';assert.ok(estimateSchematicMemory(graph)>small);
});

test('wave display preserves extrema and gaps while cursor lookup uses cached monotonic indexing',()=>{
 const points=Array.from({length:65536},(_,i)=>({x:i/65536,y:Math.sin(i/100)}));
 points[21345].y=100;points[50213].y=-100;
 const drawing=displayWavePoints(points);assert.ok(drawing.length<2000);
 assert.ok(drawing.includes(points[21345]));assert.ok(drawing.includes(points[50213]));
 assert.equal(points.length,65536);assert.equal(waveMetadata(points).maxY,100);
 for(const x of [0,.0045,.31,.999,1]){
  assert.equal(nearestWavePoint(points,x),points.reduce((a,b)=>Math.abs(b.x-x)<Math.abs(a.x-x)?b:a));
 }
 const descending=[...points].reverse();assert.equal(nearestWavePoint(descending,.31).x,nearestWavePoint(points,.31).x);
 const loop=[{x:0,y:0},{x:2,y:1},{x:1,y:2}];assert.equal(nearestWavePoint(loop,1),loop[2]);
 const gaps=points.map(p=>({...p,y:p.x>.4&&p.x<.6?null:p.y}));assert.ok(displayWavePoints(gaps).some(p=>p.y===null));
});

test('fixed course baselines survive temporary retention and preserve pin state through validation',async()=>{
 await replaceResultArchive([]);
 const fixture=(id:string,at:number)=>({id,at:new Date(at).toISOString(),endpoint:'/api/schematic',payload:{},result:{log:'fixture',netlist:'fixture'}});
 await putSimulationArchive(fixture('baseline',0));await setSimulationArchivePinned('baseline',true);
 for(let i=1;i<=25;i++)await putSimulationArchive(fixture('temporary-'+i,i*1000));
 const rows=await readResultArchive();assert.equal(rows.length,21);assert.equal(rows.find(r=>r.id==='baseline')!.pinned,true);
 assert.equal(validateArchive(rows).find(r=>r.id==='baseline')!.pinned,true);
 await setSimulationArchivePinned('baseline',false);await putSimulationArchive(fixture('last',27000));
 assert.equal((await readResultArchive()).some(r=>r.id==='baseline'),false);
 await replaceResultArchive([]);
});
