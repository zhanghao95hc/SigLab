import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildId } from '../src/buildInfo.ts';
import { sampleAt, defaultOutput, computeOutput, outputCsv, clipWave } from '../src/workbenchWaveforms.ts';
import { waveWindowInterior, displayWavePoints } from '../src/waveDisplay.ts';

// Optional reference is a trusted local source tree. Run the same input on both
// versions in alternating order to reduce the effect of changing machine load.
const referencePath=process.argv.find(arg=>arg.startsWith('--reference='))?.slice('--reference='.length);
const loadReference=file=>import(pathToFileURL(resolve(referencePath,'src',file)).href);
const reference=referencePath?{
  ...await loadReference('workbenchWaveforms.ts'),
  ...await loadReference('waveDisplay.ts'),
  ...await loadReference('buildInfo.ts'),
}:null;

// Measure only the vector operations. Correctness is mandatory, timing is diagnostic.
function compare(name, baseline, optimized, check) {
  const runs = [[], []];
  for (let round = 0; round < 9; round++) {
    const values = [];
    for (const index of round % 2 ? [1, 0] : [0, 1]) {
      const run = index ? optimized : baseline;
      const start = performance.now();
      values[index] = run();
      if (round >= 2) runs[index].push(performance.now() - start);
    }
    check?.(values[1]);
    assert.deepEqual(values[0], values[1],name+' changed the result');
  }
  const [baselineMs, optimizedMs] = runs.map(samples => +samples.sort((a, b) => a - b)[3].toFixed(3));
  return { name, baselineMs, optimizedMs };
}

const descending = Array.from({ length: 10001 }, (_, i) => ({ x: 10000 - i, y: Math.sin(i / 32) }));
const queries = Array.from({ length: 3000 }, (_, i) => i * 7919 % 10000 + 0.375);
const lookup = compare('3000 descending cursor queries',
  () => queries.map(x => sampleAt([...descending].reverse(), x)),
  () => queries.map(x => sampleAt(descending, x)));

const points = Array.from({ length: 65536 }, (_, x) => ({ x, y: x % 233 ? Math.cos(x) : null }));
const starts = Array.from({ length: 1000 }, (_, i) => i * 131 % 65000);
const windows = compare('1000 windows of 256 samples',
  () => starts.map(start => points.filter(p => p.x > start && p.x < start + 257)),
  () => starts.map(start => waveWindowInterior(points, start, start + 257)));

function measure(name,run,check,previous) {
  if(reference)return compare(name,()=>previous(reference),run,check);
  const times=[];
  for(let i=0;i<9;i++){
    const start=performance.now();
    const value=run();
    if(i>=2)times.push(performance.now()-start);
    check(value);
  }
  return {name,medianMs:+times.sort((a,b)=>a-b)[3].toFixed(3)};
}
const nodes=Array.from({length:24},(_,i)=>'node'+i);
const rows=Array.from({length:65536},(_,i)=>[i,...nodes.map((_,j)=>Math.sin(i/31+j))]);
const result={nodes,rows,analysis:{kind:'tran'}};
const spec={...defaultOutput(nodes.at(-1)),negative:nodes.at(-2),measure:'rms'};
const output=computeOutput(result,spec);
const projection=measure('65536-point differential TRAN + RMS',()=>computeOutput(result,spec),o=>{
  assert.equal(o.points[1200].y,rows[1200][24]-rows[1200][23]);
  assert.ok(Number.isFinite(o.value));
},prior=>prior.computeOutput(result,spec));
const referenceCsv=['output,expression,unit,x,y',...output.points.map(p=>['"'+spec.label+'"','"'+output.expression+'"','"V"',p.x,p.y].join(','))].join('\n');
const csv=measure('65536 complete CSV rows',()=>outputCsv([output]),value=>assert.equal(value,referenceCsv),prior=>prior.outputCsv([output]));
const clip=measure('250 measurement clips spanning 255 sample intervals',()=>starts.slice(0,250).map(start=>clipWave(output.points,start+.5,start+255.5)),values=>{
  for(const [i,window] of values.entries()){
    assert.equal(window.length,257);
    assert.equal(window[0].y,sampleAt(output.points,starts[i]+.5));
    assert.equal(window.at(-1).y,sampleAt(output.points,starts[i]+255.5));
  }
},prior=>starts.slice(0,250).map(start=>prior.clipWave(output.points,start+.5,start+255.5)));
function draw(envelope){
  let visible;
  for(let i=0;i<50;i++)visible=envelope(output.points);
  return visible;
}
const drawing=measure('65536-point display envelope x 50',()=>draw(displayWavePoints),value=>{
  assert.ok(value.length<=1800);
  assert.equal(value[0],output.points[0]);
  assert.equal(value.at(-1),output.points.at(-1));
},prior=>draw(prior.displayWavePoints));
console.log(JSON.stringify({buildId,referenceBuildId:reference?.buildId,node:process.version,platform:process.platform,warmups:2,medianOf:7,lookup,windows,projection,csv,clip,drawing},null,2));
