import { performance } from 'node:perf_hooks';
import { createServer } from 'node:http';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import { dirname } from 'node:path';
import { availableParallelism } from 'node:os';
import { SimulationQueue } from '../server/simulationQueue.ts';
import { estimateSchematicMemory,localMemoryBudget } from '../server/simulationResources.ts';
import { simulateSchematic } from '../server/schematicSpice.ts';
import { mismatchPvtExample } from '../src/calculatorBatchExamples.ts';
import { pvtJob } from '../src/workbenchPvt.ts';
import { evaluateCalculation } from '../src/waveCalculator.ts';
import { displayWavePoints,nearestWavePoint,waveMetadata } from '../src/waveDisplay.ts';
import { buildId } from '../src/buildInfo.ts';

const args=process.argv.slice(2);
const output=args.find(arg=>!arg.startsWith('--'))||'.runtime/benchmark-workbench.json';
const levels=(args.find(arg=>arg.startsWith('--parallelism='))?.slice('--parallelism='.length)??'1,2,4,8,16,32').split(',').map(Number);
if(args.some(arg=>arg.startsWith('--')&&!arg.startsWith('--parallelism='))||new Set(levels).size!==levels.length||
   levels.some(n=>!Number.isInteger(n)||n<1||n>32))throw Error('Use --parallelism=1,2,4 with unique values from 1 to 32.');
const benches=mismatchPvtExample().benches;
const cases=benches.map(bench=>({name:bench.name,graph:pvtJob(bench,{corner:'TT',voltage:1.8,temperature:27}).graph,calculation:bench.calculations.at(-1)}));
const report={buildId,node:process.version,platform:process.platform+'-'+process.arch,availableParallelism:availableParallelism(),
 memoryBudgetBytes:localMemoryBudget().maximumBytes,workload:cases.map(c=>c.name),pointsPerRound:32,rounds:[]};
const expected=new Map();
for(const parallelism of levels){
 const queue=new SimulationQueue(parallelism,64,{memory:localMemoryBudget});
 const server=createServer((_req,res)=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(queue.summary()));});
 server.listen(0,'127.0.0.1');await once(server,'listening');
 const origin='http://127.0.0.1:'+server.address().port;
 let peakRss=0,peakRunning=0,firstCompletedMs=null,ping=null;
 const latency=[];
 function sample(){
  peakRss=Math.max(peakRss,process.memoryUsage().rss);
  peakRunning=Math.max(peakRunning,queue.summary().running);
 }
 // This endpoint measures the responsiveness of the queue process only.
 async function heartbeat(){
  const at=performance.now();
  const response=await fetch(origin,{signal:AbortSignal.timeout(5000)});
  if(!response.ok)throw Error('Queue heartbeat failed');
  await response.json();
  latency.push(performance.now()-at);
 }
 let failure;
 const timer=setInterval(()=>{
  sample();
  if(!ping)ping=heartbeat().catch(error=>{failure=error;}).finally(()=>{ping=null;});
 },100);
 const start=performance.now();let elapsedMs;
 try{
  await Promise.all(Array.from({length:32},(_,i)=>{
   const c=cases[i%cases.length];
   return queue.submit(async()=>{
    sample();
    const result=await simulateSchematic(c.graph),metric=evaluateCalculation(result,c.calculation);
    firstCompletedMs??=performance.now()-start;
    sample();
    if(metric.value===null)throw Error(metric.message);
    const baseline=expected.get(c.name);
    if(baseline===undefined)expected.set(c.name,metric.value);
    else if(Math.abs(metric.value-baseline)>Math.max(1e-12,Math.abs(baseline)*1e-8))throw Error('Concurrency changed '+c.name);
   },1,estimateSchematicMemory(c.graph)).completion;
  }));
  elapsedMs=performance.now()-start;
 }finally{clearInterval(timer);await ping;server.close();}
 if(failure)throw failure;
 latency.sort((a,b)=>a-b);
 const round={parallelism,peakRunning,firstCompletedMs,elapsedMs,solvesPerSecond:32/(elapsedMs/1000),
  parentPeakRssBytes:peakRss,healthSamples:latency.length,healthP95Ms:latency.length?latency[Math.ceil(latency.length*.95)-1]:null};
 report.rounds.push(round);console.log(JSON.stringify(round));
}
const points=Array.from({length:65536},(_,i)=>({x:i/65536,y:Math.sin(i/100)}));
const queries=Array.from({length:2000},(_,i)=>(i*.61803398875)%1);
let at=performance.now();const original=queries.map(x=>points.reduce((a,b)=>Math.abs(b.x-x)<Math.abs(a.x-x)?b:a));const linearMs=performance.now()-at;
waveMetadata(points);at=performance.now();const indexed=queries.map(x=>nearestWavePoint(points,x));const indexedMs=performance.now()-at;
if(indexed.some((p,i)=>p!==original[i]))throw Error('Cursor result changed');
report.cursor={samples:points.length,queries:queries.length,linearMs,indexedMs,displayPoints:displayWavePoints(points).length};
await fs.mkdir(dirname(output),{recursive:true});await fs.writeFile(output,JSON.stringify(report,null,2));
console.log('BENCHMARK_PASS '+output);
