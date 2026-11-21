import { useEffect, useMemo } from 'react';
import { buildId, courseVersion } from '../buildInfo';
import { createOffsetMontePlan, offsetBatchMatches, offsetMonteDefaults, offsetMonteFields, offsetMonteIdPrefix, offsetMonteKey, validateOffsetMonte } from '../foldedOffsetMonte';
import { offsetMetric } from '../foldedPerformance';
import type { PerformanceBench, PerformanceConfig } from '../foldedPerformance';
import { monteCsv, monteYield, newMonteReport, sampleVerdict, summaryStatistics } from '../monteCarlo';
import type { MonteReport } from '../monteCarlo';
import { monteSampleTestbench, runMonteBatch } from '../monteCarloRunner';
import { readMonteReports, saveMonteReport } from '../monteCarloStorage';
import { parseEngineering } from '../schematic';
import type { CircuitResult } from '../schematic';
import { postSimulation, SimulationRequestError } from '../simulationRequest';
import { download } from '../storage';
import { useSessionState, useStoredSessionState } from '../useSessionState';
import { DistributionPlots } from './MonteDistribution';
import { NumericParameter } from './NumericParameter';
import { PerformanceBenchPanel } from './PerformanceBenchPanel';
import { PerformancePlot } from './PerformancePlot';

const mv = (value:number|null|undefined) => value == null ? '—' : (value*1000).toFixed(3)+' mV';
const pct = (value:number|null) => value === null ? '—' : (value*100).toFixed(1)+'%';
const states = { running:'批次求解中', complete:'批次完成', stopped:'批次已停止', interrupted:'上次会话已中断' };
const verdicts = { pass:'通过', fail:'超限', unknown:'不可用', unscored:'未设限值', pending:'未运行' };
const solve = (graph: CircuitResult['snapshot']) => postSimulation<CircuitResult>('/api/schematic',{graph},{archive:false});
type Replay = { id:string; index:number; circuit:CircuitResult };
type Failure = { message:string; log?:string|null };

