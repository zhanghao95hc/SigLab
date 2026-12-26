import { useEffect,useMemo,useRef,useState } from 'react';
import type { LessonId,Params } from '../models';
import type { OutputSpec } from '../workbenchExperiment';
import { measureLabels } from '../workbenchExperiment';
import { courseModelSignals,archivedCourseSignalSets,courseArchiveRelevant } from '../courseSignals';
import { courseMeasurement } from '../courseMeasurement';
import { courseOutput,defaultCourseMeasurementSettings,validateCourseMeasurementSettings } from '../courseMeasurementSettings';
import { flushArchive,readResultArchive,setSimulationArchivePinned } from '../resultArchive';
import type { SimulationArchive } from '../resultArchive';
import { useSessionState,useStoredSessionState } from '../useSessionState';
import { WorkbenchTimingEditor } from './WorkbenchTimingEditor';
import { SignalSpectrum } from './SignalSpectrum';
import { Plot } from './Plot';
import { download,readStored } from '../storage';
import { formatMosValue as fmt } from '../schematicMos';
import { parseEngineering } from '../schematic';
import { initialTimingTarget } from './WorkbenchTimingEditor';
import CourseValidationPresets from './CourseValidationPresets';
import type { SpiceConnection } from '../spiceConnection';
import { validateCircuitResult } from '../workbenchHistoryModel';
import { acquisitionEvidenceDefaults,acquisitionEvidenceKey,validateAcquisitionEvidence,persistAcquisitionEvidence } from '../acquisitionEvidence';
import { courseHref } from '../coursePages';
import { sameParams } from '../explorations';
import '../course-measurements.css';
import '../course-measurement-layout.css';

