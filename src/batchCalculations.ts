import type { CircuitResult } from './schematic.ts';
import { parseEngineering } from './schematic.ts';
import type { CalcDefinition } from './waveCalculationSpec.ts';
import { evaluateCalculation } from './waveCalculator.ts';
import type { ResolvedTimingWindow } from './workbenchTiming.ts';

export type BatchMeasurement={id:string;value:number|null;unit:string;status:'pass'|'fail'|'info'|'unavailable';margin:number|null;message:string;window?:ResolvedTimingWindow;marker?:number;target?:number};

export function gradeCalculation(value:number|null,d:Pick<CalcDefinition,"lower"|"upper">):Pick<BatchMeasurement,'status'|'margin'>{
 if(value===null)return {status:'unavailable',margin:null};
 if(!d.lower&&!d.upper)return {status:'info',margin:null};
 const margin=Math.min(d.lower?value-parseEngineering(d.lower):Infinity,d.upper?parseEngineering(d.upper)-value:Infinity);
 return {status:margin>=0?'pass':'fail',margin};
}
export function measureCalculations(result:CircuitResult,definitions:CalcDefinition[]=[]):BatchMeasurement[]{
 return definitions.filter(d=>d.analysis===result.analysis.kind&&!result.noise).map(d=>{
  const {value,metricUnit:unit,message,window,marker,target}=evaluateCalculation(result,d);
  return {id:d.id,value,unit,message,...gradeCalculation(value,d),...(window&&{window}),...(marker!==undefined&&{marker}),...(target!==undefined&&{target})};
 });
}
const finite=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);
export function validateBatchMeasurements(raw:unknown,definitions:CalcDefinition[]):BatchMeasurement[]{
 if(!Array.isArray(raw)||raw.length>definitions.length)throw Error('批次表达式测量数量无效');
 const ids=new Set<string>();
 return raw.map((m:BatchMeasurement)=>{
  const d=definitions.find(d=>d.id===m?.id);
  if(!d||ids.has(d.id)||m.value!==null&&!finite(m.value)||typeof m.unit!=='string'||m.unit.length>160||typeof m.message!=='string'||m.message.length>1024)throw Error('批次表达式测量无效');
  ids.add(d.id);
  const {status,margin}=gradeCalculation(m.value,d);
  if(status!==m.status||margin!==m.margin)throw Error('表达式测量与冻结的限值不一致');
  const w=m.window;
  if(m.value!==null&&!w||w&&(!finite(w.start)||!finite(w.stop)||w.start>=w.stop||[w.edge,w.endEdge].some(v=>v!==undefined&&!finite(v)))||m.target!==undefined&&!finite(m.target)||m.marker!==undefined&&(!finite(m.marker)||!w||m.marker<w.start||m.marker>w.stop))throw Error('表达式测量窗口无效');
  return {id:d.id,value:m.value,status,margin,unit:m.unit,message:m.message,...(w&&{window:{start:w.start,stop:w.stop,edge:w.edge,endEdge:w.endEdge}}),...(m.marker!==undefined&&{marker:m.marker}),...(m.target!==undefined&&{target:m.target})};
 });
}
export function expressionVerdict(definitions:CalcDefinition[],metrics:BatchMeasurement[]=[]){
 const scored=definitions.filter(d=>d.lower||d.upper);
 if(!scored.length)return 'info';
 const statuses=scored.map(d=>metrics.find(m=>m.id===d.id)?.status);
 if(statuses.includes('fail'))return 'fail';
 return statuses.every(s=>s==='pass')?'pass':'unavailable';
}
export function worstMeasurement<T extends {metric?:BatchMeasurement}>(rows:T[]){
 return rows.reduce<T|undefined>((worst,r)=>r.metric?.margin!=null&&(!worst||r.metric.margin<worst.metric!.margin!)?r:worst,undefined);
}

