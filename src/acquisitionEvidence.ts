import { lessonIds } from './courseSchema.ts';
import type { LessonId,Params } from './models.ts';
import { courseHref } from './coursePages.ts';
import { validateCourseMeasurementSettings } from './courseMeasurementSettings.ts';
import type { OutputSpec } from './workbenchExperiment.ts';
import type { ResolvedTimingWindow } from './workbenchTiming.ts';
import { validateSimulationProvenance } from './simulationProvenance.ts';
import type { SimulationProvenance } from './simulationProvenance.ts';

export const acquisitionEvidenceKey='acquisition-evidence-v1';
export type AcquisitionEvidence={
 id:string;kind:'settling'|'noise';lesson:LessonId;title:string;at:string;sourceArchiveId:string;
 href:string;valueV:number;unit:'V';conditions:string;params?:Params;spec?:OutputSpec;
 window?:ResolvedTimingWindow;provenance?:SimulationProvenance;
};
export type AcquisitionEvidenceState={version:1;settling:AcquisitionEvidence|null;noise:AcquisitionEvidence|null;useSettling:boolean;useNoise:boolean};
export const acquisitionEvidenceDefaults:AcquisitionEvidenceState={version:1,settling:null,noise:null,useSettling:false,useNoise:false};

function validateEvidence(raw:unknown,kind:AcquisitionEvidence['kind']):AcquisitionEvidence|null {
 if(raw===null)return null;
 const e=raw as AcquisitionEvidence;
 if(!e||e.kind!==kind||!lessonIds.includes(e.lesson)||e.unit!=='V'||typeof e.valueV!=='number'||!Number.isFinite(e.valueV)||e.valueV<0||
  ['id','title','at','sourceArchiveId','href','conditions'].some(k=>typeof e[k as keyof AcquisitionEvidence]!=='string'||String(e[k as keyof AcquisitionEvidence]).length>8000)||
  !e.sourceArchiveId||!Number.isFinite(Date.parse(e.at))||e.href!==courseHref(e.lesson,'lab','measurements'))throw Error('实测预算来源无效');
 if(e.params&&(typeof e.params!=='object'||Array.isArray(e.params)||Object.values(e.params).some(v=>typeof v!=='number'||!Number.isFinite(v))))throw Error('实测预算参数快照无效');
 if(e.window&&(!Number.isFinite(e.window.start)||!Number.isFinite(e.window.stop)||e.window.start>=e.window.stop))throw Error('实测预算窗口无效');
 const spec=e.spec?{...validateCourseMeasurementSettings({version:1,source:e.sourceArchiveId,spec:e.spec}).spec,id:e.spec.id}:undefined;
 return {...e,...(spec?{spec}:{}),...(e.provenance?{provenance:validateSimulationProvenance(e.provenance)}:{})};
}

export function validateAcquisitionEvidence(raw:unknown):AcquisitionEvidenceState {
 const state=raw as AcquisitionEvidenceState;
 if(!state||state.version!==1||typeof state.useSettling!=='boolean'||typeof state.useNoise!=='boolean')throw Error('实测预算配置无效');
 const settling=validateEvidence(state.settling,'settling'),noise=validateEvidence(state.noise,'noise');
 if(state.useSettling&&!settling||state.useNoise&&!noise)throw Error('缺少已采用的实测来源');
 return {version:1,settling,noise,useSettling:state.useSettling,useNoise:state.useNoise};
}

// Commit storage before updating the shared session so a quota failure cannot
// leave an adopted source that the next page reload silently loses.
export function persistAcquisitionEvidence(raw:unknown,storage:Pick<Storage,'setItem'>=localStorage):AcquisitionEvidenceState {
 const state=validateAcquisitionEvidence(raw);
 try {storage.setItem('signal-lab:'+acquisitionEvidenceKey,JSON.stringify(state));}
 catch {throw Error('实测来源未能写入浏览器，联合预算未更新。请释放存储空间后重试，或先导出本次结果。');}
 return state;
}

export function acquisitionBudgetEvidence(state:AcquisitionEvidenceState,bits:number,modelSettlingV:number,modelInputNoiseV:number,thermalNoiseV=0){
 const saved=validateAcquisitionEvidence(state),halfLsb=1/2**(bits+1);
 const settlingV=saved.useSettling?saved.settling!.valueV:modelSettlingV;
 const inputNoiseV=saved.useNoise?Math.hypot(thermalNoiseV,saved.noise!.valueV):modelInputNoiseV;
 return {halfLsb,settlingV,inputNoiseV,settlingPass:settlingV<=halfLsb,randomNoiseLsb:inputNoiseV*2**bits,
  settlingSource:saved.useSettling?'实测相末误差':'联合 RC 模型',noiseSource:saved.useNoise?'实测输入参考 RMS':'联合随机噪声模型'};
}