export default function CourseMeasurements({lesson,params,connection}:{lesson:LessonId;params:Params;connection:SpiceConnection}) {
 const [archives,setArchives]=useState<SimulationArchive[]>([]),[failure,setFailure]=useState('');
 const [archivesLoaded,setArchivesLoaded]=useState(false);
 const review=useRef<HTMLHeadingElement>(null);
 const [stored,setStored]=useStoredSessionState('course-measurements','course-measurements-'+lesson,defaultCourseMeasurementSettings,validateCourseMeasurementSettings);
 const [zoom,setZoom]=useState(false);
 const [spectrumVisited,setSpectrumVisited]=useState(false);
 const [budgetEvidence,setEvidence]=useSessionState('@acquisition-evidence',()=>readStored(acquisitionEvidenceKey,acquisitionEvidenceDefaults,validateAcquisitionEvidence));
 const [noiseSource,setNoiseSource]=useState(''),[transferMessage,setTransferMessage]=useState('');
 useEffect(()=>{
  let active=true,revision=0;
  const load=()=>{
   const request=++revision;
   void flushArchive().then(()=>readResultArchive(row=>courseArchiveRelevant(lesson,row))).then(rows=>{
    if(active&&request===revision){setArchives(rows);setArchivesLoaded(true);setFailure('');}
   }).catch(()=>{if(active&&request===revision)setFailure('仿真存档未能读取，当前可继续测量模型数据。');});
  };
  load();window.addEventListener('signal-lab:archive-updated',load);
  return()=>{active=false;window.removeEventListener('signal-lab:archive-updated',load);};
 },[lesson]);
 const model=useMemo(()=>({...courseModelSignals(lesson,params,stored.tone),params}),[lesson,params,stored.tone]);
 const datasets=useMemo(()=>[model,...archives.flatMap(a=>archivedCourseSignalSets(lesson,a))],[model,archives,lesson]);
 const noiseSources=useMemo(()=>archives.flatMap(entry=>{
  if(entry.endpoint!=='/api/folded-performance'&&entry.endpoint!=='/api/schematic-noise')return [];
  try{
   const circuit=validateCircuitResult(entry.endpoint==='/api/folded-performance'?entry.result.circuit:entry.result);
   return circuit.noise?.inputUnit==='V'&&circuit.noise.inputRms!==null?[{entry,circuit}]:[];
  }catch{return [];}
 }),[archives]);
 const selectedNoise=noiseSources.find(source=>source.entry.id===(noiseSource||budgetEvidence.noise?.sourceArchiveId))??noiseSources[0];
 const data=datasets.find(s=>s.id===stored.source)||model;
 const spec=useMemo(()=>stored.source===data.id?stored.spec:courseOutput(data),[stored,data]);
 const referenceMatches=spec.positive===data.positive&&(spec.negative||'0')===(data.negative||'0');
 const targetValue=spec.target?parseEngineering(spec.target.value):undefined;
 const reading=spec.negative&&spec.negative!=='0'?spec.positive+' − '+spec.negative:spec.positive;
 const output=useMemo(()=>courseMeasurement(data,spec),[data,spec]);
 const domain:[number,number]=[data.rows[0][0],data.rows.at(-1)![0]];
 const interval=output.window??{start:domain[0],stop:domain[1]};
 const range:[number,number]=zoom&&output.window?[output.window.start,output.window.stop]:domain;
 const activePoints=output.points.filter(p=>p.x>=range[0]&&p.x<=range[1]&&p.y!==null);
 let min=Infinity,max=-Infinity;
 for(const p of activePoints){min=Math.min(min,p.y!);max=Math.max(max,p.y!);}
 const pad=Math.max((max-min)*.1,Math.max(Math.abs(min),Math.abs(max))*1e-3,1e-12);
 const yDomain:[number,number]|undefined=Number.isFinite(min)?[min-pad,max+pad]:undefined;
 function edit(patch:Partial<OutputSpec>){setStored({...stored,version:1,source:data.id,spec:{...spec,...patch}});}
 function measure(measure:OutputSpec['measure']){
  const initial=initialTimingTarget(measure);
  const value=referenceMatches?data.reference?.value??0:0;
  const target=initial?{...initial,value:String(value),
   ...(measure==='settlingTarget'?{band:String(Math.max(Math.abs(value)*.001,1e-6)),hold:String((domain[1]-domain[0])*.05)}:{})}:undefined;
  edit({measure,target});
 }
 const windowUnit=output.xUnit;
 const metricUnit=['rise','settling','settlingTarget'].includes(spec.measure)?windowUnit:output.unit;
 const timeMeasures=['rise','settling','settlingTarget','endError'];
 function inspect(source:string,spec:OutputSpec){setStored({...stored,version:1,source,spec});setZoom(true);}
 async function transferNoise(){
  if(!selectedNoise)return;
  const {entry,circuit}=selectedNoise,noise=circuit.noise!;
  try {setEvidence(persistAcquisitionEvidence({...budgetEvidence,useNoise:false,noise:{id:entry.id+':input-noise',kind:'noise',lesson:'folded',title:'输入参考积分噪声',at:entry.at,sourceArchiveId:entry.id,
   href:courseHref('folded','lab','measurements'),valueV:noise.inputRms!,unit:'V',provenance:circuit.provenance,
   conditions:`NOISE 输入参考源 ${noise.config.source}；积分频带 ${noise.config.start}–${noise.config.stop} Hz。此项是小信号输入参考 RMS，映射为联合预算的输入噪声，需核对带宽与偏置。`}}));}
  catch(error){setTransferMessage((error as Error).message);return;}
  try{await setSimulationArchivePinned(entry.id,true,entry);setTransferMessage('已保存输入噪声来源，并固定原始 NOISE 档案。');}
  catch(error){setTransferMessage('已保存输入噪声来源；原始 NOISE 档案未能固定：'+(error as Error).message+'。请另行导出。');}
 }
 return <section className="panel course-measurements" aria-label="课程测量窗口与参考目标">
  <CourseValidationPresets key={lesson} lesson={lesson} params={params} connection={connection} archives={archives}
   onResult={(entry,spec)=>{setArchives(prior=>[entry,...prior.filter(a=>a.id!==entry.id)]);if(spec)inspect(entry.id,spec);}}
   onInspect={(source,spec)=>{
    inspect(source,spec);
    review.current?.focus({preventScroll:true});
    review.current?.scrollIntoView({block:'start'});
   }}/>
  {['folded','noise'].includes(lesson)&&<section className="acquisition-evidence" aria-label="实测噪声与联合预算"><h3>将输入噪声带入联合预算</h3>
   {selectedNoise?<><label>NOISE 原始存档<select aria-label="联合预算噪声来源" value={selectedNoise.entry.id} onChange={e=>setNoiseSource(e.target.value)}>{noiseSources.map(({entry})=><option key={entry.id} value={entry.id}>{entry.endpoint} · {new Date(entry.at).toLocaleString('zh-CN')}</option>)}</select></label>
    <p>输入参考积分噪声 {fmt(selectedNoise.circuit.noise!.inputRms,'V')}；请在联合项目中核对频带、参考端和偏置，再选择采用。</p><button onClick={()=>void transferNoise()}>保存此输入噪声到联合预算</button></>:<p>先运行课程 05 的“噪声与预算”NOISE，随后在这里选择保存的输入参考噪声。</p>}
   {transferMessage&&<p role="status">{transferMessage} <a href={courseHref(lesson,'lab','acquisition')}>打开联合采集预算</a></p>}
  </section>}
  <div className="measure-heading">
   <h3 ref={review} tabIndex={-1}>自定义测量</h3>
   <span>{data.id==='model'?'当前课程模型':data.source==='ngspice'?'ngspice 仿真记录':'行为级计算记录'}</span>
  </div>
  <p className="measure-context">独立调整信号、窗口和目标，保留原验收结论。</p>
  {archivesLoaded&&stored.source&&stored.source!==data.id&&<p className="notice" role="status">已保存的数据源无法载入，当前显示课程模型。</p>}
  <div className="course-measure-grid measure-editors">
   <label>数据源<select aria-label="课程测量数据源" value={data.id} onChange={e=>{const next=datasets.find(s=>s.id===e.target.value)!;setStored({...stored,version:1,source:next.id,spec:courseOutput(next)});setZoom(false);}}>
    {datasets.map(s=><option key={s.id} value={s.id}>{s.source} · {s.title}{s.at?' · '+new Date(s.at).toLocaleString('zh-CN'):''}</option>)}
   </select></label>
   <label>正端节点<select aria-label="课程测量正端" value={spec.positive} onChange={e=>edit({positive:e.target.value,kind:data.units[e.target.value]==='A'?'current':'voltage',negative:'0',target:undefined,measure:spec.target?'last':spec.measure})}>{data.nodes.map(n=><option key={n}>{n}</option>)}</select></label>
   <label>负端节点<select aria-label="课程测量负端" value={spec.negative} onChange={e=>edit({negative:e.target.value,target:undefined,measure:spec.target?'last':spec.measure})}><option value="0">0</option>{data.nodes.filter(n=>data.units[n]===data.units[spec.positive]).map(n=><option key={n}>{n}</option>)}</select></label>
   <label>测量指标<select aria-label="课程测量指标" value={spec.measure} onChange={e=>measure(e.target.value as OutputSpec['measure'])}>
    {Object.entries(measureLabels).filter(([id])=>!['zero','bandwidth'].includes(id)&&(output.timeBased||!timeMeasures.includes(id))).map(([id,label])=><option key={id} value={id}>{label}</option>)}
   </select></label>
   <label>目标下限 / {metricUnit}<input value={spec.lower} aria-label="课程指标下限" onChange={e=>edit({lower:e.target.value})} placeholder="不限"/></label>
   <label>目标上限 / {metricUnit}<input value={spec.upper} aria-label="课程指标上限" onChange={e=>edit({upper:e.target.value})} placeholder="不限"/></label>
  </div>
  {data.tone&&<div className="notice">
   <label>采样测量输入频率 <select value={data.tone.mode} onChange={e=>setStored({...stored,tone:e.target.value as typeof stored.tone})}>
    <option value="follow">跟随课程输入</option><option value="coherent">调整到相干频点</option><option value="half-bin">半频点泄漏演示</option>
   </select></label>
   <p>设定 {data.tone.requestedHz} Hz · 实际 {data.tone.actualHz} Hz · 折叠后 {data.tone.aliasHz} Hz · fs {data.tone.sampleRateHz} Hz · {data.tone.length} 点</p>
   {data.tone.actualHz!==data.tone.requestedHz&&<strong>仅此测量按所选模式调整测试音，课程输入参数保持不变。</strong>}
  </div>}
  <p className="plot-note">{data.source} · {data.rows.length} 点 · {data.note}</p>
  {data.params&&data.id!=='model'&&!sameParams(data.params,params)&&<p className="notice">此记录与当前课程参数不同，读数对应保存时的条件。</p>}
  {failure&&<p role="status" className="notice">{failure}</p>}
  {data.reference&&referenceMatches&&(data.id==='model'||targetValue===undefined||targetValue===data.reference.value)&&<p className="course-reference">参考来源 · {data.reference.description} · {fmt(data.reference.value,output.unit)}
   {targetValue!==data.reference.value&&<button onClick={()=>edit({measure:'endError',target:{value:String(data.reference!.value),band:'',hold:''}})}>采用此参考目标</button>}</p>}
  <details className="course-window"><summary>测量窗口与参考目标设置{targetValue!==undefined&&<span> · 目标 {fmt(targetValue,output.unit)}</span>}</summary>
   <WorkbenchTimingEditor key={JSON.stringify([data.id,spec.measure,spec.window,spec.target])} spec={spec} nodes={data.nodes} nodeUnits={data.units}
    startTime={domain[0]} stopTime={domain[1]} axisUnit={windowUnit} signalUnit={output.unit} timeBased={output.timeBased}
    onApply={patch=>edit(patch)}/>
  </details>
  <div className="course-measure-readout" role="status" data-course-measure-status={output.status}>
   <div><span>{reading} · {measureLabels[spec.measure]}</span><strong data-course-measure-value={output.metric.value??undefined}>{fmt(output.metric.value,output.metric.unit)}</strong></div>
   <div><span>实际测量范围</span><strong>{spec.window&&!output.window?'窗口无法解析':fmt(interval.start,windowUnit,6)+' ～ '+fmt(interval.stop,windowUnit,6)}</strong></div>
   <div><span>自定义判定</span><strong>{({pass:'通过',fail:'未达标',info:'未设上下限',unavailable:'不可判定'} as Record<string,string>)[output.status]}</strong></div>
  </div>
  {output.metric.message&&<p className={output.status==='unavailable'?'notice':'plot-note'}>{output.metric.message}</p>}
  <div className="button-row measure-exports"><label><input type="checkbox" disabled={!output.window} checked={zoom&&!!output.window} onChange={e=>setZoom(e.target.checked)}/>放大到测量窗口</label>
   <button onClick={()=>download('course-measurement.json',JSON.stringify({lesson,source:{id:data.id,title:data.title,origin:data.source,at:data.at,params:data.params,tone:data.tone,note:data.note},spec,resolvedWindow:output.window,metric:output.metric,status:output.status},null,2),'application/json')}>导出测量与参考条件</button>
   <button onClick={()=>download('course-measurement-wave.csv','x,value\n'+output.points.map(p=>[p.x,p.y??''].join(',')).join('\n'),'text/csv;charset=utf-8')}>导出完整输出波形</button>
  </div>
  <Plot title="课程测量波形" series={[{label:reading,color:'var(--trace-primary)',points:output.points},
   ...(targetValue!==undefined?[{label:'参考目标',color:'var(--trace-secondary)',dashed:true,points:[{x:domain[0],y:targetValue},{x:domain[1],y:targetValue}]}]:[])]}
   xDomain={range} yDomain={yDomain} xLabel={'横轴 / '+windowUnit} yLabel={output.unit} formatX={v=>fmt(v)} formatY={v=>fmt(v)} measurementWindow={output.window}/>
  {output.timeBased&&output.points.length>=64&&<details className="course-fft" onToggle={e=>{if(e.currentTarget.open)setSpectrumVisited(true);}}>
   <summary>FFT 频谱 · 适用于稳态单音</summary>
   {spectrumVisited&&<SignalSpectrum toneMetadata={data.tone} key={data.id+'|'+spec.positive+'|'+spec.negative+'|'+data.fundamental}
   points={output.points} start={interval.start} stop={interval.stop} unit={output.unit} xUnit={windowUnit}
   fundamental={data.fundamental} fullScalePeak={data.fullScalePeak} sampleRate={data.sampleRate} steady={data.steady} sourceLabel={data.source+' · '+data.title+(data.at?' · '+data.at:'')}
   onCoherentWindow={stop=>edit({window:{mode:'range',start:String(interval.start),stop:String(stop)}})}/>}</details>}
  {!output.timeBased&&<p className="plot-note">当前数据为静态扫描，横轴范围用于统计所选偏置或码区间。时序与 FFT 可选择本章的时间波形数据。</p>}
 </section>;
}
