import { compileExpression } from './waveExpression.ts';
import type { Projection } from './waveExpression.ts';
import { parseEngineering } from './schematic.ts';
import { validateTimingWindow } from './workbenchTiming.ts';
import type { TimingWindow } from './workbenchTiming.ts';
import { validateScIntegratorRoles } from './measurementRoles.ts';
import type { ScIntegratorRoles } from './measurementRoles.ts';

export const calcMetrics={last:'窗口末值',rising:'首次上穿阈值的时刻',falling:'首次下穿阈值的时刻',rise:'10–90% 上升时间',integral:'时间积分',rms:'时间加权 RMS',endError:'相末绝对误差',bandwidth:'−3 dB 带宽'};
export type CalcMetric=keyof typeof calcMetrics;
export type CalcDefinition={
 id:string;name:string;formula:string;analysis:'ac'|'tran'|'dc';projection:Projection;metric:CalcMetric;
 window?:TimingWindow;level:string;lower?:string;upper?:string;reference?:'sc-step';scRoles?:ScIntegratorRoles;
};
export function validateCalculations(raw:unknown):CalcDefinition[]{
 if(!Array.isArray(raw)||raw.length>24)throw Error('每个测试最多保存 24 个计算器表达式。');
 const ids=new Set<string>();
 return raw.map((v:unknown)=>{
  if(!v||typeof v!=='object')throw Error('计算器条目无效');
  const o=v as CalcDefinition;
  if(typeof o.id!=='string'||!/^[\w-]{1,80}$/.test(o.id)||ids.has(o.id))throw Error('计算器条目标识无效或重复。');
  ids.add(o.id);
  if(typeof o.name!=='string'||!o.name.trim()||o.name.length>80||typeof o.formula!=='string')throw Error('请填写表达式及名称（最多 80 个字）。');
  compileExpression(o.formula);
  if(!['ac','dc','tran'].includes(o.analysis)||!['real','mag','phase','db'].includes(o.projection)||!Object.hasOwn(calcMetrics,o.metric))throw Error('计算器分析类型、表示或指标无效。');
  if(o.metric==='bandwidth'&&(o.analysis!=='ac'||o.projection!=='db'))throw Error('带宽需要 AC 分析与 dB 表示。');
  if(!['last','bandwidth'].includes(o.metric)&&o.analysis!=='tran')throw Error('时间测量需要 TRAN 分析。');
  if(typeof o.level!=='string'||o.level.length>40)throw Error('阈值或目标无效。');
  if(['rising','falling','endError'].includes(o.metric))parseEngineering(o.level);
  if(o.reference!==undefined&&(o.reference!=='sc-step'||o.metric!=='endError'))throw Error('相末参考无效。');
  const window=o.window===undefined?undefined:validateTimingWindow(o.window,o.analysis==='dc');
  if(window&&window.mode!=='range'&&o.analysis!=='tran')throw Error('触发窗口只用于 TRAN。');
  const limits:Partial<Pick<CalcDefinition,'lower'|'upper'>>={};
  for(const side of ['lower','upper'] as const){
   const raw=o[side];if(raw===undefined||raw==='')continue;
   if(typeof raw!=='string'||raw.length>40)throw Error('表达式限值格式无效。');
   if(raw.trim()){parseEngineering(raw);limits[side]=raw.trim();}
  }
  if(limits.lower&&limits.upper&&parseEngineering(limits.lower)>parseEngineering(limits.upper))throw Error('验收下限不能高于上限。');
  return {...limits,id:o.id,name:o.name.trim(),formula:o.formula.trim(),analysis:o.analysis,projection:o.projection,metric:o.metric,level:o.level,...(window?{window}:{}),...(o.reference?{reference:o.reference,...(o.scRoles?{scRoles:validateScIntegratorRoles(o.scRoles)}:{})}:{})};
 });
}

