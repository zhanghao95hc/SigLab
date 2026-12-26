import { measureLabels } from './workbenchExperiment.ts';
import type { OutputSpec } from './workbenchExperiment.ts';
import { defaultOutput } from './workbenchWaveforms.ts';
import { validateTimingTarget,validateTimingWindow } from './workbenchTiming.ts';
import type { CourseSignals } from './courseSignals.ts';

export type CourseMeasurementSettings={version:1;source:string;spec:OutputSpec;tone?:import('./samplingSpectrum.ts').SpectrumTone};
export function courseOutput(data:CourseSignals):OutputSpec {
 const reference=data.reference;
 const span=data.rows.at(-1)![0]-data.rows[0][0];
 return {...defaultOutput(data.positive,'course-measurement'),kind:data.units[data.positive]==='A'?'current':'voltage',display:'real',negative:data.negative||'0',
  ...(data.window?{window:data.window}:{}),
  ...(reference?{measure:'endError' as const,target:{value:String(reference.value),band:String(Math.max(Math.abs(reference.value)*.001,1e-6)),hold:String(span*.05)}}:{})};
}
export const defaultCourseMeasurementSettings:CourseMeasurementSettings={
 version:1,source:'',spec:defaultOutput('','course-measurement'),
};
export function validateCourseMeasurementSettings(raw:unknown):CourseMeasurementSettings {
 const r=raw as CourseMeasurementSettings,s=r?.spec;
 if(r?.version!==1||typeof r.source!=='string'||r.source.length>120||!s||
  !['voltage','current'].includes(s.kind)||!Object.hasOwn(measureLabels,s.measure)||
  ['zero','bandwidth'].includes(s.measure)||['positive','negative','label','lower','upper'].some(key=>typeof s[key as keyof OutputSpec]!=='string'||String(s[key as keyof OutputSpec]).length>200))
  throw Error('课程测量配置无效');
 const target=s.measure==='endError'||s.measure==='settlingTarget'?validateTimingTarget(s.target,s.measure):undefined;
 if(r.tone!==undefined&&!['follow','coherent','half-bin'].includes(r.tone))throw Error('无效的采样测量频率模式');
 return {version:1,...(r.tone?{tone:r.tone}:{}),source:r.source,spec:{...defaultOutput(s.positive,'course-measurement'),kind:s.kind,label:s.label,negative:s.negative,display:'real',
  measure:s.measure,lower:s.lower,upper:s.upper,...(s.window?{window:validateTimingWindow(s.window,true)}:{}),...(target?{target}:{})}};
}
