import { useEffect, useMemo, useRef, useState } from 'react';
import { ExternalLink, RefreshCw } from 'lucide-react';
import { parseEngineering } from '../schematic';
import { summaryStatistics, wilsonInterval, activeMonteCalculations } from '../monteCarlo';
import { conditionMeasurements, primaryMetric } from '../pvtMismatch';
import { pvtMetrics } from '../workbenchPvt';
import type { BatchSummary, ManagedBatch } from '../workbenchBatches';
import { batchIdPattern } from '../workbenchBatches';
import type { OutputSpec, WorkbenchRun } from '../workbenchExperiment';
import type { CalcDefinition } from '../waveCalculationSpec';
import { defaultOutput } from '../workbenchWaveforms';
import type { ResolvedTimingWindow } from '../workbenchTiming';
import { formatMosValue as fmt } from '../schematicMos';
import { DistributionPlots } from './MonteDistribution';
import '../result-batch-browser.css';

export type ResultSelectionFocus={outputId?:string;calculationId?:string;window?:ResolvedTimingWindow;marker?:number;definition?:CalcDefinition;output?:OutputSpec;measurement?:{label:string;value:number|null;unit:string;status:MetricStatus;lower:string;upper:string}};
type Props={cellId:string|null;active?:boolean;onRun:(run:WorkbenchRun,focus?:ResultSelectionFocus)=>void;onSettings:()=>void};
type MetricStatus='pass'|'fail'|'info'|'unavailable';
type Choice={key:string;id:string;label:string;analysis:string;source:'output'|'calculation'|'primary';lower:string;upper:string;outputId?:string};
type Point={id:string;label:string;analysis:string;state:string;runId?:string;value:number|null;unit:string;status:MetricStatus;lower:string;upper:string;margin:number|null;message:string;window?:ResolvedTimingWindow;marker?:number};
const kindLabels={sweep:'参数扫描',monte:'蒙特卡洛',pvt:'PVT 条件矩阵'};
const stateLabels:Record<string,string>={waiting:'等待',planned:'未开始',running:'求解中',done:'完成',failed:'求解失败',invalid:'非法样本',stopped:'已停止',interrupted:'中断',stopping:'停止派发中',complete:'完成'};
const statusLabels={pass:'通过',fail:'未通过',info:'未设目标',unavailable:'不可判定'};
const pending=(p:Point)=>['waiting','planned','running','stopped','interrupted'].includes(p.state);
const finite=(n:unknown):n is number=>typeof n==='number'&&Number.isFinite(n);
const endpoint='/api/workbench/batches';
async function get<T>(suffix:string,signal?:AbortSignal):Promise<T>{
 const response=await fetch(endpoint+suffix,{cache:'no-store',signal:signal?AbortSignal.any([signal,AbortSignal.timeout(12000)]):AbortSignal.timeout(12000)});
 const data=await response.json();if(!response.ok)throw Error(data.error||'无法读取后台批次');return data;
}
function goalMargin(value:number|null,lower:string,upper:string){
 if(value===null||!lower&&!upper)return null;
 try{return Math.min(lower?value-parseEngineering(lower):Infinity,upper?parseEngineering(upper)-value:Infinity);}catch{return null;}
}
function choicesFor(batch:ManagedBatch,benchIndex:number):Choice[]{
 if(batch.kind==='pvt'){
  const bench=batch.report.tests[benchIndex];if(!bench)return[];
  const limits=bench.limits??bench.configured?.output;
  return [{key:'primary',id:primaryMetric,label:'主指标 · '+(bench.configured?.output.label??pvtMetrics[bench.kind].name),analysis:bench.kind==='noise'?'noise':bench.configured?.analysis.kind??(bench.kind==='offset'?'dc':'ac'),source:'primary',lower:limits?.lower??'',upper:limits?.upper??'',outputId:bench.configured?.output.id},
   ...(bench.calculations??[]).map(d=>({key:'calc:'+d.id,id:d.id,label:'表达式 · '+d.name,analysis:d.analysis,source:'calculation' as const,lower:d.lower??'',upper:d.upper??''}))];
 }
 if(batch.kind==='monte')return [
  ...batch.report.criteria.map((c,i)=>({key:'output:'+i,id:String(i),label:c.analysis.toUpperCase()+' · '+c.spec.label,analysis:c.analysis,source:'output' as const,lower:c.spec.lower,upper:c.spec.upper,outputId:c.spec.id})),
  ...activeMonteCalculations(batch.report).map(d=>({key:'calc:'+d.id,id:d.id,label:d.analysis.toUpperCase()+' · 表达式 '+d.name,analysis:d.analysis,source:'calculation' as const,lower:d.lower??'',upper:d.upper??''})),
 ];
 const found=new Map<string,Choice>(),report=batch.report;
 for(const analysis of new Set(report.rows.map(r=>r.analysis))){
  for(const o of report.setup.outputs)found.set('output:'+analysis+':'+o.id,{key:'output:'+analysis+':'+o.id,id:o.id,label:analysis.toUpperCase()+' · '+o.label,analysis,source:'output',lower:o.lower,upper:o.upper,outputId:o.id});
  for(const row of report.rows.filter(r=>r.analysis===analysis))for(const m of row.metrics)if(!found.has('output:'+analysis+':'+m.id))found.set('output:'+analysis+':'+m.id,{key:'output:'+analysis+':'+m.id,id:m.id,label:analysis.toUpperCase()+' · '+m.label,analysis,source:'output',lower:m.lower,upper:m.upper,outputId:m.id});
 }
 for(const d of report.setup.calculations??[])if(report.rows.some(r=>r.analysis===d.analysis))found.set('calc:'+d.id,{key:'calc:'+d.id,id:d.id,label:d.analysis.toUpperCase()+' · 表达式 '+d.name,analysis:d.analysis,source:'calculation',lower:d.lower??'',upper:d.upper??''});
 return [...found.values()];
}
function pointsFor(batch:ManagedBatch,choice:Choice|undefined,bench:number,condition:number):Point[]{
 if(!choice)return[];
 const point=(base:Pick<Point,'id'|'label'|'state'|'runId'>&{error?:string},metric:{value:number|null;unit:string;status:MetricStatus;message:string;margin?:number|null;lower?:string;upper?:string;window?:ResolvedTimingWindow;marker?:number}|undefined):Point=>{
  const value=finite(metric?.value)?metric.value:null,lower=metric?.lower??choice.lower,upper=metric?.upper??choice.upper;
  return {...base,analysis:choice.analysis,value,unit:metric?.unit??'',status:metric?.status??'unavailable',lower,upper,margin:metric?.margin!==undefined?metric.margin:goalMargin(value,lower,upper),message:base.error||metric?.message||'',window:metric?.window,marker:metric?.marker};
 };
 if(batch.kind==='sweep')return batch.report.rows.filter(row=>row.analysis===choice.analysis).map(row=>point({id:row.jobId,label:batch.report.setup.sweep.target+' = '+fmt(row.value),state:row.state,runId:row.runId,error:row.error},choice.source==='calculation'?row.calculations?.find(m=>m.id===choice.id):row.metrics.find(m=>m.id===choice.id)));
 if(batch.kind==='monte')return batch.report.samples.map(sample=>point({id:String(sample.index),label:'样本 #'+sample.index,state:sample.state,runId:sample.jobs.find(job=>job.analysis===choice.analysis)?.runId,error:sample.error||sample.jobs.find(job=>job.analysis===choice.analysis)?.error},choice.source==='calculation'?sample.calculations?.find(m=>m.id===choice.id):sample.metrics[Number(choice.id)]));
 const test=batch.report.tests[bench];
 return batch.report.rows.filter(row=>row.bench===bench&&row.condition===condition).map((row,i)=>point({id:row.condition+':'+row.bench+':'+(row.sample??i),label:row.sample?'样本 #'+row.sample:'标称点',state:row.state,runId:row.runId,error:row.error},conditionMeasurements(row,test,choice.id)));
}
function groupKey(point:Pick<Point,'unit'|'lower'|'upper'>){return JSON.stringify([point.unit,point.lower.trim(),point.upper.trim()]);}
function verdict(point:Point,goals:boolean){
 if(pending(point))return'pending';
 if(point.state!=='done'||point.value===null||point.status==='unavailable')return'unknown';
 if(!goals)return'info';
 return point.status==='pass'?'pass':point.status==='fail'?'fail':'unknown';
}
function makeFocus(run:WorkbenchRun,choice:Choice,point:Point,batch:ManagedBatch,benchIndex:number):ResultSelectionFocus {
 const bench=batch.kind==='pvt'?batch.report.tests[benchIndex]:undefined;
 const definitions=batch.kind==='pvt'?bench?.calculations:batch.report.setup.calculations;
 const definition=choice.source==='calculation'?definitions?.find(d=>d.id===choice.id):undefined;
 let output=choice.source==='output'?(batch.kind==='monte'?batch.report.criteria[Number(choice.id)]?.spec:run.setup?.outputs.find(o=>o.id===choice.outputId)):undefined;
 let marker=point.marker;
 if(choice.source==='primary'&&bench){
  if(bench.configured)output={...bench.configured.output,lower:choice.lower,upper:choice.upper};
  else if(bench.kind!=='noise'){
   const name=(bench.name+(bench.kind==='gain'?' · 差分曲线（末频点）':' · 零交点（V）')).slice(0,80);
   const voltageLimit=(value:string)=>{try{return value?String(parseEngineering(value)*1e-3):'';}catch{return'';}};
   output={...defaultOutput(bench.positive,'result-pvt-primary'),label:name,negative:bench.negative,display:bench.kind==='gain'?'db':'real',measure:bench.kind==='offset'?'zero':'last',lower:bench.kind==='offset'?voltageLimit(choice.lower):'',upper:bench.kind==='offset'?voltageLimit(choice.upper):''};
   marker??=bench.kind==='offset'&&point.value!==null?point.value/1000:run.result?.rows[0]?.[0];
  }
 }
 if(!output&&choice.source==='output'&&run.result?.nodes.length&&!run.setup?.outputs.length)output=defaultOutput(run.result.nodes.at(-1)!,choice.outputId??'probe');
 return {outputId:output?.id??choice.outputId,calculationId:definition?.id,window:point.window,marker,
  ...(output&&{output:structuredClone(output)}),...(definition&&{definition:structuredClone(definition)}),
  measurement:{label:choice.label,value:point.value,unit:point.unit,status:point.state==='done'?point.status:'unavailable',lower:point.lower,upper:point.upper}};
}

