import { test } from 'node:test';
import assert from 'node:assert/strict';
import { biasAnalysis,biasDefaults,biasThreshold,validateBiasConfig,validateGeneratedBiasMode } from '../src/biasGenerator.ts';
import { makeBiasGeneratorNetlist } from '../src/biasGeneratorNetlist.ts';
import { makeFoldedNetlist } from '../src/foldedNetlist.ts';
import { defaults } from '../src/models.ts';
const near=(a:number,b:number,e=1e-9)=>assert.ok(Math.abs(a-b)<e,`${a} != ${b}`);
test('VBP VBPC VBNC generation follows current-density and resistor level-shift equations',()=>{
  for(const [kind,target]of [['vbp',2.65],['vbpc',2.05],['vbnc',.95]] as const){
    const a=biasAnalysis({...biasDefaults,kind,lambda:0,gamma:0});near(a.gate,target);
    near(a.refCurrent/a.refWidth,a.spec.current/a.spec.width);
    if(kind==='vbpc')near(a.refCurrent*a.resistance,.6);if(kind==='vbnc')near(a.refCurrent*a.resistance,.3);
    near(a.errorPct,0,1e-10);
  }
});
test('Scaling replica I and W together preserves voltage only when resistor level shift is also preserved',()=>{
  const a=biasAnalysis(biasDefaults),b=biasAnalysis({...biasDefaults,scale:.25});
  near(a.gate,b.gate);near(a.refCurrent/2,b.refCurrent);near(a.refWidth/2,b.refWidth);near(a.resistance*2,b.resistance);
  assert.ok(b.refCurrent*a.resistance<a.spec.source);
});
test('Finite lambda mirror error is explained by VDS and disappears at a matching regulated DC drain',()=>{
  for(const kind of ['vbp','vbpc','vbnc'] as const){const a=biasAnalysis({...biasDefaults,kind}),b=biasAnalysis({...biasDefaults,kind,mode:'replica'});
    const ratio=(1+biasDefaults.lambda*Math.abs(a.drain-a.source))/(1+biasDefaults.lambda*Math.abs(a.refDrain-a.spec.source));
    near(a.current/a.spec.current,ratio);near(b.errorPct,0,1e-9);
    assert.ok(Math.abs(a.errorPct)>.1);
    assert.ok(Math.abs(biasAnalysis({...biasDefaults,kind,mode:'replica',drainOffset:.3}).errorPct)>.1);
  }
});
test('Matching the drain does not repair source/body mismatches and gamma=0 masks the body error',()=>{
  const correct=biasAnalysis({...biasDefaults,mode:'replica'}),wrong=biasAnalysis({...biasDefaults,mode:'replica',wrongBody:true}),source=biasAnalysis({...biasDefaults,mode:'replica',sourceOffset:.05});
  near(correct.errorPct,0);assert.ok(wrong.errorPct< -20&&source.errorPct< -20);
  near(biasAnalysis({...biasDefaults,mode:'replica',wrongBody:true,gamma:0}).errorPct,0);
  assert.ok(biasThreshold(.3,0,false,.4)>.45);
  assert.ok(biasThreshold(2.7,3.3,true,.4)>.45);
});
test('Bias generation API configuration is bounded, allowlisted and distinguishes ideal from generated netlists',()=>{
  assert.deepEqual(validateBiasConfig({}),biasDefaults);
  for(const bad of [{kind:'quit'},{mode:'shell'},{scale:0},{lambda:NaN},{gamma:3},{wrongBody:'true'},{kind:'vbp',sourceOffset:.1},{extra:1}])assert.throws(()=>validateBiasConfig(bad));
  assert.equal(validateGeneratedBiasMode(undefined),'ideal');assert.throws(()=>validateGeneratedBiasMode('x'));
  const generated=makeFoldedNetlist(defaults.folded,.5,'generated');
  assert.match(generated,/MBPREF/);assert.match(generated,/MPCREF/);assert.match(generated,/MNCREF/);
  assert.doesNotMatch(generated,/^VBP /m);assert.doesNotMatch(generated,/^VBPC /m);assert.doesNotMatch(generated,/^VBNC /m);
  assert.match(makeFoldedNetlist(defaults.folded),/^VBPC /m);
  const replica=makeBiasGeneratorNetlist({...biasDefaults,mode:'replica'});assert.match(replica,/\.nodeset/);assert.doesNotMatch(replica,/^tran /m);
});
