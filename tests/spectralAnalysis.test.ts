import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeSpectrum,resampleWave } from '../src/spectralAnalysis.ts';
import { continuousTrackResponse } from '../src/continuousSampling.ts';
import { samplingSpectrum } from '../src/samplingSpectrum.ts';
import { defaults } from '../src/models.ts';

test('coherent rectangular and Hann measurements recover known harmonic power and full-scale correction',()=>{
 const n=1024,fs=128000,frequency=fs*13/n;
 const values=Array.from({length:n},(_,i)=>.3+.5*Math.sin(2*Math.PI*13*i/n)+.005*Math.sin(6*Math.PI*13*i/n));
 for(const window of ['rect','hann'] as const){
  const r=analyzeSpectrum(values,{sampleRate:fs,fundamental:frequency,window,harmonics:5,bandwidth:fs/2,fullScalePeak:1});
  assert.ok(Math.abs(r.thd!+40)<1e-8);assert.ok(Math.abs(r.sndr!-40)<1e-8);
  assert.ok(Math.abs(r.sfdr!-40)<1e-8);assert.ok(Math.abs(r.signal-.125)<1e-12);
  assert.equal(r.snr,null);
  assert.ok(Math.abs(r.signalDbfs!+6.020599913)<1e-8);
  assert.ok(Math.abs(r.fullScaleEnob!-r.enob!-1)<.001);
 }
});
test('spectral metrics report unresolved aliases, noncoherent records and zero signals explicitly',()=>{
 const config={sampleRate:1024,fundamental:128,window:'rect' as const,harmonics:7,bandwidth:512,fullScalePeak:1};
 const wave=Array.from({length:1024},(_,i)=>Math.sin(2*Math.PI*128*i/1024));
 const aliased=analyzeSpectrum(wave,config);
 assert.equal(aliased.thd,null);assert.equal(aliased.snr,null);assert.ok(aliased.warnings.length);
 const noncoherent=analyzeSpectrum(wave,{...config,fundamental:128.1});
 assert.equal(noncoherent.sndr,null);
 const dc=analyzeSpectrum(Array(1024).fill(1),{...config,fundamental:7,harmonics:5});
 assert.equal(dc.sndr,null);assert.equal(dc.sfdr,null);
});
test('FFT resampling keeps exact off-grid boundaries, excludes duplicate endpoint and rejects missing data',()=>{
 const p=[{x:0,y:0},{x:.4,y:.8},{x:1,y:2}];
 const r=resampleWave(p,.1,.9,64);
 assert.equal(r.sampleRate,80);assert.ok(Math.abs(r.values[0]-.2)<1e-12);
 assert.ok(Math.abs(r.values.at(-1)!-1.775)<1e-12);
 assert.throws(()=>resampleWave([{x:0,y:0},{x:1,y:null}],0,1,64),/有效/);
 assert.throws(()=>resampleWave(p,0,2,64),/超出/);
});
test('continuous acquisition retains actual analog frequency while aliased tones share discrete locations',()=>{
 const p=defaults.sampling,a=continuousTrackResponse(p,30000),b=continuousTrackResponse(p,70000);
 assert.ok(Math.abs(a.gain-.9640505338)<1e-9);assert.ok(Math.abs(b.gain-.9133567243)<1e-9);
 const low=samplingSpectrum({...p,fin:30},1024,'rect','follow','continuous');
 const high=samplingSpectrum({...p,fin:70},1024,'rect','follow','continuous');
 assert.equal(low.alias,high.alias);assert.notEqual(low.response.gain,high.response.gain);
 assert.ok(Math.abs(continuousTrackResponse(p,0).gain-1)<1e-12);
});
