import { TestNavigator } from './TestNavigator';
import { testKinds, nominalTests, planTests, batchOnly } from '../testManager';
import type { CircuitResult } from '../schematic';
import { attemptEvidence } from '../attemptEvidence.ts';
import { validateSimulationProvenance } from '../simulationProvenance';
import { WorkbenchSpecs } from './WorkbenchSpecs';
import { WorkbenchOutputSelection } from './WorkbenchOutputSelection';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Play, Square, Download, Upload, Plus, Trash2, CheckCircle2, AlertCircle, Clock3 } from 'lucide-react';
import { compileSchematic } from '../schematic';
import type { Analysis, Schematic } from '../schematic';
import { defaultExperiment, nominalGraph, parameterTargets, schematicDesignKey, validateExperiment, validateTestbench, validateTestPresets, withExperimentOutputs } from '../workbenchExperiment';
import type { ExperimentSetup, WorkbenchRun } from '../workbenchExperiment';
import { SimulationRequestError, postSimulation } from '../simulationRequest';
import { download } from '../storage';
import { useSessionState, useStoredSessionState } from '../useSessionState';
import { formatMosValue as fmt } from '../schematicMos';
import { maxParallelSimulations, runSimulationBatch, simulationParallelism, validateParallelism } from '../simulationBatch';
import { createSchematicSolver } from '../schematicBatchClient';
import { measureSweepPoint, mergeSweepReports, sweepPointTestbench } from '../workbenchSweep';
import type { SweepMetric, SweepReport, SweepRow } from '../workbenchSweep';
import { flushSweepReports, readSweepReports } from '../workbenchHistoryStorage';
import { WorkbenchSweepResults } from './WorkbenchSweepResults';
import { WorkbenchBatchActions, batchStateLabels } from './WorkbenchBatchActions';
import { batchRunning, useWorkbenchBatches } from '../useWorkbenchBatches';
import { retryCount } from '../workbenchBatches';
import type { BatchKind, RetryMode } from '../workbenchBatches';
import type { MonteReport } from '../monteCarlo';
import '../workbench-environment.css';

