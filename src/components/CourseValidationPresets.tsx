import type { SimulationProvenance } from '../simulationProvenance';
import { useMemo,useState } from 'react';
import type { LessonId,Params } from '../models';
import { defaults } from '../models';
import { sameParams } from '../explorations';
import { measureLabels } from '../workbenchExperiment';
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
import { SimulationProvenanceDetails } from './SimulationProvenanceDetails';
import { simulationProtocols } from '../simulationProvenance';
import { acquisitionEvidenceDefaults,acquisitionEvidenceKey,validateAcquisitionEvidence,persistAcquisitionEvidence } from '../acquisitionEvidence';
import { courseHref } from '../coursePages';

const statusLabels={pass:'通过',fail:'未达标',unavailable:'不可判定'};
export default function CourseValidationPresets({lesson,params,connection,archives,onResult,onInspect}:{lesson:LessonId;params:Params;connection:SpiceConnection;archives:SimulationArchive[];onResult:(entry:SimulationArchive,spec?:OutputSpec)=>void;onInspect:(source:string,spec:OutputSpec)=>void}) {
 const options=coursePresets[lesson];
 const [selected,setSelected]=useStoredSessionState('course-validation-selection','course-validation-'+lesson,options[0].id,raw=>validateCoursePresetSelection(lesson,raw));
 const preset=options.find(p=>p.id===selected)??options[0];
 const [mode,setMode]=useState<'nominal'|'current'>('nominal'),[busy,setBusy]=useState(false),[failure,setFailure]=useState(''),[errorLog,setErrorLog]=useState<string|null>(null),[saveWarning,setSaveWarning]=useState('');
 const [live,setLive]=useState<CourseValidationReport|null>(null);
 const [evidence,setEvidence]=useSessionState('@acquisition-evidence',()=>readStored(acquisitionEvidenceKey,acquisitionEvidenceDefaults,validateAcquisitionEvidence));
 const [transferMessage,setTransferMessage]=useState('');
 const [errorProvenance,setErrorProvenance]=useState<SimulationProvenance|undefined>(undefined);
 const [failureAt,setFailureAt]=useState('');
 const archived=useMemo(()=>{
  const entry=archives.find(a=>a.endpoint==='/api/course-validation'&&(a.result.request as Record<string,unknown>)?.lesson===lesson&&(a.result.request as Record<string,unknown>)?.presetId===preset.id);
  if(!entry)return null;
  try{return validateCourseValidationReport(entry.result);}catch{return null;}
 },[archives,lesson,preset.id]);
 const report=live?.request.presetId===preset.id&&(!archived||live.at>=archived.at)?live:archived;
 const adjustable=coursePresetUsesParams(preset.id);
 const sourceMode=adjustable?mode:'nominal';
 const changed=report&&(report.request.paramsMode!==sourceMode||
  (adjustable&&!sameParams(report.request.params,sourceMode==='current'?params:defaults[lesson]))||
  report.preset.criterion!==preset.criterion||report.preset.engine!==preset.engine);
 async function run(){
  setBusy(true);setFailure('');setErrorLog(null);setErrorProvenance(undefined);setSaveWarning('');setTransferMessage('');
  try {
   const result=validateCourseValidationReport(await postSimulation<CourseValidationReport>('/api/course-validation',{lesson,presetId:preset.id,paramsMode:sourceMode,params},{archive:false,timeoutMs:120000}));
   setLive(result);
   const entry:SimulationArchive={id:result.id,endpoint:'/api/course-validation',at:result.at,payload:result.request,result:result as unknown as Record<string,unknown>};
   try {await saveSimulationArchive(entry);window.dispatchEvent(new Event('signal-lab:archive-updated'));}
   catch {setSaveWarning('本次结果可查看，但浏览器存档写入失败。请先导出验收报告；刷新可能丢失本次记录。');}
   const first=result.checks.find(c=>c.status==='fail')??result.checks.find(c=>c.status==='pass');
   onResult(entry,first?.spec);
  }catch(e){setFailureAt(new Date().toISOString());setFailure(e instanceof Error?e.message:'课程验收失败');setErrorLog(e instanceof SimulationRequestError?e.log:null);setErrorProvenance(e instanceof SimulationRequestError?e.provenance:undefined);}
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
  <div className="measure-heading">
   <h3>预设验收</h3><span>{preset.engine==='ngspice'?'ngspice 电路仿真':'行为级计算 · 不调用 SPICE'}</span>
  </div>
  <div className="validation-setup">
   <div className="course-measure-grid">
    <label>实验预设<select aria-label="课程验收预设" value={preset.id} disabled={busy} onChange={e=>{
     setSelected(e.target.value);setFailure('');setErrorLog(null);setSaveWarning('');setTransferMessage('');
    }}>{options.map(p=><option key={p.id} value={p.id}>{p.title}</option>)}</select></label>
    <label>参数来源<select aria-label="课程验收参数来源" value={sourceMode} disabled={busy||!adjustable} onChange={e=>setMode(e.target.value as typeof mode)}>
     <option value="nominal">{adjustable?'预设标称参数':'固定电路与激励'}</option>
     {adjustable&&<option value="current">当前课程参数</option>}
    </select></label>
    <button className="primary" disabled={busy||sourceUnavailable} onClick={()=>void run()}>{busy?'正在计算并验收…':'一键运行并验收'}</button>
   </div>
   <dl className="validation-guide">
    <dt>{sourceMode==='current'?'标称对照':'实验条件'}</dt><dd>{preset.description}</dd>
    <dt>通过条件</dt><dd>{preset.criterion}</dd>
    <dt>适用范围</dt><dd>{preset.limitations}</dd>
   </dl>
   {sourceMode==='current'&&<p className="plot-note">本次将读取<a href={courseHref(lesson,'lab','core')}>本章基础实验</a>的课程参数，预设的测试方式保持不变。</p>}
   {preset.id==='continuous-sampling'&&<p className="plot-note">输入频率会对齐到 64 点相干频率，实际数值见运行后的参数快照。</p>}
  </div>
  {sourceUnavailable&&<SpiceConnectionNotice connection={connection}/>}
  {failure&&<p role="alert" className="notice">本次运行失败 · {failure}{report?'。下方保留上次结果。':''}</p>}
  {saveWarning&&<p role="status" className="notice">{saveWarning}</p>}
  {errorLog&&<SpiceLog provenance={errorProvenance} lesson={'course-validation-'+preset.id} log={errorLog} at={failureAt} busy={false} failed stale={false}/>}
  {!report&&!failure&&<p className="validation-empty" role="status">{busy?'正在计算各测量项，请稍候…':'该预设暂无验收记录。运行后可逐项查看读数、目标和波形。'}</p>}
  {report&&<>
   <div className="course-validation-summary" role="status" data-course-validation-status={report.status}>
    <strong>{busy||failure||changed?'上次记录 · ':''}{statusLabels[report.status]}</strong>
    <span>{report.checks.filter(c=>c.status==='pass').length} / {report.checks.length} 项通过 · {report.engine} · {report.request.paramsMode==='current'?'运行时课程参数':adjustable?'标称参数':'固定电路'} · <time dateTime={report.at}>{new Date(report.at).toLocaleString('zh-CN')}</time></span>
    <button onClick={()=>download(report.preset.id+'-validation.json',JSON.stringify(report,null,2),'application/json')}>导出完整验收报告</button>
   </div>
   {changed&&<p className="notice" role="status">设置与上次记录不同，请重新运行以验收当前条件。</p>}
   {report.preset.criterion!==preset.criterion&&<p className="course-reference">上次验收规格 · {report.preset.criterion}</p>}
   {report.provenance&&report.provenance.measurementVersion!==simulationProtocols.measurement&&<p className="notice" role="status">此记录使用历史测量协议 {report.provenance.measurementVersion}，下表保留原始测量值与判定。</p>}
   <ValidationChecks key={report.id} report={report} busy={busy} onInspect={onInspect} onTransfer={transferSettling}/>
   {transferMessage&&<p role="status">{transferMessage} <a href={courseHref(lesson,'lab','acquisition')}>打开联合采集预算</a></p>}
   {report.sampledData&&<p className="plot-note">如需检查频谱，在下方选择相末等间隔样本。</p>}
   <details className="validation-record">
    <summary>本次仿真参数快照{report.data.source==='ngspice'?'、网表与日志':'与计算记录'}</summary>
    <pre>{JSON.stringify({preset:report.preset,parameterSource:report.request.paramsMode,courseParams:report.request.params,actualSimulationParams:report.data.params??'固定内置电路，见网表'},null,2)}</pre>
    {report.netlist&&<details><summary>仿真网表</summary><pre>{report.netlist}</pre></details>}
    {report.data.source==='ngspice'?
     <SpiceLog provenance={report.provenance} lesson={'course-validation-'+report.preset.id} log={report.log} at={report.at} busy={false} failed={false} stale={false}/>:
     <><SimulationProvenanceDetails provenance={report.provenance}/><pre>{report.log}</pre></>}
   </details>
  </>}
 </section>;
}

type Reading=CourseValidationReport['checks'][number];

function ValidationChecks({report,busy,onInspect,onTransfer}:{
 report:CourseValidationReport;busy:boolean;onInspect:(source:string,spec:OutputSpec)=>void;onTransfer:(check:Reading)=>Promise<void>;
}){
 const [issuesOnly,setIssuesOnly]=useState(false);
 const issues=report.checks.filter(c=>c.status!=='pass');
 return <>
  {issues.length>0&&issues.length<report.checks.length&&<label className="validation-filter">
   <input type="checkbox" checked={issuesOnly} onChange={e=>setIssuesOnly(e.target.checked)}/>
   仅看未达标或不可判定的项目（{issues.length}）
  </label>}
  <div className="course-validation-table-wrap">
   <table className="course-validation-table" aria-label="课程预设验收结果">
    <thead><tr><th>测量项与依据</th><th>测量窗口</th><th>读数与目标</th><th>判定</th><th>复核</th></tr></thead>
    <tbody>{(issuesOnly?issues:report.checks).map(c=><tr key={c.id} data-validation-check={c.id} data-validation-status={c.status}>
     <td>
      <strong>{c.title}</strong>
      {c.status==='unavailable'&&<p role="note">{c.unavailableReason||c.metric.message||'测量条件不完整'}</p>}
      <details><summary>参考与判定依据</summary>
       <p>{c.spec.positive}{c.spec.negative&&c.spec.negative!=='0'?' − '+c.spec.negative:''} · {measureLabels[c.spec.measure]}</p>
       <p>{c.explanation}</p>
       {c.spec.target&&<p>参考值 {fmt(parseEngineering(c.spec.target.value),report.data.units[c.spec.positive])}</p>}
       {c.spec.window&&c.spec.window.mode!=='range'&&<p>由 {c.spec.window.trigger.node} 第 {c.spec.window.occurrence} 次{c.spec.window.trigger.direction==='rising'?'上升':'下降'}沿触发，阈值 {fmt(parseEngineering(c.spec.window.trigger.threshold),report.data.units[c.spec.window.trigger.node])}。</p>}
       {c.metric.message&&c.status!=='unavailable'&&<p>{c.metric.message}</p>}
      </details>
     </td>
     <td data-field="测量窗口">{c.window?`${fmt(c.window.start,c.xUnit,5)} ～ ${fmt(c.window.stop,c.xUnit,5)}`:c.spec.window?'无法解析':'完整记录'}</td>
     <td data-field="读数与目标"><strong>{fmt(c.metric.value,c.metric.unit)}</strong>
      <small>{c.spec.lower&&`≥ ${fmt(parseEngineering(c.spec.lower),c.metric.unit)} `}{c.spec.upper&&`≤ ${fmt(parseEngineering(c.spec.upper),c.metric.unit)}`}</small>
     </td>
     <td data-field="判定">{statusLabels[c.status]}</td>
     <td><div className="validation-actions">
      <button disabled={busy||!!c.unavailableReason} onClick={()=>onInspect(report.id,c.spec)} aria-label={'查看 '+c.title}>看波形</button>
      {c.spec.measure==='endError'&&c.metric.unit==='V'&&c.metric.value!==null&&report.data.source==='ngspice'&&
       <button disabled={busy} aria-label={'将 '+c.title+' 带入联合预算'} onClick={()=>void onTransfer(c)}>带入联合预算</button>}
     </div></td>
    </tr>)}</tbody>
   </table>
  </div>
 </>;
}
