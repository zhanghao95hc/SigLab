import { useEffect,useMemo,useState } from 'react';
import type { LessonId,Params } from '../models';
import type { OutputSpec } from '../workbenchExperiment';
import { measureLabels } from '../workbenchExperiment';
import { courseModelSignals,archivedCourseSignalSets } from '../courseSignals';
import { courseMeasurement } from '../courseMeasurement';
import { courseOutput,defaultCourseMeasurementSettings,validateCourseMeasurementSettings } from '../courseMeasurementSettings';
import { flushArchive,readResultArchive } from '../resultArchive';
import type { SimulationArchive } from '../resultArchive';
import { useStoredSessionState } from '../useSessionState';
import { WorkbenchTimingEditor } from './WorkbenchTimingEditor';
import { SignalSpectrum } from './SignalSpectrum';
import { Plot } from './Plot';
import { download } from '../storage';
import { formatMosValue as fmt } from '../schematicMos';
import { parseEngineering } from '../schematic';
import { initialTimingTarget } from './WorkbenchTimingEditor';
import CourseValidationPresets from './CourseValidationPresets';
import type { SpiceConnection } from '../spiceConnection';
import '../course-measurements.css';

export default function CourseMeasurements({lesson,params,connection}:{lesson:LessonId;params:Params;connection:SpiceConnection}) {
 const [archives,setArchives]=useState<SimulationArchive[]>([]),[failure,setFailure]=useState('');
 const [stored,setStored]=useStoredSessionState('course-measurements','course-measurements-'+lesson,defaultCourseMeasurementSettings,validateCourseMeasurementSettings);
 const [zoom,setZoom]=useState(false);
 useEffect(()=>{
  let active=true;
  const load=()=>void flushArchive().then(readResultArchive).then(rows=>{if(active){setArchives(rows);setFailure('');}}).catch(()=>{if(active)setFailure('仿真存档未能读取，当前可继续测量模型数据。');});
  load();window.addEventListener('signal-lab:archive-updated',load);
  return()=>{active=false;window.removeEventListener('signal-lab:archive-updated',load);};
 },[lesson]);
 const model=useMemo(()=>({...courseModelSignals(lesson,params),params}),[lesson,params]);
 const datasets=useMemo(()=>[model,...archives.flatMap(a=>archivedCourseSignalSets(lesson,a))],[model,archives,lesson]);
 const data=datasets.find(s=>s.id===stored.source)||model;
 const spec=stored.source===data.id?stored.spec:courseOutput(data);
 const referenceMatches=spec.positive===data.positive&&(spec.negative||'0')===(data.negative||'0');
 const output=useMemo(()=>courseMeasurement(data,spec),[data,spec]);
 const domain:[number,number]=[data.rows[0][0],data.rows.at(-1)![0]];
 const interval=output.window??{start:domain[0],stop:domain[1]};
 const range:[number,number]=zoom&&output.window?[output.window.start,output.window.stop]:domain;
 const activePoints=output.points.filter(p=>p.x>=range[0]&&p.x<=range[1]&&p.y!==null);
 let min=Infinity,max=-Infinity;
 for(const p of activePoints){min=Math.min(min,p.y!);max=Math.max(max,p.y!);}
 const pad=Math.max((max-min)*.1,Math.max(Math.abs(min),Math.abs(max))*1e-3,1e-12);
 const yDomain:[number,number]|undefined=Number.isFinite(min)?[min-pad,max+pad]:undefined;
 function edit(patch:Partial<OutputSpec>){setStored({version:1,source:data.id,spec:{...spec,...patch}});}
 function measure(measure:OutputSpec['measure']){
  const initial=initialTimingTarget(measure);
  const value=referenceMatches?data.reference?.value??0:0;
  const target=initial?{...initial,value:String(value),
   ...(measure==='settlingTarget'?{band:String(Math.max(Math.abs(value)*.001,1e-6)),hold:String((domain[1]-domain[0])*.05)}:{})}:undefined;
  edit({measure,target});
 }
 const windowUnit=output.xUnit;
 const timeMeasures=['rise','settling','settlingTarget','endError'];
 function inspect(source:string,spec:OutputSpec){setStored({version:1,source,spec});setZoom(true);}
 return <section className="panel course-measurements" aria-label="课程测量窗口与参考目标">
  <CourseValidationPresets key={lesson} lesson={lesson} params={params} connection={connection} archives={archives}
   onResult={(entry,spec)=>{setArchives(prior=>[entry,...prior.filter(a=>a.id!==entry.id)]);inspect(entry.id,spec);}}
   onInspect={(source,spec)=>{inspect(source,spec);document.querySelector('.course-window')?.scrollIntoView({behavior:'smooth',block:'start'});}}/>
  <h3>选择数据与测量</h3>
  <div className="course-measure-grid">
   <label>数据源<select aria-label="课程测量数据源" value={data.id} onChange={e=>{const next=datasets.find(s=>s.id===e.target.value)!;setStored({version:1,source:next.id,spec:courseOutput(next)});setZoom(false);}}>
    {datasets.map(s=><option key={s.id} value={s.id}>{s.source} · {s.title}{s.at?' · '+new Date(s.at).toLocaleString('zh-CN'):''}</option>)}
   </select></label>
   <label>正端节点<select aria-label="课程测量正端" value={spec.positive} onChange={e=>edit({positive:e.target.value,kind:data.units[e.target.value]==='A'?'current':'voltage',negative:'0',target:undefined,measure:spec.target?'last':spec.measure})}>{data.nodes.map(n=><option key={n}>{n}</option>)}</select></label>
   <label>负端节点<select aria-label="课程测量负端" value={spec.negative} onChange={e=>edit({negative:e.target.value,target:undefined,measure:spec.target?'last':spec.measure})}><option value="0">0</option>{data.nodes.filter(n=>data.units[n]===data.units[spec.positive]).map(n=><option key={n}>{n}</option>)}</select></label>
   <label>测量指标<select aria-label="课程测量指标" value={spec.measure} onChange={e=>measure(e.target.value as OutputSpec['measure'])}>
    {Object.entries(measureLabels).filter(([id])=>!['zero','bandwidth'].includes(id)&&(output.timeBased||!timeMeasures.includes(id))).map(([id,label])=><option key={id} value={id}>{label}</option>)}
   </select></label>
   <label>目标下限<input value={spec.lower} aria-label="课程指标下限" onChange={e=>edit({lower:e.target.value})} placeholder="不限"/></label>
   <label>目标上限<input value={spec.upper} aria-label="课程指标上限" onChange={e=>edit({upper:e.target.value})} placeholder="不限"/></label>
  </div>
  <p className="plot-note">{data.source} · {data.rows.length} 点 · {data.note}</p>
  {data.params&&data.source==='ngspice'&&JSON.stringify(data.params)!==JSON.stringify(params)&&<p className="notice">所选仿真来自已保存的参数快照，读数对应该次电路与激励。</p>}
  {failure&&<p role="status" className="notice">{failure}</p>}
  {data.reference&&referenceMatches&&<p className="course-reference">参考来源 · {data.reference.description} · {fmt(data.reference.value,output.unit)}
   <button onClick={()=>edit({measure:'endError',target:{value:String(data.reference!.value),band:'',hold:''}})}>采用此参考目标</button></p>}
  <details className="course-window" open><summary>测量窗口与参考目标设置</summary>
   <WorkbenchTimingEditor key={JSON.stringify([data.id,spec.measure,spec.window,spec.target])} spec={spec} nodes={data.nodes} nodeUnits={data.units}
    startTime={domain[0]} stopTime={domain[1]} axisUnit={windowUnit} signalUnit={output.unit} timeBased={output.timeBased}
    onApply={patch=>edit(patch)}/>
  </details>
  <div className="course-measure-readout" role="status" data-course-measure-status={output.status}>
   <div><span>{measureLabels[spec.measure]}</span><strong data-course-measure-value={output.metric.value??undefined}>{fmt(output.metric.value,output.metric.unit)}</strong></div>
   <div><span>实际测量范围</span><strong>{fmt(interval.start,windowUnit,6)} ～ {fmt(interval.stop,windowUnit,6)}</strong></div>
   <div><span>目标判定</span><strong>{({pass:'通过',fail:'未通过',info:'未设上下限',unavailable:'不可判定'} as Record<string,string>)[output.status]}</strong></div>
  </div>
  <p>{output.metric.message}</p>
  <div className="button-row"><label><input type="checkbox" checked={zoom} onChange={e=>setZoom(e.target.checked)}/>放大到测量窗口</label>
   <button onClick={()=>download('course-measurement.json',JSON.stringify({lesson,source:{id:data.id,title:data.title,origin:data.source,at:data.at,params:data.params,note:data.note},spec,resolvedWindow:output.window,metric:output.metric,status:output.status},null,2),'application/json')}>导出测量与参考条件</button>
   <button onClick={()=>download('course-measurement-wave.csv','x,value\n'+output.points.map(p=>[p.x,p.y??''].join(',')).join('\n'),'text/csv;charset=utf-8')}>导出完整输出波形</button>
  </div>
  <Plot title="课程测量波形" series={[{label:spec.negative&&spec.negative!=='0'?spec.positive+'−'+spec.negative:spec.positive,color:'var(--trace-primary)',points:output.points.filter(p=>p.y!==null).map(p=>({x:p.x,y:p.y!}))},
   ...(spec.target?[{label:'参考目标',color:'var(--trace-secondary)',dashed:true,points:[{x:domain[0],y:parseEngineering(spec.target.value)},{x:domain[1],y:parseEngineering(spec.target.value)}]}]:[])]}
   xDomain={range} yDomain={yDomain} xLabel={'横轴 / '+windowUnit} yLabel={output.unit} formatX={v=>fmt(v)} measurementWindow={output.window}/>
  {output.timeBased&&output.points.length>=64&&<SignalSpectrum key={data.id+'|'+spec.positive+'|'+spec.negative}
   points={output.points} start={interval.start} stop={interval.stop} unit={output.unit} xUnit={windowUnit}
   fundamental={data.fundamental} fullScalePeak={data.fullScalePeak} sampleRate={data.sampleRate} steady={data.steady} sourceLabel={data.source+' · '+data.title+(data.at?' · '+data.at:'')}
   onCoherentWindow={stop=>edit({window:{mode:'range',start:String(interval.start),stop:String(stop)}})}/>}
  {!output.timeBased&&<p className="plot-note">当前数据为静态扫描，横轴范围用于统计所选偏置或码区间。时序与 FFT 可选择本章的时间波形数据。</p>}
 </section>;
}
