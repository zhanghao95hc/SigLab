import type { CourseSignals } from './courseSignals.ts';
import type { OutputSpec } from './workbenchExperiment.ts';
import { clipWave,measureWave } from './workbenchWaveforms.ts';
import type { WavePoint } from './workbenchWaveforms.ts';
import { measureTimingTarget,resolveTimingWindow,validateTimingWindow } from './workbenchTiming.ts';
import type { ResolvedTimingWindow } from './workbenchTiming.ts';
import { parseEngineering } from './schematic.ts';

export function courseMeasurement(data:CourseSignals,spec:OutputSpec) {
 const timeBased=data.axis==='time'||data.axis==='cycle',unit=data.units[spec.positive]||'V';
 const xUnit=data.axis==='time'?'s':data.axis==='cycle'?'周期':data.axis==='code'?'code':'V';
 const pi=data.nodes.indexOf(spec.positive)+1,ni=spec.negative&&spec.negative!=='0'?data.nodes.indexOf(spec.negative)+1:0;
 let points:WavePoint[]=[],window:ResolvedTimingWindow|undefined;
 try {
  if(!pi||spec.negative&&spec.negative!=='0'&&!ni)throw Error('输出节点不在此数据源中');
  if(ni&&data.units[spec.negative]!==unit)throw Error('差分两端需要相同单位');
  points=data.rows.map(row=>({x:row[0],y:row[pi]-(ni?row[ni]:0)}));
  let measured=points;
  if(spec.window) {
   if(timeBased)window=resolveTimingWindow({analysis:{kind:'tran'},nodes:data.nodes,rows:data.rows},spec.window);
   else {
    const w=validateTimingWindow(spec.window,true);
    if(w.mode!=='range')throw Error('静态扫描使用固定横轴范围');
    window={start:parseEngineering(w.start),stop:parseEngineering(w.stop)};
   }
   measured=clipWave(points,window.start,window.stop);
  }
  const analysis=timeBased?'tran':'dc';
  let metric=spec.measure==='endError'||spec.measure==='settlingTarget'?
   measureTimingTarget(measured,spec.measure,analysis,unit,spec.target):measureWave(measured,spec.measure,analysis,unit);
  if(data.axis==='cycle'&&metric.unit==='s')metric={...metric,unit:'周期'};
  const lo=spec.lower.trim()?parseEngineering(spec.lower):null,hi=spec.upper.trim()?parseEngineering(spec.upper):null;
  if(lo!==null&&hi!==null&&lo>hi)throw Error('目标下限大于上限');
  const status=metric.value===null?'unavailable':lo===null&&hi===null?'info':(lo===null||metric.value>=lo)&&(hi===null||metric.value<=hi)?'pass':'fail';
  return {points,measured,window,metric,status,unit,xUnit,timeBased};
 }catch(error){
  return {points,measured:[],window,metric:{value:null,unit,message:(error as Error).message},status:'unavailable',unit,xUnit,timeBased};
 }
}
