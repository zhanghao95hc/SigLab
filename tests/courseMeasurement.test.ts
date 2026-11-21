import test from 'node:test';
import assert from 'node:assert/strict';
import { courseModelSignals,archivedCourseSignals } from '../src/courseSignals.ts';
import { courseMeasurement } from '../src/courseMeasurement.ts';
import { courseOutput,validateCourseMeasurementSettings } from '../src/courseMeasurementSettings.ts';
import { lessonIds } from '../src/courseSchema.ts';
import { defaults } from '../src/models.ts';
import { validateProjectBackup } from '../src/projectBackup.ts';
import { measureTimingTarget } from '../src/workbenchTiming.ts';
import { clipWave } from '../src/workbenchWaveforms.ts';

test('every course exposes its actual axis and finite source signals to shared measurement',()=>{
 for(const id of lessonIds){
  const d=courseModelSignals(id,defaults[id]);
  assert.ok(d.rows.length>=2,id);
  assert.ok(d.rows.every((row,i)=>row.length===d.nodes.length+1&&row.every(Number.isFinite)&&(i===0||row[0]>d.rows[i-1][0])),id);
  const r=courseMeasurement(d,courseOutput(d));assert.notEqual(r.status,'unavailable',id+' '+r.metric.message);
  assert.equal(r.timeBased,!['device','bias','dac'].includes(id));
 }
});
test('course target settling uses the same last-entry and hold rule as the workbench',()=>{
 const d=courseModelSignals('intro',defaults.intro);
 const spec={...courseOutput(d),measure:'settlingTarget' as const,window:{mode:'range' as const,start:'0.5u',stop:'6u'},target:{value:'1',band:'.02',hold:'1u'}};
 const course=courseMeasurement(d,spec);
 const expected=measureTimingTarget(clipWave(course.points,.5e-6,6e-6),'settlingTarget','tran','V',spec.target);
 assert.equal(course.metric.value,expected.value);assert.ok(Math.abs(course.metric.value!-(Math.log(50)-.5)*1e-6)<1e-10);
 assert.equal(courseMeasurement(d,{...spec,target:{...spec.target,hold:'3u'}}).status,'unavailable');
});
test('negative static scan ranges keep voltage coordinates and cannot produce timing metrics',()=>{
 const d=courseModelSignals('bias',defaults.bias),spec={...courseOutput(d),measure:'mean' as const,window:{mode:'range' as const,start:'-.05',stop:'.05'}};
 assert.equal(courseMeasurement(d,spec).status,'info');
 assert.equal(courseMeasurement(d,{...spec,measure:'rise'}).status,'unavailable');
 const stored=validateCourseMeasurementSettings({version:1,source:d.id,spec});
 const backup=validateProjectBackup({format:'signal-lab-project',version:1,at:new Date().toISOString(),courseVersion:'0.15.0',buildId:'test',settings:{'course-measurements-bias':stored},results:[]});
 assert.deepEqual(backup.settings['course-measurements-bias'],stored);
});
