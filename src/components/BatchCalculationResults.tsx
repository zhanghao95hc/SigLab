import { useEffect,useId,useMemo,useRef,useState } from 'react';
import { worstMeasurement,type BatchMeasurement } from '../batchCalculations';
import type { CalcDefinition } from '../waveCalculationSpec';
import { expressionWave } from '../waveExpression';
import type { WorkbenchRun } from '../workbenchExperiment';
import { formatMosValue as fmt } from '../schematicMos';
import { DistributionPlots } from './MonteDistribution';
import { WavePlot } from './WorkbenchWavePlot';

export type MeasurementPoint={label:string;verdict:BatchMeasurement['status'];runId?:string;metric?:BatchMeasurement;state:string};
type Props={definitions:CalcDefinition[];points:(d:CalcDefinition)=>MeasurementPoint[];read:(id:string)=>Promise<WorkbenchRun>;hasRun:(id:string)=>boolean;title?:string;statistics?:boolean};
const labels={pass:'通过',fail:'未通过',info:'未设限值',unavailable:'不可测'};
export function BatchMeasurementEvidence({run,d,point}:{run:WorkbenchRun;d:CalcDefinition;point:MeasurementPoint}){
 const w=point.metric!.window;
 const figure=useMemo(()=>{
  if(!run.result)return {error:'该记录没有求解波形。'};
  try{return expressionWave(run.result,d.formula,d.projection);}catch(e){return {error:(e as Error).message};}
 },[run,d]);
 const plotId=useId(),[full,setFull]=useState(false),[active,setActive]=useState(0),[markers,setMarkers]=useState<[number,number]|null>(null);
 if('error' in figure)return <p role="status">{figure.error}</p>;
 if(!figure.points.length||!run.result)return <p role="status">波形为空。</p>;
 const a=figure.points[0].x,b=figure.points.at(-1)!.x,lo=Math.min(a,b),hi=Math.max(a,b);
 const log=d.analysis==='ac',xUnit=log?'Hz':d.analysis==='tran'?'s':run.result.snapshot.devices.find(dev=>dev.id===run.result!.analysis.source)?.kind==='I'?'A':'V';
 const domain:[number,number]=[lo,hi],cursors:[number,number]=markers??[w?.start??lo,w?.stop??hi];
 if(w&&!full){
  const transform=(v:number)=>log?Math.log10(v):v,undo=(v:number)=>log?10**v:v;
  const pad=(transform(w.stop)-transform(w.start))*.08;
  domain[0]=Math.max(lo,undo(transform(w.start)-pad));domain[1]=Math.min(hi,undo(transform(w.stop)+pad));
 }
 return <section aria-label="批次表达式原始波形" data-run-id={run.id} data-window-start={w?.start} data-window-stop={w?.stop} className="calc-evidence">
  <strong>{point.label} · {d.name} · {fmt(point.metric!.value,point.metric!.unit,6)}</strong>
  <small>{run.point} · {run.at}</small>
  <div className="button-row"><button onClick={()=>setFull(!full)} disabled={!w}>{full?'定位测量窗口':'显示全程'}</button>{(['A','B'] as const).map((name,i)=><button key={name} aria-pressed={i===active} onClick={()=>setActive(i)}>{name} · {fmt(cursors[i],xUnit,7)}</button>)}</div>
  <WavePlot plotId={plotId} traces={[{id:d.id,label:d.name,color:'#67d8cd',points:figure.points}]} unit={figure.unit} domain={domain} log={log} cursors={cursors} active={active} onCursor={x=>setMarkers(active===0?[x,cursors[1]]:[cursors[0],x])} title={d.name+' · 归档波形'} xLabel={log?'频率 / Hz':d.analysis==='tran'?'时间 / s':'扫描量 / '+xUnit} axisUnit={xUnit} focus="" annotation={w?{id:d.id,label:d.name,window:w,marker:point.metric!.marker}:undefined}/>
  {point.metric!.target!==undefined&&<small>本点参考终值 {fmt(point.metric!.target,figure.unit,7)}</small>}
  <details><summary>本次网表</summary><pre className="spice-log">{run.result.netlist}</pre></details><details><summary>本次仿真日志</summary><pre className="spice-log">{run.result.log}</pre></details>
 </section>;
}
function MeasurementDetail({d,rows,read,hasRun,statistics}:{statistics?:boolean;d:CalcDefinition;rows:MeasurementPoint[];read:Props['read'];hasRun:Props['hasRun']}){
 const [evidence,setEvidence]=useState<{run:WorkbenchRun;point:MeasurementPoint}|null>(null),[message,setMessage]=useState(''),[page,setPage]=useState(0);
 const sequence=useRef(0),element=useRef<HTMLDivElement>(null);
 useEffect(()=>()=>{sequence.current++;},[]);
 const worst=worstMeasurement(rows);
 async function open(point:MeasurementPoint){
  if(!point.runId||!point.metric)return;
  const key=++sequence.current;setEvidence(null);setMessage('读取原始运行记录…');
  try{const run=await read(point.runId);if(sequence.current!==key)return;
   if(run.id!==point.runId||run.result?.analysis.kind!==d.analysis)throw Error('原始运行记录与指标不匹配。');
   setEvidence({run,point});setMessage('');requestAnimationFrame(()=>element.current?.scrollIntoView({block:'nearest'}));
  }catch(e){if(sequence.current===key)setMessage((e as Error).message);}
 }
 const available=(r:MeasurementPoint)=>!!r.runId&&!!r.metric&&hasRun(r.runId);
 const winUnit=d.analysis==='tran'?'s':d.analysis==='ac'?'Hz':'';
 const counts=(status:BatchMeasurement['status'])=>rows.filter(r=>r.metric?.status===status).length;
 const current=Math.min(page,Math.max(0,Math.ceil(rows.length/25)-1));
 return <><p><code>{d.formula}</code> · {d.analysis.toUpperCase()} · 下限 {d.lower||'不限'} / 上限 {d.upper||'不限'} {rows.find(r=>r.metric?.unit)?.metric?.unit}</p>
  <p>通过 {counts('pass')} · 未通过 {counts('fail')} · 不可测 {counts('unavailable')} · 已测 {rows.filter(r=>r.metric).length} / {rows.length}。裕量取实测值到最近限值的有符号距离，最差点取最小裕量。</p>
  {statistics&&<details><summary>该表达式的样本分布</summary><DistributionPlots label={d.name} unit={rows.find(r=>r.metric?.unit)?.metric?.unit??''} values={rows.flatMap(r=>r.metric?.value==null?[]:[r.metric.value])}/></details>}
  {worst&&<button className="batch-worst" disabled={!available(worst)} onClick={()=>void open(worst)}>查看最差点 · {worst.label} · 裕量 {fmt(worst.metric!.margin,worst.metric!.unit,6)}</button>}
  {rows.length>25&&<div className="button-row"><button disabled={!current} onClick={()=>setPage(current-1)}>上一页</button>{current+1} / {Math.ceil(rows.length/25)}<button disabled={(current+1)*25>=rows.length} onClick={()=>setPage(current+1)}>下一页</button></div>}
  <div className="wb-measure-table"><table aria-label="表达式逐点验收"><thead><tr><th>仿真点</th><th>测量窗口</th><th>实测</th><th>裕量</th><th>本项判定</th><th>该点表达式合判</th></tr></thead><tbody>{rows.slice(current*25,current*25+25).map(r=>{
   const m=r.metric,w=m?.window;
   return <tr key={r.label} data-output-status={m?.status}><td><button disabled={!available(r)} onClick={()=>void open(r)}>{r.label}</button></td><td>{w?fmt(w.start,winUnit,6)+' ～ '+fmt(w.stop,winUnit,6):'—'}</td><td>{fmt(m?.value??null,m?.unit)}</td><td>{fmt(m?.margin??null,m?.unit)}</td><td>{m?labels[m.status]:r.state}{m?.status==='unavailable'&&<small>{m.message}</small>}</td><td>{labels[r.verdict]}</td></tr>;
  })}</tbody></table></div>
  {message&&<p role="status">{message}</p>}<div ref={element}>{evidence&&<BatchMeasurementEvidence key={evidence.run.id} d={d} {...evidence}/>}</div>
 </>;
}
export function BatchCalculationResults({definitions,points,read,hasRun,title,statistics}:Props){
 const [selected,setSelected]=useState(''),d=definitions.find(d=>d.id===selected)??definitions[0];
 if(!d)return null;
 return <section className="wb-calculator" aria-label={title??'计算器表达式验收'}><header><h3>{title??'计算器表达式验收'}</h3></header><label>批次测量表达式 <select value={d.id} onChange={e=>setSelected(e.target.value)}>{definitions.map(def=><option key={def.id} value={def.id}>{def.name}</option>)}</select></label><MeasurementDetail statistics={statistics} key={d.id} d={d} rows={points(d)} read={read} hasRun={hasRun}/></section>;
}

