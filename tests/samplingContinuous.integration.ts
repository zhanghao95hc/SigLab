import test from 'node:test';
import assert from 'node:assert/strict';
import { simulateContinuousSampling } from '../server/samplingContinuousSpice.ts';
import { simulateSchematic } from '../server/schematicSpice.ts';
import type { SchematicNumerics } from '../server/schematicSpice.ts';
import { continuousSamplingSchematic,continuousSamplingNumerics } from '../src/samplingContinuous.ts';
import { compileSchematic } from '../src/schematic.ts';
import { withSchematicNumerics } from '../src/schematicNumerics.ts';
import { defaults } from '../src/models.ts';
import { archivedCourseSignals,archivedCourseSignalSets } from '../src/courseSignals.ts';
import { courseMeasurement } from '../src/courseMeasurement.ts';
import { courseOutput } from '../src/courseMeasurementSettings.ts';
import { analyzeSpectrum } from '../src/spectralAnalysis.ts';
import { timingEdges } from '../src/workbenchTiming.ts';

// Keep a compact piece of raw solver evidence in assertion failures. In
// particular, distinguish a switched-RC integration error from a clock edge
// timing/export error when the installed ngspice version differs from ours.
function diagnostics(r:Awaited<ReturnType<typeof simulateContinuousSampling>>) {
 const trigger={node:'CLK',threshold:'.9',direction:'rising' as const};
 const rises=timingEdges(r.circuit,trigger),falls=timingEdges(r.circuit,{...trigger,direction:'falling'});
 const widths=falls.map((end,i)=>end-rises[i]);
 const worst=r.samples.reduce((a,b)=>Math.abs(a.error)>Math.abs(b.error)?a:b);
 const edgeRows=(time:number)=>{
  const i=r.circuit.rows.findIndex(row=>row[0]>=time);
  return r.circuit.rows.slice(Math.max(0,i-2),i+3);
 };
 return JSON.stringify({params:r.params,maxErrorV:r.maxErrorV,steadyResidualV:r.steadyResidualV,
  originalPoints:r.circuit.originalPoints,columns:r.circuit.columns,
  risingEdges:{count:rises.length,first:rises.slice(0,3),last:rises.slice(-3)},
  fallingEdges:{count:falls.length,first:falls.slice(0,3),last:falls.slice(-3)},
  acquisitionWidth:{min:Math.min(...widths),max:Math.max(...widths)},
  samples:{first:r.samples.slice(0,2),last:r.samples.slice(-2),worst},
  rawWorstRise:edgeRows(rises[worst.cycle-1]),rawWorstFall:edgeRows(falls[worst.cycle-1])});
}

test('trusted course numerical overrides reject invalid options before launching a solver',async()=>{
 const graph=continuousSamplingSchematic(defaults.sampling);
 for(const invalid of [{reltol:0},{chgtol:NaN},{abstol:Infinity},{trtol:1e6},{reltol:'1e-8'},{method:'gear'},null]){
  await assert.rejects(()=>simulateSchematic(graph,'must-not-launch-an-engine',undefined,invalid as unknown as SchematicNumerics),/仿真数值选项/);
 }
});

test('actual continuous switched-RC phases agree with startup-aware references and use raw course measurements',async()=>{
 for(const fin of [30,70]){
  const r=await simulateContinuousSampling({...defaults.sampling,fin});
  assert.equal(r.netlist,withSchematicNumerics(compileSchematic(continuousSamplingSchematic(r.params)).netlist,continuousSamplingNumerics),'Download preview must equal the solver deck');
  assert.match(r.netlist,/^\.options .*reltol=1e-8 .*abstol=1e-15 .*chgtol=1e-20 .*trtol=1/m);
  assert.ok(Number(r.circuit.snapshot.devices.find(d=>d.id==='VCLK')!.values.rise)>Number(r.circuit.analysis.maxStep));
  const trigger={node:'CLK',threshold:'.9',direction:'rising' as const};
  const rises=timingEdges(r.circuit,trigger),falls=timingEdges(r.circuit,{...trigger,direction:'falling'});
  const acquisition=r.params.duty/(100*r.params.fs*1000);
  assert.ok(falls.every((end,i)=>Math.abs(end-rises[i]-acquisition)<1e-13),diagnostics(r));
  assert.equal(r.samples.length,64);assert.ok(r.maxErrorV<20e-6,diagnostics(r));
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
 assert.ok(r.steadyResidualV<1e-8,diagnostics(r));
 const sources=archivedCourseSignalSets('sampling',{id:'coherent',endpoint:'/api/sampling-continuous',at:r.at,payload:{params},result:r});
 assert.equal(sources.length,2);
 const data=sources[1];assert.equal(data.sampleRate,100000);assert.equal(data.steady,true);
 const metric=analyzeSpectrum(data.rows.map(row=>row[2]),{sampleRate:data.sampleRate!,fundamental:data.fundamental!,window:'rect',harmonics:5,bandwidth:50000,fullScalePeak:.5});
 assert.equal(metric.coherent,true);
 // The deterministic linear circuit can leave only floating-point residual
 // power. The analyzer then correctly declines to report a resolved SNDR.
 // Keep the same 65 dB requirement on measured powers in either case.
 assert.ok(metric.signal>metric.numericalFloor&&metric.noiseDistortion/metric.signal<10**(-65/10),
  JSON.stringify({sndr:metric.sndr,signal:metric.signal,noiseDistortion:metric.noiseDistortion,numericalFloor:metric.numericalFloor,simulation:JSON.parse(diagnostics(r))}));
});
