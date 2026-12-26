import test from 'node:test';
import assert from 'node:assert/strict';
import { resampleWave } from '../src/spectralAnalysis.ts';
import { computeOutput,defaultOutput } from '../src/workbenchWaveforms.ts';
import { measureCalculations } from '../src/batchCalculations.ts';
import { courseModelSignals } from '../src/courseSignals.ts';
import { defaults } from '../src/models.ts';
import type { CircuitResult } from '../src/schematic.ts';
import type { CalcDefinition } from '../src/waveCalculationSpec.ts';

test('FFT excludes gaps and invalid amplitudes outside the interpolation support',()=>{
 const clean=Array.from({length:129},(_,i)=>({x:.25+i/256,y:Math.sin(i*.2)}));
 const samples=[{x:0,y:null},...clean,{x:1,y:NaN}];
 assert.deepEqual(resampleWave(samples,.25,.75,64),resampleWave(clean,.25,.75,64));
 assert.throws(()=>resampleWave(samples,.24,.75,64),/有效/);
 samples[30].y=null;
 assert.throws(()=>resampleWave(samples,.25,.75,64),/有效/);
 assert.throws(()=>resampleWave([{x:0,y:1},{x:.1,y:1},{x:.1,y:2},{x:1,y:1}],0,1,64),/递增/);
});
test('course measurement follows fin unless coherent adjustment is explicitly requested',()=>{
 const p={...defaults.sampling,fs:500,fin:1};
 const original=courseModelSignals('sampling',p);
 assert.equal(original.fundamental,1000);
 assert.equal(original.rows[1][1],.5+.45*Math.cos(2*Math.PI/500));
 const adjusted=courseModelSignals('sampling',p,'coherent');
 assert.equal(adjusted.fundamental,1464.84375);
 assert.equal(adjusted.tone?.requestedHz,1000);
 assert.equal(adjusted.tone?.actualHz,1464.84375);
 assert.equal(p.fin,1);
});
const calc:CalcDefinition={id:'calc',name:'Direct',formula:'V(OUT)',level:'0',analysis:'dc',projection:'real',metric:'last',lower:'0',upper:'2'};
test('DC full scan uses the last solve, explicit range uses the right boundary, old protocols replay original semantics',()=>{
 for(const sign of [1,-1]){
  const s={analysis:{kind:'dc'},nodes:['OUT'],rows:[sign,0,-sign].map(x=>[x,x])} as CircuitResult;
  const output=computeOutput(s,{...defaultOutput('OUT'),lower:'0',upper:'2'});
  const [result]=measureCalculations(s,[calc]);
  assert.equal(result.value,-sign);assert.equal(result.marker,-sign);assert.equal(result.status,output.status);
  assert.equal(measureCalculations(s,[{...calc,window:{mode:'range',start:'-.5',stop:'.5'}}])[0].value,.5);
  for(const v of ['v1','v2']){
   const historical={...s,provenance:{measurementVersion:'signal-lab-measurements-'+v}} as CircuitResult;
   assert.equal(measureCalculations(historical,[calc])[0].value,1);
  }
 }
});
test('voltage gain uses the same complex division as expressions',()=>{
 for(const x of [0,1,1e-16,1e200]){
  const s={analysis:{kind:'ac'},nodes:['IN','OUT'],rows:[1,2].map(f=>[f,x,-x,2*x,-2*x])} as CircuitResult;
  const o=computeOutput(s,{...defaultOutput('OUT'),kind:'gain',reference:'IN'});
  const c=measureCalculations(s,[{...calc,formula:'V(OUT)/V(IN)',analysis:'ac',projection:'mag',lower:'',upper:''}])[0];
  assert.equal(o.value,x?2:null);assert.equal(o.value,c.value);assert.equal(o.status,c.status);
 }
});
