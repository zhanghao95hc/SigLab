import test from 'node:test';
import assert from 'node:assert/strict';
import { captureCourseExperimentSnapshot,restoreCourseExperimentSnapshot,validateCourseExperimentSnapshot } from '../src/courseExperimentSnapshot.ts';
import { defaultMosDesign } from '../src/mosDesign.ts';
import { defaultMosStimulus } from '../src/mosStimulus.ts';
import { defaultMosNumerics } from '../src/mosNumerics.ts';
import { defaults } from '../src/models.ts';
import { validateExperiments } from '../src/storage.ts';
import { courseLearningPaths,coursePages } from '../src/coursePages.ts';
import { lessonIds } from '../src/courseSchema.ts';
import { defaultCourseMeasurementSettings } from '../src/courseMeasurementSettings.ts';
import { acquisitionBudgetEvidence,acquisitionEvidenceDefaults,validateAcquisitionEvidence,persistAcquisitionEvidence } from '../src/acquisitionEvidence.ts';
import type { AcquisitionEvidence } from '../src/acquisitionEvidence.ts';
import { validateProjectBackup } from '../src/projectBackup.ts';

function storage(){const data=new Map<string,string>();return {data,getItem:(key:string)=>data.get(key)??null,setItem:(key:string,value:string)=>{data.set(key,value);},removeItem:(key:string)=>{data.delete(key);}};}
const mos={design:{...defaultMosDesign,w8:24},stimulus:{...defaultMosStimulus,stepMv:50},numerics:{...defaultMosNumerics,maxStepNs:.125}};

test('every chapter has reachable basic and validation routes with prerequisites and expected outcomes',()=>{
 for(const lesson of lessonIds){
  const pages=coursePages(lesson,'lab'),path=courseLearningPaths[lesson];
  assert.ok(path.basic.length>=2&&path.validation.length>=2,lesson);
  for(const id of [...path.basic,...path.validation])assert.ok(pages.some(page=>page.id===id),lesson+'/'+id);
  for(const page of pages.filter(p=>p.id!=='overview')){
   assert.ok(page.tier&&page.prerequisite&&page.expected&&page.minutes!>0,lesson+'/'+page.id);
  }
 }
});

test('a saved Ahuja experiment restores the original subpage, MOS design, stimulus, precision and window',()=>{
 const local=storage();
 local.setItem('signal-lab:course-measurements-opamp',JSON.stringify({...defaultCourseMeasurementSettings,source:'saved-wave'}));
 const snapshot=captureCourseExperimentSnapshot({lesson:'opamp',tab:'lab',page:'spice'},mos,local);
 const original={id:'opamp-full',lesson:'opamp',params:{...defaults.opamp,mode:1},note:'Ahuja step',at:new Date().toISOString(),modelVersion:2,snapshot};
 const record=validateExperiments(JSON.parse(JSON.stringify([original])))[0];
 local.setItem('signal-lab:mos-design-v1',JSON.stringify(defaultMosDesign));
 local.setItem('signal-lab:mos-stimulus-v1',JSON.stringify(defaultMosStimulus));
 local.setItem('signal-lab:mos-numerics-v1',JSON.stringify(defaultMosNumerics));
 local.setItem('signal-lab:mos-fair-power-v1','1');
 local.setItem('signal-lab:course-measurements-opamp',JSON.stringify(defaultCourseMeasurementSettings));
 const href=restoreCourseExperimentSnapshot(record.snapshot!,record.params,record.note,local);
 assert.equal(href,'#opamp/lab/spice');
 assert.deepEqual(JSON.parse(local.getItem('signal-lab:mos-design-v1')!),mos.design);
 assert.deepEqual(JSON.parse(local.getItem('signal-lab:mos-stimulus-v1')!),mos.stimulus);
 assert.deepEqual(JSON.parse(local.getItem('signal-lab:mos-numerics-v1')!),mos.numerics);
 assert.equal(JSON.parse(local.getItem('signal-lab:params')!).opamp.mode,1);
 assert.equal(JSON.parse(local.getItem('signal-lab:course-measurements-opamp')!).source,'saved-wave');
 assert.equal(local.getItem('signal-lab:mos-fair-power-v1'),null);
 assert.equal(record.snapshot!.versions.buildId,snapshot.versions.buildId);
 const old=validateExperiments([{...original,snapshot:undefined}])[0];assert.equal(old.snapshot,undefined);
});

