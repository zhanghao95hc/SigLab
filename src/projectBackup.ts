import { validatePerformanceReading } from './foldedPerformanceContent.ts';
import { trackTemplatesKey,readTemplates } from './waveTracks.ts';
import { resultBrowserSettingsKey,validateResultBrowserSettings } from './resultBrowserSettings.ts';
import { validateCourseMeasurementSettings } from './courseMeasurementSettings.ts';
import { validateCoursePresetSelection } from './courseValidation.ts';
import { validatePerformanceConfig } from './foldedPerformance.ts';
import { offsetMonteKey, validateOffsetMonte } from './foldedOffsetMonte.ts';
import { validateMonteReports } from './monteCarlo.ts';
import type { MonteReport } from './monteCarlo.ts';
import { readMonteReports, flushMonteReports } from './monteCarloStorage.ts';
import { lessonIds } from './courseSchema.ts';
import { validateSchematic, validateSubcircuitDefinitions } from './schematic.ts';
import { validateExperiment, validateTestPresets } from './workbenchExperiment.ts';
import { validateParams } from './models.ts';
import { validateCourseParams,validateExperiments } from './storage.ts';
import { validateMosDesign } from './mosDesign.ts';
import { validateMosStimulus } from './mosStimulus.ts';
import { validateMosNumerics } from './mosNumerics.ts';
import { validateAdcConfig,validateMosRecords,validateMosCheckpoint,acquisitionNoise } from './opampWorkbench.ts';
import { validateExplorationProgress,validateExplorationSessions } from './explorations.ts';
import { validateCmfb } from './cmfb.ts';
import { validateBiasConfig,validateGeneratedBiasMode } from './biasGenerator.ts';
import { validatePeripheral } from './sramPeripheral.ts';
import { validateAdcShapingSettings, validateSpectrumSettings } from './labSettings.ts';
import { validateVariation } from './sramVariation.ts';
import { principleGuides } from './principleGuides.ts';
import { buildId,courseVersion } from './buildInfo.ts';
import { validateAcquisition } from './acquisitionProject.ts';
import { validateColumn } from './sramColumn.ts';
import { validateBiasSystem } from './biasSystem.ts';
import { validateFoldedCmfbMode } from './foldedMosCmfb.ts';
import { validateFairPower } from './fairPower.ts';
import { validateReadingOpen,validateMosDraft,validateScrollPositions } from './readingState.ts';
import { validateArchive,replaceResultArchive,readResultArchive,flushArchive } from './resultArchive.ts';
import type { SimulationArchive } from './resultArchive.ts';
import { validateWorkspaceLayout } from './workbenchLayout.ts';
import { validateWorkbenchProject, workbenchProjectKey } from './workbenchProject.ts';
import { validateWorkbenchHistory } from './workbenchHistoryModel.ts';
import type { WorkbenchHistory } from './workbenchHistoryModel.ts';
import { flushSweepReports, flushWorkbenchHistory, readSweepReports, readWorkbenchHistory, replaceSimulationBackup } from './workbenchHistoryStorage.ts';
import { validateSweepReports } from './workbenchSweep.ts';
import type { SweepReport } from './workbenchSweep.ts';
import { projectArchiveRequest,ProjectArchiveRequestError,ProjectArchiveRestoreUncertain } from './projectArchive.ts';
import type { ProjectArchivePreview } from './projectArchive.ts';
import { acquisitionEvidenceKey,validateAcquisitionEvidence } from './acquisitionEvidence.ts';
import { physicalSampleLibraryKey,validatePhysicalSampleLibrary } from './physicalSamples.ts';
type StorageAccess=Pick<Storage,'getItem'|'setItem'|'removeItem'>;
type Validator=(v:unknown)=>unknown;
const object=(v:unknown)=>{if(!v||typeof v!=='object'||Array.isArray(v))throw Error('字段应为对象');return v as Record<string,unknown>;};
const boundedMap=(v:unknown,check:(v:unknown)=>boolean)=>{const r=object(v);if(Object.keys(r).some(k=>!lessonIds.includes(k as typeof lessonIds[number]))||Object.values(r).some(v=>!check(v)))throw Error('章节数据无效');return r;};
const rules:Record<string,Validator>={
 [resultBrowserSettingsKey]:validateResultBrowserSettings,
 [trackTemplatesKey]:readTemplates,
 [acquisitionEvidenceKey]:validateAcquisitionEvidence,
 [physicalSampleLibraryKey]:validatePhysicalSampleLibrary,
 'folded-performance-config-v1':validatePerformanceConfig,
 [offsetMonteKey]:validateOffsetMonte,
 'folded-performance-reading-v1':validatePerformanceReading,
 'workbench-layout-v1':validateWorkspaceLayout,
 [workbenchProjectKey]:validateWorkbenchProject,
 'schematic-v1': validateSchematic,
 'schematic-experiment-v1':validateExperiment,
 'schematic-test-presets-v1':validateTestPresets,
 'subcircuit-library-v1': validateSubcircuitDefinitions,
 'acquisition-project-v1':validateAcquisition,
 'sram-column-v1':validateColumn,
 'sram-variation-config-v1':validateVariation,
 'adc-shaping-v1':validateAdcShapingSettings,
 'bias-system-v1':validateBiasSystem,'folded-cmfb-mode-v1':validateFoldedCmfbMode,
 'mos-fair-power-v1':validateFairPower,
 'reading-open-v1':validateReadingOpen,'mos-note-draft-v1':validateMosDraft,
 params:v=>{const r=boundedMap(v,x=>!!x&&typeof x==='object');return Object.fromEntries(lessonIds.map(id=>[id,validateParams(id,r[id]??{})]));},
 notes:v=>boundedMap(v,x=>typeof x==='string'&&x.length<=20000),
 answers:v=>boundedMap(v,x=>Number.isInteger(x)&&Number(x)>=0&&Number(x)<3),
 completed:v=>{if(!Array.isArray(v)||v.length>15||v.some(x=>!lessonIds.includes(x))||new Set(v).size!==v.length)throw Error('完成状态无效');return v;},
 records:validateExperiments,'opamp-model-version':v=>{if(v!==1&&v!==2)throw Error('模型版本无效');return v;},
 'mos-design-v1':validateMosDesign,'mos-stimulus-v1':validateMosStimulus,'mos-numerics-v1':validateMosNumerics,'mos-adc-v1':validateAdcConfig,'mos-records-v1':validateMosRecords,
 'explorations-v1':validateExplorationProgress,'exploration-sessions-v1':validateExplorationSessions,
 'sc-cmfb-v1':validateCmfb,'cmfb-discovery-backup-v1':v=>v===null?null:validateCmfb(v),
 'bias-generator-v1':validateBiasConfig,'sram-peripheral-v1':validatePeripheral,'folded-bias-mode-v1':validateGeneratedBiasMode,'sampling-spectrum-v1':validateSpectrumSettings,
 'mos-chain-budget-v1':v=>{const r=object(v),config=validateMosCheckpoint(r.config),i=object(r.inputs);acquisitionNoise(config.adc.bits,config.adc.fullScaleV,Number(i.samplePf),Number(i.frontUv),Number(i.comparatorUv),Number(i.referenceUv));if(!Number.isFinite(Date.parse(String(r.at)))||Number(i.samplePf)>config.params.cl||[r.dynamicLsb,r.totalLsb].some(n=>n!==null&&(typeof n!=='number'||!Number.isFinite(n)||n<0)))throw Error('预算快照无效');return{...r,config};},
 'reading-scroll-v1':validateScrollPositions,
};
for(const id of lessonIds)rules['course-measurements-'+id]=validateCourseMeasurementSettings;
for(const id of lessonIds)rules['course-validation-'+id]=v=>validateCoursePresetSelection(id,v);
for(const id of lessonIds){rules['guide-topic:'+id]=v=>{if(typeof v!=='string'||!principleGuides[id].some(g=>g.id===v))throw Error('图解主题无效');return v;};for(const g of principleGuides[id])rules['guide-step:'+id+':'+g.id]=v=>{if(!Number.isInteger(v)||Number(v)<0||Number(v)>=g.steps.length)throw Error('图解步骤无效');return v;};}
export function registerProjectSetting(key:string,validate:Validator){rules[key]=validate;}
export type ProjectBackup={format:'signal-lab-project';version:1;courseVersion:string;buildId:string;at:string;settings:Record<string,unknown>;results:SimulationArchive[];workbench?:WorkbenchHistory;monteCarlo?:MonteReport[];sweepReports?:SweepReport[]};
export function validateProjectBackup(raw:unknown):ProjectBackup{
 const r=object(raw);if(r.format!=='signal-lab-project'||r.version!==1||typeof r.courseVersion!=='string'||typeof r.buildId!=='string'||!Number.isFinite(Date.parse(String(r.at))))throw Error('学习项目版本或格式不兼容');
 const settings=object(r.settings),out:Record<string,unknown>={};for(const [key,value]of Object.entries(settings)){if(!Object.hasOwn(rules,key))throw Error('未知项目设置：'+key);out[key]=rules[key](value);}
 return{format:r.format,version:1,courseVersion:r.courseVersion,buildId:r.buildId,at:String(r.at),settings:out,results:validateArchive(r.results??[]),...(r.workbench===undefined?{}:{workbench:validateWorkbenchHistory(r.workbench)}),...(r.monteCarlo===undefined?{}:{monteCarlo:validateMonteReports(r.monteCarlo)}),...(r.sweepReports===undefined?{}:{sweepReports:validateSweepReports(r.sweepReports)})};
}
export async function exportProjectBackup(storage:StorageAccess,includeResults:boolean):Promise<ProjectBackup>{
 const settings:Record<string,unknown>={};for(const [key,validate]of Object.entries(rules)){const raw=storage.getItem('signal-lab:'+key);if(raw!==null)settings[key]=validate(JSON.parse(raw));}
 await Promise.all([flushArchive(includeResults),flushWorkbenchHistory(includeResults),flushMonteReports(includeResults),flushSweepReports(includeResults)]);
 const data={format:'signal-lab-project',version:1,courseVersion,buildId,at:new Date().toISOString(),settings} as const;
 if(!includeResults)return{...data,results:[]};
 const [results,workbench,monteCarlo,sweepReports]=await Promise.all([readResultArchive(),readWorkbenchHistory(),readMonteReports(),readSweepReports()]);
 return{...data,results,workbench,monteCarlo,sweepReports};
}
export async function importProjectBackup(raw:unknown,storage:StorageAccess){
 return applyProjectBackup(validateProjectBackup(raw),storage,false);
}
async function applyProjectBackup(snapshot:ProjectBackup,storage:StorageAccess,rollback:boolean){
 await Promise.all([flushArchive(),flushWorkbenchHistory(),flushMonteReports(),flushSweepReports()]);
 const prior=new Map(Object.keys(rules).map(key=>[key,storage.getItem('signal-lab:'+key)]));
 const changed:string[]=[];
 try{
  for(const [key,original] of prior){
   const present=Object.hasOwn(snapshot.settings,key);
   // Old exports never specified layouts. Preserve the local library on import,
   // but an internal rollback must restore the exact absence of a key.
   if(!present&&key===trackTemplatesKey&&!rollback)continue;
   const next=present?JSON.stringify(snapshot.settings[key]):null;
   if(original===next)continue;
   if(next===null)storage.removeItem('signal-lab:'+key);
   else storage.setItem('signal-lab:'+key,next);
   changed.push(key);
  }
  if(snapshot.workbench||snapshot.monteCarlo||snapshot.sweepReports){
   await replaceSimulationBackup(snapshot.results,snapshot.workbench??await readWorkbenchHistory(),snapshot.monteCarlo,snapshot.sweepReports);
  }else if(snapshot.results.length)await replaceResultArchive(snapshot.results);
 }catch(error){
  let failed=false;
  for(const key of changed.reverse()){
   const value=prior.get(key)!;
   try{
    if(value===null)storage.removeItem('signal-lab:'+key);
    else storage.setItem('signal-lab:'+key,value);
   }catch{failed=true;}
  }
  if(failed)throw Error('恢复未完成，部分原设置未能写回。请保留原备份文件。');
  throw error;
 }
 return snapshot;
}

