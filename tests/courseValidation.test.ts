import test from 'node:test';
import assert from 'node:assert/strict';
import { lessonIds } from '../src/courseSchema.ts';
import { defaults } from '../src/models.ts';
import { coursePresets,courseValidationSimulation,validateCourseValidationRequest,courseValidationSignals,courseValidationChecks,evaluateCourseValidation,validateCourseValidationReport } from '../src/courseValidation.ts';
import { simulateCourseValidation } from '../server/courseValidation.ts';
import { validateProjectBackup } from '../src/projectBackup.ts';
import { courseMeasurement } from '../src/courseMeasurement.ts';

test('all fifteen chapters have explicit criteria, bounds and executable model or SPICE fixtures',async()=>{
 for(const lesson of lessonIds)for(const preset of coursePresets[lesson]){
  const r=validateCourseValidationRequest({lesson,presetId:preset.id,paramsMode:'nominal'});
  assert.ok(preset.criterion&&preset.limitations);
  const simulation=courseValidationSimulation(r);
  assert.equal(!!simulation,preset.engine==='ngspice');
  if(!simulation){
   const report=await simulateCourseValidation(r,async()=>{throw Error('Model must not use a solver');});
   assert.ok(report.checks.length);assert.notEqual(report.status,'unavailable',lesson);
   assert.ok(report.checks.every(c=>c.spec.window&&(c.spec.upper||c.spec.lower)));
   assert.equal(validateCourseValidationReport(JSON.parse(JSON.stringify(report))).status,report.status);
  }
 }
});
test('behavioral current parameters can fail a fixed specification and a zero comparator input is unavailable',async()=>{
 const run=async()=>{throw Error('Unexpected solver');};
 const failed=await simulateCourseValidation({lesson:'bias',presetId:'pair-balance',paramsMode:'current',params:{...defaults.bias,mismatch:10}},run);
 assert.equal(failed.status,'fail');assert.ok(failed.checks[0].metric.value!>1e-6);
 const unknown=await simulateCourseValidation({lesson:'comparator',presetId:'decision',paramsMode:'current',params:{...defaults.comparator,vdiff:0}},run);
 assert.equal(unknown.status,'unavailable');assert.equal(unknown.checks[0].metric.value,null);
 assert.equal(validateCourseValidationReport(JSON.parse(JSON.stringify(unknown))).status,'unavailable');
});
test('signed SRAM differential rejects a large reversed bitline differential and missing SAE never passes',()=>{
 const request=validateCourseValidationRequest({lesson:'sram',presetId:'sram-read-array',paramsMode:'nominal'});
 const data={id:'test',title:'test',source:'ngspice' as const,axis:'time' as const,nodes:['WLP','SAE','SBL','SBLB','CAP','DOUT'],units:{WLP:'V',SAE:'V',SBL:'V',SBLB:'V',CAP:'V',DOUT:'V'},rows:[[40e-9,0,0,1.8,1.8,0,0],[41e-9,1.8,0,1.8,1.8,0,0],[43e-9,1.8,0,1.8,1.5,0,0],[44e-9,1.8,1.8,1.8,1.5,0,0],[46e-9,0,0,1.8,1.5,0,0]],note:'fixture',positive:'SBL'};
 const c=courseValidationChecks(request,data,null)[0];
 assert.equal(courseMeasurement(data,c.spec).status,'fail');
 const missing={...data,rows:data.rows.map(row=>row.map((v,i)=>i===2?0:v))};
 assert.equal(evaluateCourseValidation(missing,[c]).status,'unavailable');
});
test('continuous sampling coherent frequency stays within the valid range at both slider extremes',()=>{
 for(const [fs,fin] of [[10,1],[10,900],[1000,1],[1000,900]]){
  const request=validateCourseValidationRequest({lesson:'sampling',presetId:'continuous-sampling',paramsMode:'current',params:{...defaults.sampling,fs,fin}});
  const payload=courseValidationSimulation(request)!.payload.params as Record<string,number>;
  assert.ok(payload.fin>=1&&payload.fin<=900);assert.equal(Math.round(payload.fin/payload.fs*64)%2,1);
 }
});
test('preset selection participates in project backups and rejects a preset from a different chapter',()=>{
 const project={format:'signal-lab-project',version:1,at:new Date().toISOString(),courseVersion:'0.15.0',buildId:'test',settings:{'course-validation-sampling':'sc-integrator-12bit'},results:[]};
 assert.equal(validateProjectBackup(project).settings['course-validation-sampling'],'sc-integrator-12bit');
 assert.throws(()=>validateProjectBackup({...project,settings:{'course-validation-sram':'sc-integrator'}}));
 assert.throws(()=>validateCourseValidationRequest({lesson:'sram',presetId:'unknown',paramsMode:'nominal'}));
});
test('solver errors propagate without manufacturing a successful result',async()=>{
 await assert.rejects(()=>simulateCourseValidation({lesson:'intro',presetId:'rc-step',paramsMode:'nominal'},async()=>{throw Error('solver failed');}),/solver failed/);
});
