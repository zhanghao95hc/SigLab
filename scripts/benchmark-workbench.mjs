import { performance } from 'node:perf_hooks';
import { createServer } from 'node:http';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import { SimulationQueue } from '../server/simulationQueue.ts';
import { estimateSchematicMemory,localMemoryBudget } from '../server/simulationResources.ts';
import { simulateSchematic } from '../server/schematicSpice.ts';
import { mismatchPvtExample } from '../src/calculatorBatchExamples.ts';
import { pvtJob } from '../src/workbenchPvt.ts';
import { evaluateCalculation } from '../src/waveCalculator.ts';
import { displayWavePoints,nearestWavePoint,waveMetadata } from '../src/waveDisplay.ts';
import { buildId } from '../src/buildInfo.ts';

const output=process.argv[2]||'.runtime/benchmark-workbench.json';
const benches=mismatchPvtExample().benches;
const cases=benches.map(bench=>({name:bench.name,graph:pvtJob(bench,{corner:'TT',voltage:1.8,temperature:27}).graph,calculation:bench.calculations.at(-1)}));
const report={buildId,platform:process.platform+'-'+process.arch,workload:cases.map(c=>c.name),pointsPerRound:32,rounds:[]};
const expected=new Map();
for(const parallelism of [1,4,8,16,32]){
 const queue=new SimulationQueue(parallelism,64,{memory:localMemoryBudget});
 const server=createServer((_req,res)=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(queue.summary()));});
 server.listen(0,'127.0.0.1');await once(server,'listening');
 const origin='http://127.0.0.1:'+server.address().port;
 let peakRss=0,peakRunning=0,pinging=false;
 const latency=[];
 const timer=setInterval(()=>{
  peakRss=Math.max(peakRss,process.memoryUsage().rss);peakRunning=Math.max(peakRunning,queue.summary().running);
  if(!pinging){pinging=true;const at=performance.now();void fetch(origin).then(r=>r.json()).then(()=>latency.push(performance.now()-at)).finally(()=>pinging=false);}
 },100);
 const start=performance.now();
 try{
  await Promise.all(Array.from({length:32},(_,i)=>{
   const c=cases[i%cases.length];
   return queue.submit(async()=>{
    const result=await simulateSchematic(c.graph),metric=evaluateCalculation(result,c.calculation);
    if(metric.value===null)throw Error(metric.message);
    const baseline=expected.get(c.name);
    if(baseline===undefined)expected.set(c.name,metric.value);
    else if(Math.abs(metric.value-baseline)>Math.max(1e-12,Math.abs(baseline)*1e-8))throw Error('Concurrency changed '+c.name);
   },1,estimateSchematicMemory(c.graph)).completion;
  }));
 }finally{clearInterval(timer);server.close();}
 const elapsedMs=performance.now()-start;
 latency.sort((a,b)=>a-b);
 const round={parallelism,peakRunning,elapsedMs,solvesPerSecond:32/(elapsedMs/1000),parentPeakRssBytes:peakRss,healthP95Ms:latency.length?latency[Math.floor((latency.length-1)*.95)]:null};
 report.rounds.push(round);console.log(JSON.stringify(round));
}
const points=Array.from({length:65536},(_,i)=>({x:i/65536,y:Math.sin(i/100)}));
const queries=Array.from({length:2000},(_,i)=>(i*.61803398875)%1);
let at=performance.now();const original=queries.map(x=>points.reduce((a,b)=>Math.abs(b.x-x)<Math.abs(a.x-x)?b:a));const linearMs=performance.now()-at;
waveMetadata(points);at=performance.now();const indexed=queries.map(x=>nearestWavePoint(points,x));const indexedMs=performance.now()-at;
if(indexed.some((p,i)=>p!==original[i]))throw Error('Cursor result changed');
report.cursor={samples:points.length,queries:queries.length,linearMs,indexedMs,displayPoints:displayWavePoints(points).length};
await fs.mkdir(new URL('../.runtime/',import.meta.url),{recursive:true});await fs.writeFile(output,JSON.stringify(report,null,2));
console.log('BENCHMARK_PASS '+output);
