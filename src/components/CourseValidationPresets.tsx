import type { SimulationProvenance } from '../simulationProvenance';
import { useMemo,useState } from 'react';
import type { LessonId,Params } from '../models';
import type { OutputSpec } from '../workbenchExperiment';
import { coursePresets,coursePresetUsesParams,validateCoursePresetSelection,validateCourseValidationReport } from '../courseValidation';
import type { CourseValidationReport } from '../courseValidation';
import { postSimulation,SimulationRequestError } from '../simulationRequest';
import { saveSimulationArchive,setSimulationArchivePinned } from '../resultArchive';
import type { SimulationArchive } from '../resultArchive';
import { useSessionState,useStoredSessionState } from '../useSessionState';
import { formatMosValue as fmt } from '../schematicMos';
import { parseEngineering } from '../schematic';
import { download,readStored } from '../storage';
import type { SpiceConnection } from '../spiceConnection';
import { SpiceConnectionNotice } from './SpiceConnectionNotice';
import { SpiceLog } from './SpiceLog';
import { simulationProtocols } from '../simulationProvenance';
import { acquisitionEvidenceDefaults,acquisitionEvidenceKey,validateAcquisitionEvidence,persistAcquisitionEvidence } from '../acquisitionEvidence';
import { courseHref } from '../coursePages';

