import { buildId,courseVersion } from './buildInfo.ts';
import { simulationProtocols } from './simulationProvenance.ts';
import { coursePages,courseHref } from './coursePages.ts';
import type { CourseLocation } from './coursePages.ts';
import { lessonIds } from './courseSchema.ts';
import { defaults,validateParams } from './models.ts';
import type { LessonId,Params } from './models.ts';
import { validateMosDesign } from './mosDesign.ts';
import type { MosDesign } from './mosDesign.ts';
import { validateMosStimulus } from './mosStimulus.ts';
import type { MosStimulus } from './mosStimulus.ts';
import { validateMosNumerics } from './mosNumerics.ts';
import type { MosNumerics } from './mosNumerics.ts';
import { validateCourseMeasurementSettings } from './courseMeasurementSettings.ts';
import { validateCoursePresetSelection } from './courseValidation.ts';
import { validatePerformanceConfig } from './foldedPerformance.ts';
import { validateOffsetMonte,offsetMonteKey } from './foldedOffsetMonte.ts';
import { validateBiasConfig,validateGeneratedBiasMode } from './biasGenerator.ts';
import { validateFoldedCmfbMode } from './foldedMosCmfb.ts';
import { validateBiasSystem } from './biasSystem.ts';
import { validateCmfb } from './cmfb.ts';
import { validatePeripheral } from './sramPeripheral.ts';
import { validateColumn } from './sramColumn.ts';
import { validateVariation } from './sramVariation.ts';
import { validateSpectrumSettings,validateAdcShapingSettings } from './labSettings.ts';
import { validateFairPower } from './fairPower.ts';
import { validateAdcConfig } from './opampWorkbench.ts';
import { validateAcquisition } from './acquisitionProject.ts';
import { acquisitionEvidenceKey,validateAcquisitionEvidence } from './acquisitionEvidence.ts';

type StorageAccess=Pick<Storage,'getItem'|'setItem'|'removeItem'>;
type MosConfiguration={design:MosDesign;stimulus:MosStimulus;numerics:MosNumerics};
export type CourseExperimentSnapshot={
 version:1;route:CourseLocation;mos:MosConfiguration;settings:Record<string,unknown>;
 versions:{buildId:string;courseVersion:string;modelVersion:string;measurementVersion:string;samplingVersion:string};
};
const settingValidators:Record<string,(raw:unknown)=>unknown>={
 'folded-performance-config-v1':validatePerformanceConfig,[offsetMonteKey]:validateOffsetMonte,
 'bias-generator-v1':validateBiasConfig,'bias-system-v1':validateBiasSystem,'folded-bias-mode-v1':validateGeneratedBiasMode,
 'folded-cmfb-mode-v1':validateFoldedCmfbMode,'sc-cmfb-v1':validateCmfb,'sampling-spectrum-v1':validateSpectrumSettings,
 'sram-peripheral-v1':validatePeripheral,'sram-column-v1':validateColumn,'sram-variation-config-v1':validateVariation,
 'adc-shaping-v1':validateAdcShapingSettings,'mos-fair-power-v1':validateFairPower,'mos-adc-v1':validateAdcConfig,
 'acquisition-project-v1':validateAcquisition,[acquisitionEvidenceKey]:validateAcquisitionEvidence,
};
const lessonSettings:Partial<Record<LessonId,string[]>>={
 bias:['bias-system-v1'],
 folded:['folded-performance-config-v1',offsetMonteKey,'bias-generator-v1','bias-system-v1','folded-bias-mode-v1','folded-cmfb-mode-v1'],
 opamp:['mos-fair-power-v1','mos-adc-v1'],sampling:['sc-cmfb-v1','sampling-spectrum-v1'],
 sram:['sram-peripheral-v1','sram-column-v1','sram-variation-config-v1'],architectures:['adc-shaping-v1'],
};
function snapshotRules(route:CourseLocation) {
 const rules:Record<string,(raw:unknown)=>unknown>={
  ['course-measurements-'+route.lesson]:validateCourseMeasurementSettings,
  ['course-validation-'+route.lesson]:raw=>validateCoursePresetSelection(route.lesson,raw),
 };
 const keys=[...(lessonSettings[route.lesson]??[]),...(route.page==='acquisition'?['acquisition-project-v1',acquisitionEvidenceKey]:[])];
 for(const key of keys)rules[key]=settingValidators[key];
 return rules;
}