export function FoldedOffsetMonteLab({ bench, conditions, ready }: { bench?:PerformanceBench; conditions:PerformanceConfig; ready:boolean }) {
 const [config,setConfig] = useStoredSessionState('offset-mc-config',offsetMonteKey,offsetMonteDefaults,validateOffsetMonte);
 const [report,setReport] = useSessionState<MonteReport|null>('offset-mc-report',null);
 const [loaded,setLoaded] = useSessionState('offset-mc-loaded',false);
 const [control,setControl] = useSessionState<AbortController|null>('offset-mc-control',null);
 const [saveStatus,setSaveStatus] = useSessionState('offset-mc-save-status','');
 const [selected,setSelected] = useSessionState('offset-mc-selected',0);
 const [replay,setReplay] = useSessionState<Replay|null>('offset-mc-replay',null);
 const [replaying,setReplaying] = useSessionState('offset-mc-replaying',false);
 const [error,setError] = useSessionState<Failure|null>('offset-mc-error',null);
 useEffect(() => {
  if (loaded) return;
  let active = true;
  void readMonteReports().then(rows => {
   if (!active) return;
   const saved = rows.find(row=>row.id.startsWith(offsetMonteIdPrefix)&&row.parameters.length===2&&
    row.parameters[0].key==='mos:M1:vto'&&row.parameters[1].key==='mos:M2:vto'&&row.criteria.length===1&&
    row.criteria[0].spec.id==='performance-offset'&&row.criteria[0].spec.upper.trim());
   if (saved) {
    setReport(saved);
    setSaveStatus('已恢复本机失调批次。');
   }
  }).catch(error => { if (active) setSaveStatus('无法读取本机批次：'+(error as Error).message); })
    .finally(() => { if (active) setLoaded(true); });
  return () => { active = false; };
 },[loaded,setLoaded,setReport,setSaveStatus]);

 const busy = Boolean(control)||replaying;
 const stale = useMemo(()=>Boolean(report&&(!bench||!offsetBatchMatches(report,bench.graph,config))),[report?.id,bench,config]);
 const stats = useMemo(()=>{
  if (!report) return null;
  const values=report.samples.flatMap(s=>s.state==='done'&&s.metrics[0]?.value!=null?[s.metrics[0].value]:[]);
  return {values,summary:summaryStatistics(values),yield:monteYield(report)};
 },[report]);
 const attempted = report?.samples.filter(sample=>['done','failed','invalid'].includes(sample.state)) ?? [];
 const sample = attempted.find(s=>s.index===selected) ?? attempted[0];
 const detail = replay?.id===report?.id && replay?.index===sample?.index ? replay : null;
 const metric = detail ? offsetMetric(detail.circuit) : null;
 const replayBench = detail&&sample ? {
  id:'offset-mc-sample',name:`样本 #${sample.index} · 输入失调`,graph:detail.circuit.snapshot,
  focus:['VOS','VICM','M1','M2'],observe:'扫描 VOS，读取 OUTP−OUTN 的唯一零点。',
 } : null;
 const mc = report?.setup.monteCarlo;

 async function persist(next:MonteReport) {
  try {
   await saveMonteReport(next);
   setSaveStatus(next.state==='running'?'已保存最近一次批次进度。':'失调批次已保存到本机，可随完整学习项目备份迁移。');
  } catch (error) { setSaveStatus('保存失败，可导出批次 JSON。'+(error as Error).message); }
 }
 async function run() {
  if (busy||!bench||!loaded||!ready) return;
  const job = new AbortController();
  try {
   const plan = createOffsetMontePlan(bench.graph,config);
   const initial = newMonteReport(plan,offsetMonteIdPrefix+crypto.randomUUID(),new Date().toISOString(),buildId,courseVersion);
   setControl(job);setError(null);setReplay(null);setSelected(0);setSaveStatus('正在保存批次…');
   let checkpoint = -1;
   await runMonteBatch(plan,initial,{
    solve, stopped:()=>job.signal.aborted,
    onProgress:async next=>{
     setReport(next);
     const done=monteYield(next).attempted;
     if(next.state!=='running'||done>=checkpoint+5||checkpoint===-1){checkpoint=done;await persist(next);}
    }
   });
  } catch (error) { setError({message:(error as Error).message}); }
  finally { setControl(null); }
 }
 async function rerun() {
  if (busy||!ready||!sample||!report||sample.state==='invalid') return;
  setReplaying(true);setError(null);
  try {
   const {graph}=monteSampleTestbench(report,sample,'dc');
   setReplay({id:report.id,index:sample.index,circuit:await solve(graph)});
  } catch (error) {
   setError({message:(error as Error).message,log:error instanceof SimulationRequestError?error.log:null});
  } finally { setReplaying(false); }
 }

 return <section id="folded-offset-mc" tabIndex={-1} className="offset-mc" aria-label="输入失调蒙特卡洛">
  <span className="sch-eyebrow">COURSE 05 / LOCAL MISMATCH</span>
  <h3>输入失调蒙特卡洛</h3>
  <p>沿用「DC 输入失调」的接线。每个样本给 M1、M2 叠加独立的高斯阈值偏差，固定该组偏差后，用 ngspice 扫描 VOS=VIP−VIN。在 −20 到 +20 mV 内寻找 OUTP−OUTN 的唯一零点，扫步为 50 µV。</p>
  <p className="perf-wave-note">当前系统性偏差为 M2 宽度 {conditions.mismatchPct}%、M1 阈值 {conditions.vtoOffsetMv} mV，温度 {conditions.temperatureC} °C。仅考虑匹配输入对的阈值差时，失调标准差的一阶估计为 √2·σVTO。把 σVTO 设为 0，可切到「DC 输入失调」核对单次结果。教学 σ 由用户设定。</p>
  <div className="perf-form">{offsetMonteFields.map(({key,label,min,max,integer})=><label key={key}>{label}<NumericParameter label={label} min={min} max={max} integer={integer} step={integer?1:'any'} value={config[key]} disabled={busy} onValue={value=>setConfig(c=>({...c,[key]:value}))}/></label>)}</div>
  <div className="button-row"><button className="primary" disabled={busy||!ready||!bench||!loaded} onClick={()=>void run()}>运行失调蒙特卡洛</button>
   {control&&<button disabled={control.signal.aborted} onClick={()=>{control.abort();setSaveStatus('已请求停止，当前 DC 样本结束后保存结果。');}}>停止失调批次</button>}
  </div>
  {saveStatus&&<p className="perf-wave-note" role="status">{saveStatus}</p>}
  {error&&<div className="notice" role="alert"><p>{error.message}</p>{error.log&&<details><summary>查看失败样本 SPICE 日志</summary><pre className="spice-log">{error.log}</pre></details>}</div>}
  {report&&stats&&mc&&<div className="offset-mc-results" data-offset-mc-state={report.state}>
   <p role="status">{states[report.state]} · {stats.yield.attempted} / {stats.yield.planned} 个样本 · seed {mc.seed} · 单管 σVTO {mv(parseEngineering(mc.rules[0].spread))} · 限值 ±{mv(parseEngineering(report.criteria[0].spec.upper))} · {report.graph.temperatureC} °C</p>
   {(stale||report.buildId!==buildId)&&<p className="notice">本批次按启动时的电路、模型版本和统计设置显示。复现使用该样本冻结的电路与参数。</p>}
   <progress className="mc-progress" aria-label="失调蒙特卡洛进度" value={stats.yield.attempted} max={stats.yield.planned}/>
   <div className="perf-metric-cards">
    <div><small>通过 / 超限 / 不可用</small><strong>{stats.yield.pass} / {stats.yield.failed} / {stats.yield.unknown}</strong></div>
    <div><small>均值 / 样本标准差</small><strong>{mv(stats.summary?.mean)} / {mv(stats.summary?.std)}</strong></div>
    <div><small>P5 / P50 / P95</small><strong>{mv(stats.summary?.p05)} / {mv(stats.summary?.median)} / {mv(stats.summary?.p95)}</strong></div>
    <div><small>观测通过率 / 95% Wilson 区间</small><strong>{pct(stats.yield.rate)}</strong><small>{stats.yield.interval?.map(pct).join(' ～ ')??'—'}</small></div>
   </div>
   <p className="perf-wave-note">统计图只使用有唯一零点的样本。通过率以已尝试样本为分母，不可用按非通过计，未运行样本不计入。结果反映此教学分布下的有限抽样。</p>
   <DistributionPlots values={stats.values.map(value=>value*1000)} label="输入补偿失调 VOS" unit="mV" formatTick={v=>v.toFixed(3)}/>
   <div className="button-row"><button onClick={()=>download('folded-offset-monte-carlo.csv',monteCsv(report),'text/csv;charset=utf-8')}>导出失调样本 CSV</button><button onClick={()=>download('folded-offset-monte-carlo.json',JSON.stringify(report,null,2),'application/json')}>导出失调批次 JSON</button></div>
   {sample&&<div className="offset-mc-sample">
    <label>检查样本<select aria-label="失调蒙特卡洛样本" value={sample.index} onChange={e=>{setSelected(Number(e.target.value));setError(null);}}>{attempted.map(s=><option key={s.index} value={s.index}>#{s.index} · {mv(s.metrics[0]?.value)} · {verdicts[sampleVerdict(s,report.criteria)]}</option>)}</select></label>
    <p>样本 #{sample.index} · M1 ΔVTO {mv(sample.values[0]-report.parameters[0].nominal)} · M2 ΔVTO {mv(sample.values[1]-report.parameters[1].nominal)} · {sample.error??sample.jobs[0]?.error??sample.metrics[0]?.message}</p>
    <button disabled={busy||!ready||sample.state==='invalid'} onClick={()=>void rerun()}>{replaying?'正在复现样本…':'复现所选失调样本'}</button>
    {sample.jobs[0]?.log&&<details><summary>查看样本批次日志摘要</summary><pre className="spice-log">{sample.jobs[0].log}</pre></details>}
    {detail&&metric&&replayBench&&<section aria-label="失调样本复现结果">
     <p>样本 #{sample.index} 复现结果 · {mv(metric.value)} · {metric.message}</p>
     <PerformancePlot title="失调样本 DC 零交点" xLabel="VOS / mV" yLabel="OUTP−OUTN / V"
      marker={metric.value===null?undefined:{x:metric.value*1000,label:'零交点'}}
      series={[{label:'差分输出',color:'var(--trace-primary)',points:metric.points.flatMap(p=>p.y===null?[]:[{x:p.x*1000,y:p.y}])},
       {label:'零输出基准',color:'var(--trace-secondary)',dashed:true,points:[{x:-20,y:0},{x:20,y:0}]}]}/>
     <details><summary>查看复现电路、实际网表及完整 SPICE 日志</summary>
      <PerformanceBenchPanel bench={replayBench} result={{...replayBench,at:detail.circuit.at,netlist:detail.circuit.netlist,
       log:detail.circuit.log,mosOperatingPoints:detail.circuit.mosOperatingPoints}}/>
     </details>
    </section>}
   </div>}
  </div>}
 </section>;
}