import { sweepStatusLabels } from '../workbenchSweep';
import { expressionVerdict } from '../batchCalculations';
import { BatchCalculationResults } from './BatchCalculationResults';
import { calculatorBatchExample,type BatchExampleId } from '../calculatorBatchExamples';
type Props={hidden?:boolean;onShowPlot:()=>void;onPrepareRun?:()=>void;autoResults?:boolean;onAutoResults?:(enabled:boolean)=>void;projectCells?:import('../workbenchProject').WorkbenchCell[];graph:Schematic;setup:ExperimentSetup;onSetup:(s:ExperimentSetup)=>void;busy:boolean;onBusy:(v:boolean)=>void;onGraph:(g:Schematic)=>void;onRun:(r:WorkbenchRun)=>void;runs:WorkbenchRun[];onSelectRun:(r:WorkbenchRun,jump?:boolean,showSavedSpecs?:boolean)=>void;onCompare:(r:WorkbenchRun|null)=>void;comparisonId?:string;onRestoreRun:(r:WorkbenchRun)=>void;onLoadPoint:(graph:Schematic,setup:ExperimentSetup)=>void;historyStatus:string;activeRunId:string|null;projectCell?:string;cellTests?:ExperimentSetup[];onCellTests?:(change:(tests:ExperimentSetup[])=>ExperimentSetup[])=>void;solverSlots?:number;recommendedParallelism?:number};
const WorkbenchMonteCarlo=lazy(()=>import('./WorkbenchMonteCarlo'));
const WorkbenchNoise=lazy(()=>import('./WorkbenchNoise'));
const WorkbenchPvt=lazy(()=>import('./WorkbenchPvt'));
type QueueItem={id:string;label:string;status:string;error?:string;metrics?:SweepMetric[]};
export function WorkbenchSimulation(p:Props){
 const [tab,setTab]=useState('分析'),[message,setMessage]=useState(''),[binding,setBinding]=useState<Record<number,string>>({});
 const [queue,setQueue]=useSessionState<QueueItem[]>(p.projectCell?'@schematic-queue:'+p.projectCell:'@schematic-queue',[]);
 const [legacyPresets,setLegacyPresets]=useStoredSessionState('@schematic-test-presets','schematic-test-presets-v1',[],validateTestPresets);
 const [parallelPreference,setParallelPreference]=useStoredSessionState('@workbench-parallelism','workbench-parallelism-v1',0,validateParallelism);
 const [reports,setReports]=useSessionState<SweepReport[]>('@workbench-sweep-reports',[]);
 const [sweepStatus,setSweepStatus]=useSessionState('@workbench-sweep-status','正在读取扫描报告…');
 const [selectedSweep,setSelectedSweep]=useState('');
 const managed=useWorkbenchBatches(p.projectCell??null,p.onRun);
 const remoteSweeps=managed.batches.filter(batch=>batch.kind==='sweep');
 const visibleReports=[...remoteSweeps.map(batch=>batch.report),...reports.filter(report=>report.cellId===(p.projectCell??null)&&!remoteSweeps.some(batch=>batch.id===report.id))];
 const sweep=selectedSweep?visibleReports.find(report=>report.id===selectedSweep):visibleReports[0];
 const managedSweep=remoteSweeps.find(batch=>batch.id===sweep?.id);
 const [selectedPvt,setSelectedPvt]=useState('');
 const [selectedMonte,setSelectedMonte]=useState('');
 const [submitting,setSubmitting]=useState(false);
 const command=useRef(false),autofollow=useRef(false);
 const active=managed.batches.filter(batchRunning);
 const currentBatch=active.find(batch=>batch.id===(tab==='PVT 条件矩阵'?selectedPvt:tab==='蒙特卡洛'?selectedMonte:sweep?.id))??active[0];
 useEffect(()=>{
  if(autofollow.current||!active.length)return;
  autofollow.current=true;
  const latest=active[0];
  if(latest.kind==='pvt')setSelectedPvt(latest.id);else if(latest.kind==='sweep')setSelectedSweep(latest.id);else setSelectedMonte(latest.id);
  setTab(current=>current==='分析'?(latest.kind==='pvt'?'PVT 条件矩阵':latest.kind==='sweep'?'扫描结果':'蒙特卡洛'):current);
 },[active]);
 useEffect(()=>{
  let live=true;
  void flushSweepReports().then(readSweepReports).then(saved=>{
   if(live){setReports(local=>mergeSweepReports(saved,local));setSweepStatus(status=>status==='正在记录扫描结果…'?status:'扫描报告保存在本机。');}
  }).catch(error=>{if(live)setSweepStatus('扫描报告读取失败：'+(error as Error).message);});
  return()=>{live=false;};
 },[setReports,setSweepStatus]);
 const parallelism=simulationParallelism(parallelPreference,p.solverSlots,p.recommendedParallelism);
 const presets=p.projectCell?(p.cellTests??[]):legacyPresets, setPresets=p.onCellTests??setLegacyPresets;
 const stop=useRef(false),running=useRef(false);useEffect(()=>()=>{stop.current=true;},[]);
 const targets=useMemo(()=>parameterTargets(p.graph),[p.graph]),enabled=p.setup.analyses.filter(a=>a.enabled).length;
 const designKey=useMemo(()=>schematicDesignKey(p.graph),[p.graph]),mismatch=p.setup.designKey!==designKey;
 const observationSignals=useMemo(()=>{try{const c=compileSchematic(p.graph);return{nodes:c.nodes,mosPaths:c.mosDevices.map(m=>m.path)};}catch{return{nodes:[] as string[],mosPaths:[] as string[]};}},[p.graph]);
 const update=(patch:Partial<ExperimentSetup>)=>p.onSetup({...p.setup,...patch});
 const analysis=(index:number,patch:Partial<Analysis>)=>update({analyses:p.setup.analyses.map((a,i)=>i===index?{...a,analysis:{...a.analysis,...patch}}:a)});
 function showBatch(batch:{kind:BatchKind;id:string}){
  autofollow.current=true;
  if(batch.kind==='pvt'){setSelectedPvt(batch.id);setTab('PVT 条件矩阵');}
  else if(batch.kind==='sweep'){setSelectedSweep(batch.id);setTab('扫描结果');}
  else{setSelectedMonte(batch.id);setTab('蒙特卡洛');}
 }
 async function runExample(id:BatchExampleId,kind:'sweep'|'monte'){
  if(command.current)return;
  command.current=true;setSubmitting(true);setMessage('');
  try{
   const {graph,setup}=calculatorBatchExample(id,kind);
   p.onPrepareRun?.();
   showBatch(await managed.start(kind,graph,setup,parallelism));
  }catch(error){setMessage((error as Error).message);}
  finally{command.current=false;setSubmitting(false);}
 }
 async function submitBatch(kind:Exclude<BatchKind,'pvt'>,report?:SweepReport|MonteReport,mode?:RetryMode){
  if(command.current)return;
  command.current=true;setSubmitting(true);setMessage('');
  try{
   p.onPrepareRun?.();
   const batch=report&&mode?await managed.retry(kind,report,mode,parallelism):
    await managed.start(kind,p.graph,p.setup,parallelism);
   if(batch.kind==='sweep')setQueue([]);
   showBatch(batch);
   setMessage(report?'已提交补跑，使用原批次参数。':'已提交本地后台批次，刷新或离开工作台后可重新查看进度。');
  }catch(error){setMessage((error as Error).message);}
  finally{command.current=false;setSubmitting(false);}
 }
 async function stopBatch(id:string){
  try{await managed.stop(id);setMessage('已请求停止派发，已派发任务完成后会保留结果。');}
  catch(error){setMessage((error as Error).message);}
 }
 async function inspectManagedRun(batchId:string,runId:string){
  try{const run=await managed.run(batchId,runId);p.onRun(run);p.onSelectRun(run,true);}
  catch(error){setMessage((error as Error).message);}
 }
 function replaySweepPoint(report:SweepReport,row:SweepRow){
  try{
   const {graph,setup}=sweepPointTestbench(report,row);
   p.onLoadPoint(graph,setup);
   setMessage('已载入该扫描点。点击运行当前测试可重新生成原始波形和日志。');
  }catch(error){setMessage((error as Error).message);}
 }
 const tests=nominalTests(p.setup,presets,designKey);
 const kinds=testKinds(p.setup);
 const totalJobs=tests.reduce((sum,t)=>sum+testKinds(t).length,0);
 const nominal=!batchOnly(p.setup);
 const finished=queue.filter(j=>!['等待','运行中'].includes(j.status)).length;
 async function run(all=false){
  if(p.busy||mismatch||running.current||submitting)return;
  if(p.setup.monteCarlo?.enabled){void submitBatch('monte');return;}
  if(p.setup.sweep.enabled){void submitBatch('sweep');return;}
  running.current=true;
  try{
   const jobs=planTests(p.graph,all?tests:[p.setup]);
   p.onPrepareRun?.();
   const slots=Math.min(parallelism,jobs.length);
   const solve=createSchematicSolver(slots);
   setMessage(`已锁定启动快照，共 ${jobs.length} 个任务，本批最多并行 ${slots} 个。`);
   stop.current=false;if(!all)p.onGraph(nominalGraph(p.graph,p.setup));p.onBusy(true);setQueue(jobs.map(j=>({id:j.id,label:j.label,status:'等待'})));
   await runSimulationBatch(jobs,slots,()=>stop.current,async job=>{
    setQueue(v=>v.map(j=>j.id===job.id?{...j,status:'运行中'}:j));
    const runId=crypto.randomUUID(),{setup}=job;
    try{
     const result=job.noise?await postSimulation<CircuitResult>('/api/schematic-noise',{graph:job.graph,config:job.noise}):await solve(job.graph);
     const metrics=measureSweepPoint(result,setup.outputs);
     p.onRun({...(result.provenance?{provenance:result.provenance}:{}),id:runId,label:job.label,point:job.point,at:result.at,state:'done',result,setup});
     setQueue(v=>v.map(j=>j.id===job.id?{...j,status:'完成',metrics}:j));
    }catch(e){
     const error=(e instanceof Error?e.message:'仿真失败').slice(0,2000),log=e instanceof SimulationRequestError?e.log??'':error;
     const provenance=(e as {provenance?:unknown})?.provenance;
     p.onRun({...(provenance===undefined?{}:{provenance:validateSimulationProvenance(provenance)}),id:runId,label:job.label,point:job.point,at:new Date().toISOString(),state:'failed',...attemptEvidence(e,job.graph,job.noise),error,log,setup});
     setQueue(v=>v.map(j=>j.id===job.id?{...j,status:'失败',error}:j));
    }
   });
   if(stop.current)setQueue(v=>v.map(j=>j.status==='等待'?{...j,status:'已停止'}:j));
   setMessage(stop.current?'已停止后续任务；当前已完成的求解和日志仍保留。':'队列结束。可在运行历史选择快照、设为对照，再到波形与指标查看。');
  }catch(e){setMessage(e instanceof Error?e.message:'测试配置无效');}
  finally{running.current=false;p.onBusy(false);}
 }
 const field=(i:number,key:keyof Analysis,label:string)=><label key={key}>{label}<input aria-label={`${p.setup.analyses[i].analysis.kind.toUpperCase()} ${key}`} value={p.setup.analyses[i].analysis[key]} onChange={e=>analysis(i,{[key]:e.target.value})}/></label>;
 return <section hidden={p.hidden} className="sch-panel wb-simulation" id="workbench-simulation" aria-label="仿真控制台">
  <header className="test-command">
   <div className="test-identity"><span className="sch-eyebrow">TEST · {tab}</span><h2 title={p.setup.name}>{p.setup.name||'未命名测试'}</h2></div>
   <div className="test-summary"><strong>{kinds.join(' + ')||'未选分析'}</strong><span>{p.setup.temperature} °C · {p.setup.outputs.filter(o=>o.enabled).length} 项观察 · {nominal?'标称':p.setup.sweep.enabled?'扫描':'蒙特卡洛'}</span></div>
   {tab!=='PVT 条件矩阵'&&tab!=='噪声分析'&&<div className="wb-run-actions">
    <button className="sch-run" disabled={p.busy||mismatch||submitting} onClick={()=>void run()} title="运行当前配置中启用的分析或批次">
     <Play size={15}/>{p.busy?'测试运行中…':p.setup.monteCarlo?.enabled?'运行蒙特卡洛批次':'运行当前测试'}
    </button>
    {nominal&&tests.length>1&&<button disabled={p.busy||mismatch||submitting} onClick={()=>void run(true)} title={tests.map(t=>t.name+' · '+testKinds(t).join('/')).join('\n')}>运行全部 {tests.length} 个测试</button>}
    <button disabled={!running.current&&(!currentBatch||currentBatch.state==='stopping')} onClick={()=>{if(running.current){stop.current=true;setMessage('已停止派发，等待已提交的求解结束。');}else if(currentBatch)void stopBatch(currentBatch.id);}}><Square size={13}/>停止队列</button>
   </div>}
  </header>
  {mismatch&&tab!=='PVT 条件矩阵'&&<div className="wb-config-warning" role="alert"><strong>电路结构或节点命名已变化</strong><p>旧配置可能指向另一条同名网络。请新建测试，或检查变量绑定与输出节点后明确沿用。当前快捷仿真仍可使用。</p><div className="button-row"><button disabled={p.busy} onClick={()=>{p.onSetup(defaultExperiment(p.graph));setMessage('已为当前电路建立测试，分析跟随快捷配置。');}}>为当前电路新建测试</button><button disabled={p.busy} onClick={()=>{p.onSetup({...p.setup,designKey});setMessage('已明确沿用配置；请核对输出节点。运行前仍会验证全部变量绑定。');}}>核对后沿用配置</button></div></div>}
  <div className="test-desk">
   <TestNavigator tab={tab} change={setTab} designKey={designKey} busy={p.busy} presets={presets} current={p.setup}
    counts={{'分析':enabled,'观察波形':p.setup.outputs.length,'设计变量':p.setup.variables.length,'运行历史':p.runs.length,'扫描结果':visibleReports.length,'测试工程':presets.length}}
    load={s=>{p.onSetup(structuredClone(s));setTab(s.sweep.enabled?'参数扫描':s.monteCarlo?.enabled?'蒙特卡洛':'分析');setMessage('已载入 '+s.name);}}/>
   <div className="test-detail">
  {managed.batches.length>0&&<div className="wb-active-batches" aria-label="后台批次">{(active.length?active:managed.batches.slice(0,1)).map(batch=><button key={batch.id} onClick={()=>showBatch(batch)}>{batch.kind==='pvt'?'PVT':batch.kind==='sweep'?'扫参':'蒙特卡洛'} · {batch.name} · {batchStateLabels[batch.state]} {batch.done}/{batch.total}</button>)}</div>}
  {managed.error&&<p className="wb-warning" role="status">{managed.error}</p>}

  {(tab==='分析'||tab==='测试工程')&&<div className="wb-test-name"><label>测试名称<input aria-label="测试名称" value={p.setup.name} maxLength={100} onChange={e=>update({name:e.target.value})}/></label><label>标称温度 / °C<input aria-label="测试标称温度" value={p.setup.temperature} onChange={e=>update({temperature:e.target.value})}/></label><span>{enabled} 种分析 · {p.setup.monteCarlo?.enabled?'蒙特卡洛':p.setup.sweep.enabled?'扫描开启':'单点测试'} · LEVEL=1 教学模型</span></div>}
  {tab==='分析'&&p.setup.noise&&<p className="wb-message">当前测试包含 NOISE 分析，使用已保存的噪声条件。<button onClick={()=>update({noise:undefined})}>移除 NOISE</button></p>}
  <div className="wb-parallel"><label>并行任务数<select aria-label="并行任务数" value={parallelPreference} onChange={e=>setParallelPreference(Number(e.target.value))} disabled={p.busy}>
   <option value={0}>自动</option><option value={1}>1（串行）</option>
   {Array.from({length:maxParallelSimulations-1},(_,i)=>i+2).map(n=><option value={n} key={n} disabled={n>(p.solverSlots??1)&&n!==parallelPreference}>{n}</option>)}
  </select></label><span>{p.solverSlots?`本批最多 ${parallelism} 项 · 本机共享 ${p.solverSlots} 个 ngspice 求解名额`:'检测到本地引擎容量前按 1 项运行'}</span></div>
  <div role="tabpanel" aria-label={tab} className="wb-tab-content">
  {tab==='观察波形'&&<WorkbenchOutputSelection outputs={p.setup.outputs} nodes={observationSignals.nodes} mosPaths={observationSignals.mosPaths} sources={p.graph.devices.filter(d=>d.kind==='V').map(d=>d.id)} disabled={mismatch||p.busy} onOutputs={outputs=>p.onSetup(withExperimentOutputs(p.setup,outputs))} onShowPlot={p.onShowPlot} autoResults={p.autoResults} onAutoResults={p.onAutoResults}/>}
  {tab==='分析'&&<div className="wb-observation-shortcut"><span>观察波形 · {p.setup.outputs.filter(o=>o.enabled).length} 项启用{!p.setup.outputs.length?'（尚未指定显式列表）':''}</span><button onClick={()=>setTab('观察波形')}>配置要观察的波形</button></div>}
  {(tab==='参数扫描'||tab==='蒙特卡洛')&&<details><summary>运行表达式验收示例</summary><p>{tab==='参数扫描'?'SRAM 扫字线打开延时，积分器扫积分相脉宽，各运行 3 个点。':'使用种子 7 运行 12 个样本。SRAM 扰动读单元两只访问管的 VTO，积分器扰动 OTA 输入对的 VTO。'}</p><div className="button-row">{(['sram','sc'] as const).map(id=><button key={id} disabled={submitting||p.busy} onClick={()=>void runExample(id,tab==='参数扫描'?'sweep':'monte')}>运行{id==='sram'?' SRAM 位线差分':'积分相末误差'}示例</button>)}</div></details>}
  {tab==='扫描结果'&&sweep&&<BatchCalculationResults key={sweep.id} definitions={(sweep.setup.calculations??[]).filter(d=>sweep.rows.some(r=>r.analysis===d.analysis))} points={d=>sweep.rows.filter(r=>r.analysis===d.analysis).map(r=>({verdict:expressionVerdict((sweep.setup.calculations??[]).filter(def=>def.analysis===r.analysis),r.calculations),label:sweep.setup.sweep.target+' = '+r.value,metric:r.calculations?.find(m=>m.id===d.id),runId:r.runId,state:sweepStatusLabels[r.state]}))} hasRun={id=>!!managedSweep?.runIds.includes(id)||p.runs.some(r=>r.id===id)} read={async id=>p.runs.find(r=>r.id===id)??await managed.run(sweep.id,id)}/>}
  {tab==='PVT 条件矩阵'&&<Suspense fallback={<p>载入条件矩阵…</p>}><WorkbenchPvt onPrepareRun={p.onPrepareRun} presets={presets} graph={p.graph} setup={p.setup} cells={p.projectCells??[]} cellId={p.projectCell} managed={managed} parallelism={parallelism} selected={selectedPvt} onSelect={setSelectedPvt}/></Suspense>}
  {tab==='扫描结果'&&<WorkbenchSweepResults reports={visibleReports} selected={selectedSweep} onSelect={setSelectedSweep} runs={p.runs} busy={p.busy} status={sweepStatus} onInspect={run=>p.onSelectRun(run,true)} onReplay={replaySweepPoint}
    managed={managedSweep} onManagedRun={inspectManagedRun}
    actions={sweep&&<WorkbenchBatchActions batch={managedSweep} disabled={submitting} failed={retryCount(sweep,'failed')} unfinished={retryCount(sweep,'unfinished')} onStop={()=>managedSweep&&void stopBatch(managedSweep.id)} onRetry={mode=>void submitBatch('sweep',sweep,mode)}/>}
/>}
  {(tab==='蒙特卡洛'||p.setup.monteCarlo?.enabled)&&<div hidden={tab!=='蒙特卡洛'}><Suspense fallback={<p>载入统计仿真环境…</p>}><WorkbenchMonteCarlo readRun={managed.run} graph={p.graph} setup={p.setup} onSetup={p.onSetup} busy={p.busy} onGraph={p.onGraph} managed={managed.batches.filter(batch=>batch.kind==='monte')} selectedId={selectedMonte} onSelect={setSelectedMonte} onStart={()=>void submitBatch('monte')} onRetry={(report,mode)=>void submitBatch('monte',report,mode)} onStop={id=>void stopBatch(id)} onManagedRun={inspectManagedRun} submitting={submitting}/></Suspense></div>}
  {tab==='噪声分析'&&<Suspense fallback={<p>载入 NOISE 环境…</p>}><WorkbenchNoise onPrepareRun={p.onPrepareRun} onShowPlot={p.onShowPlot} graph={p.graph} setup={p.setup} onSetup={p.onSetup} busy={p.busy} onBusy={p.onBusy} onGraph={p.onGraph} onRun={p.onRun}/></Suspense>}
  {tab==='分析'&&<><p>各分析保存独立范围。AC 为围绕偏置点的小信号；TRAN 使用激励源的时间波形。</p><div className="wb-analysis-list">{p.setup.analyses.map((a,i)=><div className={`wb-analysis-row ${a.enabled?'is-enabled':''}`} key={a.analysis.kind}><label className="wb-inline-check"><input type="checkbox" aria-label={`启用 ${a.analysis.kind.toUpperCase()}`} checked={a.enabled} onChange={e=>update({analyses:p.setup.analyses.map((v,j)=>i===j?{...v,enabled:e.target.checked}:v)})}/><strong>{a.analysis.kind.toUpperCase()}</strong></label><div className="wb-analysis-fields">{a.analysis.kind==='op'?<span>求解直流偏置、MOS 工作点与独立电压源电流。</span>:a.analysis.kind==='dc'?<><label>扫描源<select aria-label="测试 DC source" value={a.analysis.source} onChange={e=>analysis(i,{source:e.target.value})}><option value="">选择独立源</option>{p.graph.devices.filter(d=>d.kind==='V'||d.kind==='I').map(d=><option key={d.id}>{d.id}</option>)}</select></label>{field(i,'start','起点')}{field(i,'stop','终点')}{field(i,'step','步长')}</>:a.analysis.kind==='ac'?<>{field(i,'start','起始频率 / Hz')}{field(i,'stop','终止频率 / Hz')}{field(i,'points','每十倍频点数')}</>:<>{field(i,'duration','停止时间 / s')}{field(i,'maxStep','最大步长 / s')}</>}</div></div>)}</div><button onClick={()=>{const defaults=defaultExperiment(p.graph);update({analyses:defaults.analyses,temperature:defaults.temperature});setMessage('分析设置已跟随当前原理图；变量与输出仍保留。');}}>从当前快捷分析读取配置</button></>}
  {tab==='设计变量'&&<><p>一个命名变量可绑定多个顶层器件参数。运行测试前会应用标称值，原理图支持撤销；扫描点使用独立快照。内部子电路参数请在库内编辑。</p><button disabled={p.setup.variables.length>=16} onClick={()=>{let i=1;while(p.setup.variables.some(v=>v.name===`var${i}`))i++;update({variables:[...p.setup.variables,{name:`var${i}`,value:'1k',targets:[]}]});}}><Plus size={15}/>添加设计变量</button>{p.setup.variables.map((v,i)=><div className="wb-variable-row" key={i}><label>变量名称<input aria-label={`变量 ${i+1} 名称`} value={v.name} maxLength={24} onChange={e=>update({variables:p.setup.variables.map((q,j)=>i===j?{...q,name:e.target.value}:q)})}/></label><label>标称值<input aria-label={`变量 ${i+1} 值`} value={v.value} maxLength={40} onChange={e=>update({variables:p.setup.variables.map((q,j)=>i===j?{...q,value:e.target.value}:q)})}/></label><div className="wb-variable-targets"><label>添加参数绑定<select aria-label={`变量 ${i+1} 参数绑定`} value={binding[i]||''} onChange={e=>{const target=e.target.value;if(target&&!v.targets.includes(target))update({variables:p.setup.variables.map((q,j)=>i===j?{...q,targets:[...q.targets,target]}:q)});setBinding(b=>({...b,[i]:''}));}}><option value="">选择器件参数…</option>{targets.map(t=><option key={t.key} value={t.key}>{t.label}</option>)}</select></label><div>{v.targets.map(target=><button key={target} title="移除参数绑定" onClick={()=>update({variables:p.setup.variables.map((q,j)=>i===j?{...q,targets:q.targets.filter(t=>t!==target)}:q)})}>{target} ×</button>)}</div></div><button aria-label={`删除变量 ${i+1}`} onClick={()=>update({variables:p.setup.variables.filter((_,j)=>i!==j)})}><Trash2 size={16}/></button></div>)}<button disabled={p.busy||mismatch} onClick={()=>{try{p.onGraph(nominalGraph(p.graph,p.setup));setMessage('标称变量已应用到原理图，可撤销。');}catch(e){setMessage((e as Error).message);}}}>应用标称变量到原理图</button></>}
  {tab==='参数扫描'&&<><label className="wb-inline-check"><input type="checkbox" aria-label="启用参数扫描" checked={p.setup.sweep.enabled} disabled={p.busy} onChange={e=>update({sweep:{...p.setup.sweep,enabled:e.target.checked},...(e.target.checked&&p.setup.monteCarlo?{monteCarlo:{...p.setup.monteCarlo,enabled:false}}:{})})}/>启用参数扫描</label><div className="wb-form-grid"><label>扫描对象<select aria-label="扫描对象" value={p.setup.sweep.target} onChange={e=>update({sweep:{...p.setup.sweep,target:e.target.value}})}><option value="temperature">温度 / °C</option>{p.setup.variables.map((v,i)=><option value={v.name} key={i}>{v.name}</option>)}</select></label><label>点的分布<select aria-label="扫描点分布" value={p.setup.sweep.spacing} onChange={e=>update({sweep:{...p.setup.sweep,spacing:e.target.value as ExperimentSetup['sweep']['spacing']}})}><option value="list">显式列表</option><option value="linear">线性</option><option value="log">对数</option></select></label>{p.setup.sweep.spacing==='list'?<label className="wb-span">扫描值 / 工程单位<input aria-label="扫描值列表" value={p.setup.sweep.values} onChange={e=>update({sweep:{...p.setup.sweep,values:e.target.value}})}/></label>:<>{(['start','stop'] as const).map(key=><label key={key}>{key==='start'?'起点':'终点'}<input aria-label={`扫描 ${key}`} value={p.setup.sweep[key]} onChange={e=>update({sweep:{...p.setup.sweep,[key]:e.target.value}})}/></label>)}<label>点数<input type="number" min="2" max="12" aria-label="扫描点数" value={p.setup.sweep.count} onChange={e=>update({sweep:{...p.setup.sweep,count:Number(e.target.value)}})}/></label></>}</div><p>最多 12 个扫描点。每个扫描点与分析的组合可独立求解。温度实际写入网表 .temp，模型标称温度 TNOM 仍为 27 °C。刷新或离开工作台后，批次仍由本地服务求解。</p></>}
  {tab==='规格对照'&&<WorkbenchSpecs runs={p.runs} onOpen={run=>p.onSelectRun(run,true,true)}/>}
  {tab==='测试工程'&&<><p>保存分析、变量、扫描和输出配置。完整测试工程同时包含当前原理图；运行历史原始结果另存于仿真档案。</p><div className="button-row"><button onClick={()=>{try{const s=validateExperiment(p.setup);setPresets(v=>[s,...v.filter(x=>x.name!==s.name)].slice(0,8));setMessage('测试配置已保存在本机；同名配置已更新。');}catch(e){setMessage((e as Error).message);}}}>保存命名配置</button><button onClick={()=>{try{download('signal-lab-testbench.json',JSON.stringify(validateTestbench({format:'signal-lab-testbench',version:1,graph:p.graph,setup:p.setup}),null,2),'application/json');}catch(e){setMessage((e as Error).message);}}}><Download size={15}/>导出测试工程</button><label className="wb-import-button"><Upload size={15}/>导入测试工程<input type="file" accept=".json" aria-label="测试工程文件" disabled={p.busy} onChange={async e=>{const f=e.target.files?.[0];e.target.value='';if(!f)return;try{if(f.size>2*1024*1024)throw Error('测试工程最多 2 MiB');const file=validateTestbench(JSON.parse(await f.text()));p.onGraph(file.graph);p.onSetup(file.setup);setMessage('已载入电路与测试配置；原理图变更可撤销。');}catch(e){setMessage('导入失败：'+(e as Error).message);}}}/></label></div>{presets.map((s,i)=><div className="wb-preset" key={i}><strong>{s.name}</strong><span>{s.analyses.filter(a=>a.enabled).map(a=>a.analysis.kind.toUpperCase()).join(' / ')} · {s.variables.length} 变量</span><button onClick={()=>{p.onSetup(structuredClone(s));setMessage('已载入测试配置；运行前会按当前电路检查绑定。');}}>载入配置</button><button aria-label={`删除测试配置 ${s.name}`} onClick={()=>setPresets(v=>v.filter((_,j)=>i!==j))}><Trash2 size={15}/></button></div>)}</>}
  {tab==='运行历史'&&<><p>保留最近 8 个任务，数据量较大时优先保留最新结果。每项都有独立快照；运行历史、当前快照和对照关系保存在本机，刷新后可恢复；整个项目备份可携带这些数据。</p>{!p.runs.length&&<p>尚无运行记录。可使用快捷仿真，或运行上方测试队列。</p>}{p.runs.map(r=><div className="wb-history-row" data-run-state={r.state} data-run-id={r.id} data-active={p.activeRunId===r.id} key={r.id}>{r.state==='done'?<CheckCircle2 size={17}/>:<AlertCircle size={17}/>}<div><strong>{r.label}</strong>{p.activeRunId===r.id&&<b className="wb-active-run">当前快照</b>}<small>{new Date(r.at).toLocaleString('zh-CN')} · {r.result?`${r.result.originalPoints} 点 · ${r.result.snapshot.temperatureC??27} °C · ${r.courseVersion||'旧版'} / ${r.buildId?.slice(0,8)||'未知构建'}`:r.error}</small></div><button onClick={()=>p.onSelectRun(r,true)}>{r.state==='done'?'查看快照':'查看失败日志'}</button>{r.result&&<button disabled={p.busy} onClick={()=>p.onRestoreRun(r)}>载入该点测试台</button>}<button disabled={!r.result} aria-pressed={p.comparisonId===r.id} onClick={()=>p.onCompare(p.comparisonId===r.id?null:r)}>{p.comparisonId===r.id?'取消对照':'设为对照'}</button></div>)}</>}
  </div>
  {message&&<p className="wb-message" role="status">{message}</p>}
  {queue.length>0&&<details className="wb-queue" open={p.busy}><summary><Clock3 size={15}/>任务队列 · {queue.filter(j=>['完成','失败','已停止'].includes(j.status)).length} / {queue.length}</summary><p>队列保留所有点的启动时指标；原始波形历史受容量限制。修改输出后，需重跑队列才能更新此汇总。</p><button disabled={!queue.some(j=>j.metrics?.length)} onClick={()=>{const csv=(v:unknown)=>'"'+String(typeof v==='string'&&/^[=+@\-]/.test(v)?"'"+v:v??'').replaceAll('"','""')+'"';download('workbench-sweep-measurements.csv',['task,task_status,output,expression,measure,value,unit,lower,upper,goal_status',...queue.flatMap(j=>j.metrics?.length?j.metrics.map(m=>[j.label,j.status,m.label,m.expression,m.measure,m.value,m.unit,m.lower,m.upper,m.status].map(csv).join(',')):[[j.label,j.status,'','','','','','','',j.error||''].map(csv).join(',')])].join('\n'),'text/csv;charset=utf-8');}}>导出队列指标 CSV</button><div className="wb-queue-grid">{queue.map(j=><div key={j.id} data-status={j.status}><span>{j.label}</span><strong>{j.status}</strong>{j.metrics&&<small className="wb-queue-metrics">{j.metrics.map(m=>`${m.label} ${fmt(m.value,m.unit)} · ${({pass:'通过',fail:'未通过',info:'未设目标',unavailable:'不可用'})[m.status]}`).join(' / ')}</small>}{j.error&&<small>{j.error}</small>}</div>)}</div></details>}
   </div>
  </div>
  <footer className="test-footer">
   <span>{p.busy?'运行中':mismatch?'待检查':queue.length?'队列 '+finished+' / '+queue.length:'就绪'}</span>
   <span>{nominal?tests.length+' 个标称测试 · '+totalJobs+' 次求解':'批次独立运行'} · 并行上限 {parallelism}</span>
   <span className="wb-history-status" role="status">{p.historyStatus}</span>
  </footer>
 </section>;
}
