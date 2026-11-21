import test from 'node:test';
import assert from 'node:assert/strict';
import { simulateContinuousSampling } from '../server/samplingContinuousSpice.ts';
import { defaults } from '../src/models.ts';
import { archivedCourseSignals,archivedCourseSignalSets } from '../src/courseSignals.ts';
import { courseMeasurement } from '../src/courseMeasurement.ts';
import { courseOutput } from '../src/courseMeasurementSettings.ts';
import { analyzeSpectrum } from '../src/spectralAnalysis.ts';

test('actual continuous switched-RC phases agree with startup-aware references and use raw course measurements',async()=>{
 for(const fin of [30,70]){
  const r=await simulateContinuousSampling({...defaults.sampling,fin});
  assert.equal(r.samples.length,64);assert.ok(r.maxErrorV<20e-6);
  assert.ok(r.circuit.originalPoints>19000);
  const source=archivedCourseSignals('sampling',{id:'continuous',endpoint:'/api/sampling-continuous',at:r.at,payload:{params:r.params},result:r});
  assert.ok(source);assert.equal(source.fidelity,'raw');
  const spec={...courseOutput(source),measure:'last' as const,window:{mode:'cycle' as const,trigger:{node:'CLK',direction:'rising' as const,threshold:'.9'},occurrence:18,searchFrom:'0',start:'0',stop:'-1p',end:'opposite' as const}};
  const measured=courseMeasurement(source,spec);
  assert.ok(Math.abs(measured.metric.value!-r.samples[1].actual)<1e-12);
  assert.equal(measured.window!.stop,r.samples[1].time);
 }
});
test('a coherent real-SPICE phase-sample record reaches the shared FFT without re-interpolating its time axis',async()=>{
 const params={...defaults.sampling,fin:70.3125},r=await simulateContinuousSampling(params);
 assert.ok(r.steadyResidualV<1e-8);
 const sources=archivedCourseSignalSets('sampling',{id:'coherent',endpoint:'/api/sampling-continuous',at:r.at,payload:{params},result:r});
 assert.equal(sources.length,2);
 const data=sources[1];assert.equal(data.sampleRate,100000);assert.equal(data.steady,true);
 const metric=analyzeSpectrum(data.rows.map(row=>row[2]),{sampleRate:data.sampleRate!,fundamental:data.fundamental!,window:'rect',harmonics:5,bandwidth:50000,fullScalePeak:.5});
 assert.equal(metric.coherent,true);assert.ok(metric.sndr!>65);
});
