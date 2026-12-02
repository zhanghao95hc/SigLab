import test from 'node:test';
import assert from 'node:assert/strict';
import { simulateCourseValidation } from '../server/courseValidation.ts';
import { simulateSchematic } from '../server/schematicSpice.ts';
import { simulate } from '../server/spice.ts';
import { simulateDigital } from '../server/digitalSpice.ts';
import { simulateFoldedPerformance } from '../server/foldedPerformanceSpice.ts';
import { simulateContinuousSampling } from '../server/samplingContinuousSpice.ts';
import { coursePresets,courseValidationChecks,evaluateCourseValidation,validateCourseValidationReport } from '../src/courseValidation.ts';
import type { CourseValidationRequest } from '../src/courseValidation.ts';
import { archivedCourseSignalSets } from '../src/courseSignals.ts';
import { computeOutput } from '../src/workbenchWaveforms.ts';
import { defaults } from '../src/models.ts';
import type { CircuitResult } from '../src/schematic.ts';

const run=async(endpoint:string,payload:Record<string,any>):Promise<unknown>=>{
 switch(endpoint){
  case '/api/schematic':return simulateSchematic(payload.graph);
  case '/api/spice':return simulate(payload.id,payload.params,undefined,payload.circuit);
  case '/api/digital':return simulateDigital(payload.params);
  case '/api/folded-performance':return simulateFoldedPerformance(payload.params,payload.config);
  case '/api/sampling-continuous':return simulateContinuousSampling(payload.params);
  default:throw Error('Unexpected test endpoint '+endpoint);
 }
};
test('SRAM four real read cycles use actual sense/capture edges and the exact workbench measurement',async()=>{
 let circuit:CircuitResult|undefined;
 const report=await simulateCourseValidation({lesson:'sram',presetId:'sram-read-array',paramsMode:'nominal'},async(endpoint,payload)=>{circuit=await run(endpoint,payload) as CircuitResult;return circuit;});
 assert.equal(report.status,'pass');assert.equal(report.checks.length,8);assert.ok(circuit);
 for(const c of report.checks){
  const workbench=computeOutput(circuit,c.spec);assert.equal(c.metric.value,workbench.value);assert.deepEqual(c.window,workbench.window);
  if(c.id.startsWith('read-diff')){assert.ok(c.metric.value!>.05);assert.ok(Math.abs(c.window!.endEdge!-c.window!.stop-50e-12)<1e-21);}
 }
 const restored=validateCourseValidationReport(JSON.parse(JSON.stringify(report)));assert.deepEqual(restored.checks,report.checks);
 const moved={...report.data,rows:report.data.rows.map(row=>[row[0]+.2e-9,...row.slice(1)])};
 const checked=evaluateCourseValidation(moved,report.checks);
 assert.equal(checked.status,'pass');assert.ok(Math.abs(checked.checks[0].window!.stop-report.checks[0].window!.stop-.2e-9)<1e-21);
});
test('SC phase-end references separate virtual-ground and charge-step errors; 12-bit goal honestly fails',async()=>{
 let circuit:CircuitResult|undefined;
 const report=await simulateCourseValidation({lesson:'sampling',presetId:'sc-integrator',paramsMode:'nominal'},async(endpoint,payload)=>{circuit=await run(endpoint,payload) as CircuitResult;return circuit;});
 assert.equal(report.status,'pass');assert.equal(report.checks.length,6);assert.ok(circuit);
 assert.ok(report.checks[0].metric.value!>.001&&report.checks[0].metric.value!<.002);
 assert.ok(report.checks[1].metric.value!>.0003&&report.checks[1].metric.value!<.0005);
 for(const c of report.checks)assert.equal(c.metric.value,computeOutput(circuit,c.spec).value);
 const request:CourseValidationRequest={lesson:'sampling',presetId:'sc-integrator-12bit',paramsMode:'nominal',params:defaults.sampling};
 const strict=evaluateCourseValidation(report.data,courseValidationChecks(request,report.data,circuit));
 assert.equal(strict.status,'fail');assert.ok(strict.checks.every(c=>c.status==='fail'));
 assert.equal(report.checks[0].spec.target!.value,'0');
 const corrupted={...report,status:'pass',checks:strict.checks,request,preset:coursePresets.sampling.find(p=>p.id===request.presetId)!};
 assert.equal(validateCourseValidationReport(corrupted).status,'fail');
});
test('remaining real fixtures produce complete, bounded verdicts, with independent opamp DC targets',async()=>{
 for(const [lesson,presetId] of [['intro','rc-step'],['mos','common-source'],['folded','folded-step'],['opamp','miller-step'],['opamp','ahuja-step'],['digital','inverter-levels']] as const){
  const r=await simulateCourseValidation({lesson,presetId,paramsMode:'nominal'},run);
  assert.equal(r.status,'pass',presetId+' '+r.checks.map(c=>c.metric.message).join(';'));
  assert.ok(r.log.length>100&&r.netlist.length>100);
  if(lesson==='opamp'||lesson==='folded')assert.match(r.data.reference!.description,/独立 DC/);
 }
});
test('continuous one-click keeps all 64 phase windows and the original uniform samples for shared FFT',async()=>{
 const r=await simulateCourseValidation({lesson:'sampling',presetId:'continuous-sampling',paramsMode:'nominal'},run);
 assert.equal(r.status,'pass');assert.equal(r.checks.length,64);assert.ok(r.sampledData);
 const sources=archivedCourseSignalSets('sampling',{id:r.id,endpoint:'/api/course-validation',at:r.at,payload:r.request,result:r as unknown as Record<string,unknown>});
 assert.equal(sources.length,2);assert.equal(sources[1].rows.length,64);assert.equal(sources[1].sampleRate,100000);
 assert.equal(r.data.params!.fin,70.3125);
 assert.ok(r.checks.every(c=>c.metric.value!<20e-6&&c.window!.edge!==undefined));
});