export async function prepareCompleteProjectBackup(storage:StorageAccess,request:typeof fetch=fetch){
 const project=await exportProjectBackup(storage,true);
 return projectArchiveRequest<{token:string;batches:number;runs:number;bytes:number}>('',project,request);
}

export async function previewCompleteProjectBackup(file:Blob,request:typeof fetch=fetch):Promise<ProjectArchivePreview>{
 const preview=await projectArchiveRequest<ProjectArchivePreview>('/preview',file,request);
 return {...preview,project:validateProjectBackup(preview.project)};
}

export async function restoreCompleteProjectBackup(preview:ProjectArchivePreview,storage:StorageAccess,request:typeof fetch=fetch){
 const project=validateProjectBackup(preview.project);
 const previous=await exportProjectBackup(storage,true);
 try{
  await importProjectBackup(project,storage);
  try{return await projectArchiveRequest<{importedIds:string[];existingIds:string[]}>('/restore',{token:preview.token},request);}
  catch(error){
   if(!(error instanceof ProjectArchiveRequestError)||!error.uncertain)throw error;
   try{return await projectArchiveRequest<{importedIds:string[];existingIds:string[]}>('/restore',{token:preview.token},request);}
   catch{
    let status:{state:'ready'|'restored';result?:{importedIds:string[];existingIds:string[]}};
    try{status=await projectArchiveRequest('/status',{token:preview.token},request);}
    catch{throw new ProjectArchiveRestoreUncertain('课程记录已恢复，后台批次的提交状态暂时无法确认。请恢复服务连接后再次点击恢复，沿用原归档编号核对。');}
    if(status?.state==='restored'&&status.result)return status.result;
    if(status?.state==='ready')throw error;
    throw new ProjectArchiveRestoreUncertain('课程记录已恢复，后台批次返回了无法确认的提交状态。请保留归档并在连接恢复后再次确认。');
   }
  }
 }catch(error){
  if(error instanceof ProjectArchiveRestoreUncertain)throw error;
  try{await applyProjectBackup(previous,storage,true);}
  catch{throw Error('恢复未完成，浏览器数据回滚失败。请保留原备份文件并重新导入。');}
  throw error;
 }
}