export function validateCourseExperimentSnapshot(raw:unknown):CourseExperimentSnapshot {
 const snapshot=raw as CourseExperimentSnapshot,route=snapshot?.route;
 if(snapshot?.version!==1||!route||!lessonIds.includes(route.lesson)||!['principles','lab','challenge','references'].includes(route.tab)||
  !coursePages(route.lesson,route.tab).some(p=>p.id===route.page)||!snapshot.mos||['design','stimulus','numerics'].some(key=>!Object.hasOwn(snapshot.mos,key))||!snapshot.settings||typeof snapshot.settings!=='object'||Array.isArray(snapshot.settings))throw Error('完整实验快照无效');
 const versions=snapshot.versions;
 if(!versions||['buildId','courseVersion','modelVersion','measurementVersion','samplingVersion'].some(key=>typeof versions[key as keyof typeof versions]!=='string'||!versions[key as keyof typeof versions]||versions[key as keyof typeof versions].length>256))throw Error('完整实验版本标识无效');
 const rules=snapshotRules(route),settings:Record<string,unknown>={};
 for(const [key,value] of Object.entries(snapshot.settings)){
  if(!Object.hasOwn(rules,key))throw Error('完整实验含未知配置：'+key);
  settings[key]=rules[key](value);
 }
 return {version:1,route:{...route},mos:{design:validateMosDesign(snapshot.mos.design),stimulus:validateMosStimulus(snapshot.mos.stimulus),numerics:validateMosNumerics(snapshot.mos.numerics)},settings,versions:{...versions}};
}

export function captureCourseExperimentSnapshot(route:CourseLocation,mos:MosConfiguration,storage:StorageAccess):CourseExperimentSnapshot {
 const settings:Record<string,unknown>={};
 for(const [key,validate] of Object.entries(snapshotRules(route))){
  const value=storage.getItem('signal-lab:'+key);
  if(value!==null)settings[key]=validate(JSON.parse(value));
 }
 return validateCourseExperimentSnapshot({version:1,route,mos,settings,
  versions:{buildId,courseVersion,modelVersion:simulationProtocols.model,measurementVersion:simulationProtocols.measurement,samplingVersion:simulationProtocols.sampling}});
}

export function restoreCourseExperimentSnapshot(raw:CourseExperimentSnapshot,params:Params,note:string,storage:StorageAccess):string {
 const snapshot=validateCourseExperimentSnapshot(raw),lesson=snapshot.route.lesson;
 const values:Record<string,string|null>={};
 const previousParams=JSON.parse(storage.getItem('signal-lab:params')??'{}') as Record<string,Params>;
 const previousNotes=JSON.parse(storage.getItem('signal-lab:notes')??'{}') as Record<string,string>;
 const allParams=Object.fromEntries(lessonIds.map(id=>[id,validateParams(id,previousParams[id]??defaults[id])]));
 values['signal-lab:params']=JSON.stringify({...allParams,[lesson]:validateParams(lesson,params)});
 values['signal-lab:notes']=JSON.stringify({...previousNotes,[lesson]:note});
 values['signal-lab:mos-design-v1']=JSON.stringify(snapshot.mos.design);
 values['signal-lab:mos-stimulus-v1']=JSON.stringify(snapshot.mos.stimulus);
 values['signal-lab:mos-numerics-v1']=JSON.stringify(snapshot.mos.numerics);
 for(const key of Object.keys(snapshotRules(snapshot.route)))values['signal-lab:'+key]=Object.hasOwn(snapshot.settings,key)?JSON.stringify(snapshot.settings[key]):null;
 const prior=new Map(Object.keys(values).map(key=>[key,storage.getItem(key)]));
 try{for(const [key,value] of Object.entries(values)){if(value===null)storage.removeItem(key);else storage.setItem(key,value);}}
 catch(error){
  let rollbackFailed=false;
  for(const [key,value] of prior){try{if(value===null)storage.removeItem(key);else storage.setItem(key,value);}catch{rollbackFailed=true;}}
  if(rollbackFailed)throw Error('实验未完整恢复，部分原设置未能写回。请保留原实验记录并导出备份。');
  throw error;
 }
 return courseHref(lesson,snapshot.route.tab,snapshot.route.page);
}