function hasReportShape(batch:ManagedBatch){
 if(!batch?.report)return false;
 if(batch.kind==='pvt')return Array.isArray(batch.report.rows)&&Array.isArray(batch.report.tests)&&Array.isArray(batch.report.conditions);
 if(batch.kind==='monte')return Array.isArray(batch.report.samples)&&Array.isArray(batch.report.criteria)&&!!batch.report.setup;
 return Array.isArray(batch.report.rows)&&Array.isArray(batch.report.setup?.outputs);
}

export function ResultBatchBrowser(p:Props){
 const [summaries,setSummaries]=useState<BatchSummary[]>([]),[selected,setSelected]=useState(''),[storedBatch,setBatch]=useState<ManagedBatch|null>(null);
 const [listError,setListError]=useState(''),[detailError,setDetailError]=useState(''),[openError,setOpenError]=useState(''),[loading,setLoading]=useState(false),[refresh,setRefresh]=useState(0);
 const [bench,setBench]=useState(0),[condition,setCondition]=useState(0),[metric,setMetric]=useState(''),[group,setGroup]=useState(''),[order,setOrder]=useState('margin'),[page,setPage]=useState(0),[issuesOnly,setIssuesOnly]=useState(false),[archiveId,setArchiveId]=useState('');
 const [opening,setOpening]=useState<string|null>(null),openController=useRef<AbortController|null>(null),requestToken=useRef(0);
 const scope=p.cellId||null,active=p.active??true,revision=summaries.find(s=>s.id===selected)?.revision;
 const batch=storedBatch?.id===selected&&(storedBatch.cellId??null)===scope?storedBatch:null;
 useEffect(()=>{setSummaries([]);setSelected('');setBatch(null);setBench(0);setCondition(0);setMetric('');setGroup('');setPage(0);},[scope]);
 useEffect(()=>{
  if(!active)return;
  const abort=new AbortController();let timer:ReturnType<typeof setTimeout>|undefined;
  const poll=async()=>{try{const list=await get<BatchSummary[]>('?cell='+encodeURIComponent(scope??''),abort.signal);if(abort.signal.aborted)return;
   if(!Array.isArray(list))throw Error('后台批次列表格式无效');const scoped=list.filter(item=>(item.cellId??null)===scope&&['sweep','monte','pvt'].includes(item.kind));
   setSummaries(scoped);setSelected(current=>current||scoped[0]?.id||'');setListError('');
  }catch(error){if(!abort.signal.aborted)setListError('批次列表更新失败：'+(error as Error).message);}finally{if(!abort.signal.aborted)timer=setTimeout(()=>void poll(),3000);}};
  void poll();return()=>{abort.abort();clearTimeout(timer);};
 },[scope,refresh,active]);
 useEffect(()=>{
  if(!active){setLoading(false);return;}
  if(!selected){setBatch(null);return;}
  const abort=new AbortController();setLoading(true);setDetailError('');setBatch(current=>current?.id===selected?current:null);
  void get<ManagedBatch>('/'+encodeURIComponent(selected),abort.signal).then(detail=>{if(abort.signal.aborted)return;if(detail.id!==selected||(detail.cellId??null)!==scope||!['sweep','monte','pvt'].includes(detail.kind)||!hasReportShape(detail))throw Error('批次不属于当前工程单元或格式不受支持');setBatch(detail);}).catch(error=>{if(!abort.signal.aborted)setDetailError('读取批次失败：'+(error as Error).message);}).finally(()=>{if(!abort.signal.aborted)setLoading(false);});
  return()=>abort.abort();
 },[scope,selected,revision,refresh,active]);
 useEffect(()=>{requestToken.current++;openController.current?.abort();setOpening(null);setOpenError('');setPage(0);},[selected,bench,condition,metric,group]);
 useEffect(()=>{if(!active){requestToken.current++;openController.current?.abort();setOpening(null);}},[active]);
 useEffect(()=>()=>{requestToken.current++;openController.current?.abort();},[]);
 const choices=useMemo(()=>batch?choicesFor(batch,bench):[],[batch,bench]),choice=choices.find(c=>c.key===metric)??choices[0];
 const points=useMemo(()=>batch?pointsFor(batch,choice,bench,condition):[],[batch,choice,bench,condition]);
 const groups=useMemo(()=>{const all=new Map<string,Pick<Point,'unit'|'lower'|'upper'>>();for(const point of points)if(point.unit)all.set(groupKey(point),point);return [...all].map(([key,value])=>({key,...value}));},[points]);
 const selectedGroup=groups.find(g=>g.key===group)??groups[0],unit=selectedGroup?.unit??'';
 const scopedPoints=useMemo(()=>selectedGroup?points.filter(point=>!point.unit||groupKey(point)===selectedGroup.key):points,[points,selectedGroup]);
 const goals=!!(selectedGroup?.lower??choice?.lower)||!!(selectedGroup?.upper??choice?.upper),random=!!batch&&(batch.kind==='monte'||batch.kind==='pvt'&&!!batch.report.sampling);
 const counts=useMemo(()=>{const count={pass:0,fail:0,unknown:0,pending:0,info:0,solverFailed:0,invalid:0};for(const point of scopedPoints){count[verdict(point,goals)]++;if(point.state==='failed')count.solverFailed++;if(point.state==='invalid')count.invalid++;}return count;},[scopedPoints,goals]);
 const values=useMemo(()=>scopedPoints.filter(point=>point.state==='done'&&point.value!==null&&point.status!=='unavailable').map(point=>point.value!),[scopedPoints]);
 const stats=useMemo(()=>summaryStatistics(values),[values]),attempted=scopedPoints.length-counts.pending;
 const interval=random&&goals&&attempted&&!counts.unknown&&!counts.info?wilsonInterval(counts.pass,attempted):null;
 const worst=useMemo(()=>{const valid=scopedPoints.filter(point=>point.state==='done'&&point.value!==null&&point.status!=='unavailable'&&!!point.runId&&(order!=='margin'||finite(point.margin)));if(!valid.length)return undefined;return valid.reduce((worst,point)=>{const score=(p:Point)=>order==='margin'?p.margin!:order==='min'?p.value!:order==='max'?-p.value!:-Math.abs(p.value!);return score(point)<score(worst)?point:worst;});},[scopedPoints,order]);
 const table=issuesOnly?scopedPoints.filter(point=>['fail','unknown','pending'].includes(verdict(point,goals))):scopedPoints,pages=Math.max(1,Math.ceil(table.length/40)),currentPage=Math.min(page,pages-1),visible=table.slice(currentPage*40,(currentPage+1)*40);
 async function open(point:Point){
  if(!batch||!point.runId||!choice)return;const token=++requestToken.current,abort=new AbortController();openController.current?.abort();openController.current=abort;setOpening(point.id);setOpenError('');
  try{const runs=await get<WorkbenchRun[]>('/'+encodeURIComponent(batch.id)+'/runs/'+encodeURIComponent(point.runId),abort.signal);if(requestToken.current!==token)return;const run=runs[0];if(!run||run.id!==point.runId)throw Error('没有找到该点原始运行记录');
   if(run.result&&(choice.analysis==='noise'?!run.result.noise:run.result.analysis.kind!==choice.analysis))throw Error('原始分析与所选测量不一致');
   p.onRun(run,makeFocus(run,choice,point,batch,bench));
  }catch(error){if(requestToken.current===token&&!abort.signal.aborted)setOpenError('原始结果读取失败：'+(error as Error).message);}finally{if(requestToken.current===token)setOpening(null);}
 }
 const options=[...summaries,...(batch&&!summaries.some(s=>s.id===batch.id)?[batch]:[])];
 const seed=batch?.kind==='monte'?batch.report.setup.monteCarlo?.seed:batch?.kind==='pvt'?batch.report.sampling?.seed:undefined;
 return <section className="rb-batch" aria-label="批次统计">
  <header className="rb-batch-header"><div><h2>批次统计</h2><p>读取原批次的冻结测量、规格和样本编号。正在运行的批次每 3 秒刷新，不启动或补跑任何求解。</p></div><div className="button-row"><button onClick={()=>setRefresh(n=>n+1)}><RefreshCw size={15}/>刷新批次</button><button onClick={p.onSettings}><ExternalLink size={15}/>管理仿真批次</button></div></header>
  {(listError||detailError)&&<p className="notice" role="alert">{listError||detailError}{batch?'；以下保留最近读取的数据。':''}</p>}
  <label className="rb-batch-selector">后台批次<select aria-label="结果浏览器批次" value={selected} onChange={e=>{setSelected(e.target.value);setMetric('');setGroup('');setBench(0);setCondition(0);}}><option value="">{summaries.length?'请选择批次':'当前工程单元暂无后台批次'}</option>{selected&&!options.some(s=>s.id===selected)&&<option value={selected}>正在读取 {selected}</option>}{options.map(s=><option key={s.id} value={s.id}>{kindLabels[s.kind]} · {s.name} · {stateLabels[s.state]??s.state} {s.done}/{s.total}</option>)}</select></label>
  <details className="rb-batch-archive"><summary>按编号打开较早的批次</summary><p>列表显示服务端近期批次。较早的数据仍保留时，可使用原批次 UUID 打开；仅允许当前工程单元。</p><div><input aria-label="较早批次编号" value={archiveId} onChange={e=>setArchiveId(e.target.value)} placeholder="批次 UUID"/><button onClick={()=>{const id=archiveId.trim();if(!batchIdPattern.test(id)){setDetailError('请填写有效的批次 UUID');return;}setSelected(id);setMetric('');setGroup('');setBench(0);setCondition(0);setRefresh(n=>n+1);}}>打开归档</button></div></details>
  {!batch&&!loading&&!listError&&!detailError&&<div className="rb-batch-empty"><p>可先在仿真设置运行扫参、蒙特卡洛或 PVT 矩阵，再在这里查看指标分布和原始证据。</p><button onClick={p.onSettings}>前往仿真设置</button></div>}
  {loading&&<p role="status">正在读取批次…</p>}
  {batch&&<><div className="rb-batch-context" data-batch-id={batch.id}><strong>{batch.name}</strong><span>{kindLabels[batch.kind]} · {stateLabels[batch.state]??batch.state} · 完成项 {batch.done}/{batch.total}{seed!==undefined?' · 种子 '+seed:''}</span><code>{batch.id}</code></div>
   <div className="rb-batch-filters">{batch.kind==='pvt'&&<><label>测试台<select aria-label="批次统计测试台" value={bench} onChange={e=>{setBench(Number(e.target.value));setMetric('');setGroup('');}}>{batch.report.tests.map((test,i)=><option key={i} value={i}>{test.name}</option>)}</select></label><label>PVT 条件<select aria-label="批次统计 PVT 条件" value={condition} onChange={e=>{setCondition(Number(e.target.value));setGroup('');}}>{batch.report.conditions.map((c,i)=><option key={i} value={i}>{c.corner} · {c.voltage} V · {c.temperature} °C</option>)}</select></label></>}
    <label>测量指标<select aria-label="批次统计指标" value={choice?.key??''} onChange={e=>{setMetric(e.target.value);setGroup('');}}>{!choices.length&&<option value="">等待已保存的测量指标</option>}{choices.map(c=><option key={c.key} value={c.key}>{c.label}</option>)}</select></label>
    {groups.length>1&&<label>单位 / 目标分组<select aria-label="批次统计单位分组" value={selectedGroup?.key} onChange={e=>setGroup(e.target.value)}>{groups.map(g=><option key={g.key} value={g.key}>{g.unit||'无量纲'} · {g.lower||'−∞'} ～ {g.upper||'+∞'}</option>)}</select></label>}
   </div>
   {batch.kind==='pvt'&&<p className="rb-batch-note">本页仅统计选定测试台、选定 PVT 条件的同一指标。不同工艺角、电源、温度和单位不合并；共享物理样本的联合通过率请在“管理仿真批次”查看。</p>}
   {points.length!==scopedPoints.length&&<p className="notice">另有 {points.length-scopedPoints.length} 点属于其他单位或目标组，已从当前分布和比例中排除。</p>}
   <div className="rb-batch-counts"><div><span>通过</span><strong>{counts.pass}</strong></div><div><span>规格未通过</span><strong>{counts.fail}</strong></div><div><span>未知 / 不可判定</span><strong>{counts.unknown}</strong><small>求解失败 {counts.solverFailed} · 非法样本 {counts.invalid}</small></div><div><span>未完成</span><strong>{counts.pending}</strong></div><div><span>未设目标</span><strong>{counts.info}</strong></div><div><span>{random?'样本通过率':'达标点比例'}</span><strong>{goals&&attempted?(counts.pass/attempted*100).toFixed(1)+'%':'—'}</strong><small>{goals?counts.pass+' / '+attempted+' 已尝试点':'需设置冻结的目标限值'}</small></div></div>
   <p className="rb-batch-note">未知包含求解失败、非法参数、缺失测量和不可判定；不会补为零或计作通过。未完成点不计入已尝试分母，失败样本的部分测量保留在表中，不进入完整样本分布。</p>
   {random&&goals&&<p className="rb-batch-note">{interval?'95% Wilson 区间 '+(interval[0]*100).toFixed(1)+'% ～ '+(interval[1]*100).toFixed(1)+'%':counts.unknown?'存在未知样本，暂不显示置信区间。':'等待完整、可判定样本后显示置信区间。'}{batch.kind==='pvt'&&batch.report.rounds?.length?' 按筛选结果追加后的区间不代表条件筛选过程的整体置信水平。':''}</p>}
   {stats&&<div className="rb-batch-numbers"><span>有效完整测量 <b>{stats.n}</b></span><span>均值 <b>{fmt(stats.mean,unit,6)}</b></span><span>样本 σ（n−1） <b>{fmt(stats.std,unit,6)}</b></span><span>最小 / 最大 <b>{fmt(stats.min,unit,6)} / {fmt(stats.max,unit,6)}</b></span><span>P5 / 中位 / P95 <b>{fmt(stats.p05,unit,6)} / {fmt(stats.median,unit,6)} / {fmt(stats.p95,unit,6)}</b></span></div>}
   <DistributionPlots values={values} label={choice?.label??'测量'} unit={unit}/>
   <div className="rb-batch-worst"><label>定位方向<select aria-label="批次最差点方向" value={order} onChange={e=>setOrder(e.target.value)}><option value="margin">目标裕量最小（需要限值）</option><option value="min">测量值最小</option><option value="max">测量值最大</option><option value="abs">测量绝对值最大</option></select></label><button disabled={!worst||opening!==null} onClick={()=>worst&&void open(worst)}>查看{order==='margin'?'最差裕量':'极值'}点的原始结果</button>{order==='margin'&&!worst&&<small>当前没有可比较的目标裕量；无目标时请明确选择最小或最大值。</small>}</div>
   {openError&&<p className="notice" role="alert">{openError}</p>}
   {opening&&<p role="status">正在读取原始波形、网表和日志…</p>}
   <div className="rb-batch-table-tools"><label><input type="checkbox" checked={issuesOnly} onChange={e=>{setIssuesOnly(e.target.checked);setPage(0);}}/>仅看未通过、未知及未完成</label><div><button disabled={currentPage===0} onClick={()=>setPage(currentPage-1)}>上一页</button><span>{currentPage+1} / {pages}</span><button disabled={currentPage+1>=pages} onClick={()=>setPage(currentPage+1)}>下一页</button></div></div>
   <div className="rb-batch-table"><table aria-label="批次指标与原始记录"><thead><tr><th>点 / 样本</th><th>运行状态</th><th>原测量值</th><th>冻结目标</th><th>判定</th><th>目标裕量</th><th>原始记录</th></tr></thead><tbody>{visible.map(point=>{const status=verdict(point,goals);return <tr key={point.id} data-batch-point={point.id} data-batch-verdict={status}><th>{point.label}<small>{point.analysis.toUpperCase()}</small></th><td>{stateLabels[point.state]??point.state}</td><td>{fmt(point.value,point.unit||unit,7)}</td><td>{point.lower||'−∞'} ～ {point.upper||'+∞'} {point.unit||unit}</td><td>{status==='pending'?'待完成':status==='unknown'?'未知':statusLabels[status]}</td><td>{point.state==='done'?fmt(point.margin,point.unit||unit,6):'—'}</td><td><button disabled={!point.runId||opening!==null} title={point.runId?'查看该次保存的波形、网表、日志和测量窗口':'尚无原始运行记录'} onClick={()=>void open(point)}>查看原始{point.state==='failed'?'日志':'结果'}</button>{point.message&&<details><summary>测量说明</summary><p>{point.message}</p></details>}{point.window&&<small>窗口 {fmt(point.window.start,point.analysis==='tran'?'s':point.analysis==='ac'?'Hz':'V',6)} ～ {fmt(point.window.stop,point.analysis==='tran'?'s':point.analysis==='ac'?'Hz':'V',6)}</small>}</td></tr>;})}</tbody></table></div>
   {!visible.length&&<p className="rb-batch-empty">当前筛选没有对应的点。</p>}
  </>}
 </section>;
}
export default ResultBatchBrowser;