const statusLabels={pass:'通过',fail:'未达标',unavailable:'不可判定'};
export default function CourseValidationPresets({lesson,params,connection,archives,onResult,onInspect}:{lesson:LessonId;params:Params;connection:SpiceConnection;archives:SimulationArchive[];onResult:(entry:SimulationArchive,spec:OutputSpec)=>void;onInspect:(source:string,spec:OutputSpec)=>void}) {
 const options=coursePresets[lesson];
 const [selected,setSelected]=useStoredSessionState('course-validation-selection','course-validation-'+lesson,options[0].id,raw=>validateCoursePresetSelection(lesson,raw));
 const preset=options.find(p=>p.id===selected)??options[0];
 const [mode,setMode]=useState<'nominal'|'current'>('nominal'),[busy,setBusy]=useState(false),[failure,setFailure]=useState(''),[errorLog,setErrorLog]=useState<string|null>(null),[saveWarning,setSaveWarning]=useState('');
 const [live,setLive]=useState<CourseValidationReport|null>(null);
 const [evidence,setEvidence]=useSessionState('@acquisition-evidence',()=>readStored(acquisitionEvidenceKey,acquisitionEvidenceDefaults,validateAcquisitionEvidence));
 const [transferMessage,setTransferMessage]=useState('');
 const [errorProvenance,setErrorProvenance]=useState<SimulationProvenance|undefined>(undefined);
 const archived=useMemo(()=>{
  const entry=archives.find(a=>a.endpoint==='/api/course-validation'&&(a.result.request as Record<string,unknown>)?.lesson===lesson&&(a.result.request as Record<string,unknown>)?.presetId===preset.id);
  if(!entry)return null;
  try{return validateCourseValidationReport(entry.result);}catch{return null;}
 },[archives,lesson,preset.id]);
 const report=live?.request.presetId===preset.id&&(!archived||live.at>=archived.at)?live:archived;
 async function run(){
  setBusy(true);setFailure('');setErrorLog(null);setErrorProvenance(undefined);setSaveWarning('');
  try {
   const result=validateCourseValidationReport(await postSimulation<CourseValidationReport>('/api/course-validation',{lesson,presetId:preset.id,paramsMode:coursePresetUsesParams(preset.id)?mode:'nominal',params},{archive:false,timeoutMs:120000}));
   setLive(result);
   const entry:SimulationArchive={id:result.id,endpoint:'/api/course-validation',at:result.at,payload:result.request,result:result as unknown as Record<string,unknown>};
   try {await saveSimulationArchive(entry);window.dispatchEvent(new Event('signal-lab:archive-updated'));}
   catch {setSaveWarning('本次结果可查看，但浏览器存档写入失败。请先导出验收报告；刷新可能丢失本次记录。');}
   const first=result.checks.find(c=>c.status!=='pass')??result.checks[0];
   onResult(entry,first.spec);
  }catch(e){setFailure(e instanceof Error?e.message:'课程验收失败');setErrorLog(e instanceof SimulationRequestError?e.log:null);setErrorProvenance(e instanceof SimulationRequestError?e.provenance:undefined);}
  finally{setBusy(false);}
 }
 const sourceUnavailable=preset.engine==='ngspice'&&connection.status!=='ready';
 async function transferSettling(check:CourseValidationReport['checks'][number]){
  if(!report||check.metric.value===null)return;
  const valueV=Math.abs(check.metric.value);
  try {setEvidence(persistAcquisitionEvidence({...evidence,useSettling:false,settling:{id:report.id+':'+check.id,kind:'settling',lesson,title:check.title,at:report.at,
   sourceArchiveId:report.id,href:courseHref(lesson,'lab','measurements'),valueV,unit:'V',
   conditions:check.explanation+' '+report.preset.limitations,spec:check.spec,window:check.window,params:report.data.params,provenance:report.provenance}}));}
  catch(error){setTransferMessage((error as Error).message);return;}
  try{await setSimulationArchivePinned(report.id,true);setTransferMessage('已保存实测相末误差来源，并固定原始仿真档案。');}
  catch(error){setTransferMessage('已保存实测相末误差快照；原始波形未能固定：'+(error as Error).message+'。请导出验收报告保留完整数据。');}
 }
 return <section className="course-validation" aria-label="课程一键仿真验收">
  <div className="panel-title"><h3>预设实验 · 一键运行与验收</h3><span className="course-engine-tag">{preset.engine==='ngspice'?'真实 ngspice':'行为级数值实验'}</span></div>
  <div className="course-measure-grid">
   <label>仿真验收预设<select aria-label="课程验收预设" value={preset.id} disabled={busy} onChange={e=>{setSelected(e.target.value);setFailure('');setErrorLog(null);setSaveWarning('');}}>{options.map(p=><option key={p.id} value={p.id}>{p.title}</option>)}</select></label>
   <label>参数来源<select aria-label="课程验收参数来源" value={coursePresetUsesParams(preset.id)?mode:'nominal'} disabled={busy||!coursePresetUsesParams(preset.id)} onChange={e=>setMode(e.target.value as typeof mode)}><option value="nominal">预设标称参数</option><option value="current">当前课程参数</option></select></label>
  </div>
  <p>{preset.description}</p><p className="course-reference">验收规格 · {preset.criterion}</p>
  <p className="plot-note">{coursePresetUsesParams(preset.id)?'可选择当前课程参数进行对比，运行不会改动课程滑块。':'采用内置电路的固定尺寸、激励和时序，课程滑块不参与此夹具。'} {preset.id==='continuous-sampling'?'输入频率对齐到 64 点相干频率，实际频率见结果参数。':''}</p>
  <div className="button-row"><button className="primary" disabled={busy||sourceUnavailable} onClick={()=>void run()}>{busy?'正在仿真并验收…':'一键运行并验收'}</button>
   {report&&<button onClick={()=>download(preset.id+'-validation.json',JSON.stringify(report,null,2),'application/json')}>导出完整验收报告</button>}
  </div>
  {sourceUnavailable&&<SpiceConnectionNotice connection={connection}/>}
  <p className="plot-note">{preset.limitations}</p>
  {failure&&<p role="alert" className="notice">本次运行失败 · {failure}{report?'。下方保留上次结果。':''}</p>}
  {saveWarning&&<p role="status" className="notice">{saveWarning}</p>}
  {transferMessage&&<p role="status">{transferMessage} <a href={courseHref(lesson,'lab','acquisition')}>打开联合采集预算</a></p>}
  {report&&<>
   <div className="course-validation-summary" role="status" data-course-validation-status={report.status}>
    <strong>{statusLabels[report.status]}</strong><span>{report.checks.filter(c=>c.status==='pass').length} / {report.checks.length} 项通过 · {report.engine} · {new Date(report.at).toLocaleString('zh-CN')}</span>
   </div>
   <p className="course-reference">本次记录的验收规格 · {report.preset.criterion}</p>
   {report.provenance&&report.provenance.measurementVersion!==simulationProtocols.measurement&&<p className="notice" role="status">此记录使用历史测量协议 {report.provenance.measurementVersion}，下表保留运行时保存的测量值与判定。</p>}
   <p className="plot-note">窗口与参考目标已按该次仿真快照计算。点击某项可在下方查看相应窗口和波形；修改自定义测量不会改写此处的验收记录。{preset.id==='continuous-sampling'?'数据源同时保留相末等间隔样本，可用于共用 FFT。':''}</p>
   <div className="course-validation-table-wrap"><table className="course-validation-table" aria-label="课程预设验收结果"><thead><tr><th>测量项 / 参考依据</th><th>实际窗口</th><th>实测值 / 目标</th><th>判定</th><th>查看</th></tr></thead><tbody>
    {report.checks.map(c=><tr key={c.id} data-validation-check={c.id} data-validation-status={c.status}>
     <td><strong>{c.title}</strong><details><summary>参考与判定依据</summary><p>{c.explanation}</p>{c.spec.target&&<p>参考值：{fmt(parseEngineering(c.spec.target.value),report.data.units[c.spec.positive])}</p>}<p>{c.metric.message}</p><code>{JSON.stringify(c.spec.window??'完整记录')}</code></details></td>
     <td>{c.window?`${fmt(c.window.start,c.xUnit,5)} ～ ${fmt(c.window.stop,c.xUnit,5)}`:'无法解析'}</td>
     <td><strong>{fmt(c.metric.value,c.metric.unit)}</strong><small>{c.spec.lower&&`≥ ${fmt(parseEngineering(c.spec.lower),c.metric.unit)} `}{c.spec.upper&&`≤ ${fmt(parseEngineering(c.spec.upper),c.metric.unit)}`}</small></td>
     <td>{statusLabels[c.status]}</td><td><button disabled={busy||!!c.unavailableReason} onClick={()=>onInspect(report.id,c.spec)} aria-label={'查看 '+c.title}>看波形</button>{c.spec.measure==='endError'&&c.metric.unit==='V'&&c.metric.value!==null&&report.data.source==='ngspice'&&<button disabled={busy} aria-label={'将 '+c.title+' 带入联合预算'} onClick={()=>void transferSettling(c)}>带入联合预算</button>}</td>
    </tr>)}
   </tbody></table></div>
   <details><summary>本次仿真参数快照</summary><pre>{JSON.stringify({preset:report.preset,parameterSource:report.request.paramsMode,courseParams:report.request.params,actualSimulationParams:report.data.params??'固定内置夹具，见网表',versions:report.provenance??'旧记录未保存完整版本信息'},null,2)}</pre></details>
  </>}
  {(report||errorLog)&&<SpiceLog provenance={failure?errorProvenance:report?.provenance} lesson={'course-validation-'+preset.id} log={errorLog??report?.log??null} at={report?.at??''} busy={busy} failed={!!failure} stale={!!failure&&!!report}/>}
 </section>;
}