test('invalid full snapshots are rejected and failed restore writes roll back prior settings',()=>{
 const local=storage(),snapshot=captureCourseExperimentSnapshot({lesson:'opamp',tab:'lab',page:'spice'},mos,local);
 assert.throws(()=>validateCourseExperimentSnapshot({...snapshot,mos:{}}));
 assert.throws(()=>validateCourseExperimentSnapshot({...snapshot,route:{...snapshot.route,page:'missing'}}));
 assert.throws(()=>validateCourseExperimentSnapshot({...snapshot,settings:{'unknown-key':1}}));
 local.setItem('signal-lab:notes',JSON.stringify({opamp:'existing'}));
 const before=new Map(local.data);let failed=false;
 const broken={...local,setItem:(key:string,value:string)=>{if(key==='signal-lab:mos-stimulus-v1'&&!failed){failed=true;throw Error('quota fixture');}local.setItem(key,value);}};
 assert.throws(()=>restoreCourseExperimentSnapshot(snapshot,defaults.opamp,'replacement',broken),/quota fixture/);
 assert.deepEqual(local.data,before);
});

test('measured residual and NOISE RMS use explicit voltage units and preserve source evidence in backups',()=>{
 const settling:AcquisitionEvidence={id:'sc-end',kind:'settling',lesson:'sampling',title:'SC phase-end error',at:new Date().toISOString(),sourceArchiveId:'sc-source',href:'#sampling/lab/measurements',valueV:.000335,unit:'V',conditions:'Second integration phase, same step and load'};
 const noise:AcquisitionEvidence={...settling,id:'noise',kind:'noise',lesson:'folded',href:'#folded/lab/measurements',valueV:20e-6,title:'Input-referred NOISE RMS'};
 const state=validateAcquisitionEvidence({...acquisitionEvidenceDefaults,settling,noise,useSettling:true,useNoise:true});
 const budget=acquisitionBudgetEvidence(state,12,.001,100e-6,10e-6);
 assert.equal(budget.settlingV,settling.valueV);assert.equal(budget.settlingPass,false);
 assert.equal(budget.inputNoiseV,Math.hypot(10e-6,20e-6));
 assert.equal(Object.hasOwn(budget,'tau'),false);
 assert.throws(()=>validateAcquisitionEvidence({...state,settling:{...settling,unit:'mV'}}));
 assert.throws(()=>validateAcquisitionEvidence({...state,settling:null}));
 const backup=validateProjectBackup({format:'signal-lab-project',version:1,courseVersion:'0.15.0',buildId:'test',at:settling.at,settings:{'acquisition-evidence-v1':state},results:[]});
 assert.deepEqual(backup.settings['acquisition-evidence-v1'],state);
});

test('evidence persistence succeeds before the caller may publish a source or adoption change',()=>{
 const local=storage(),source:AcquisitionEvidence={id:'sc-end',kind:'settling',lesson:'sampling',title:'SC phase-end error',at:new Date().toISOString(),sourceArchiveId:'sc-source',href:'#sampling/lab/measurements',valueV:.000335,unit:'V',conditions:'Second integration phase'};
 const initial=persistAcquisitionEvidence({...acquisitionEvidenceDefaults,settling:source},local);
 assert.deepEqual(JSON.parse(local.getItem('signal-lab:acquisition-evidence-v1')!),initial);
 const before=new Map(local.data);let session=initial;
 const broken={setItem:()=>{throw Error('quota fixture');}};
 assert.throws(()=>{session=persistAcquisitionEvidence({...initial,useSettling:true},broken);},/联合预算未更新/);
 assert.equal(session.useSettling,false);
 assert.deepEqual(local.data,before);
 assert.throws(()=>persistAcquisitionEvidence({...initial,settling:{...source,valueV:NaN}},local),/实测预算来源无效/);
 assert.deepEqual(local.data,before);
});
