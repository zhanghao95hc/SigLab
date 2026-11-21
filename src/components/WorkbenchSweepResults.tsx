import { useId, useState } from 'react';
import type { ReactNode } from 'react';
import { parseEngineering } from '../schematic';
import type { WorkbenchRun } from '../workbenchExperiment';
import { measureLabels } from '../workbenchExperiment';
import { formatMosValue as fmt } from '../schematicMos';
import { download } from '../storage';
import { sweepMetricLabels, sweepReportCsv, sweepStatusLabels } from '../workbenchSweep';
import type { SweepMetric, SweepReport, SweepRow } from '../workbenchSweep';
import type { ManagedBatch } from '../workbenchBatches';

const batchLabels={running:'运行中',complete:'已结束',stopped:'已停止',interrupted:'曾中断'};
type TrendRow={row:SweepRow;metric?:SweepMetric};

function metricLimits(metric:SweepMetric) {
 try {
  const low=metric.lower.trim()?parseEngineering(metric.lower):null,high=metric.upper.trim()?parseEngineering(metric.upper):null;
  if(low===null||high===null||low<=high)return {low,high};
 }catch{/* The corresponding row reports the invalid goal. */}
 return {low:null,high:null};
}

function SweepTrend({ rows, target, logarithmic }: {rows:TrendRow[];target:string;logarithmic:boolean}) {
 const sorted=[...rows].sort((a,b)=>a.row.value-b.row.value);
 const valid=sorted.filter(({metric})=>metric?.value!=null);
 if(!valid.length)return <p>这个指标暂无可绘制数值。</p>;
 const sample=valid[0].metric!;
 const {low,high}=metricLimits(sample);
 const limits=[...(low===null?[]:[{name:'下限',value:low}]),...(high===null?[]:[{name:'上限',value:high}])];
 const axis=(value:number)=>logarithmic?Math.log10(value):value;
 const start=axis(sorted[0].row.value),end=axis(sorted.at(-1)!.row.value);
 const values=[...valid.map(({metric})=>metric!.value!),...limits.map(limit=>limit.value)];
 const scale=Math.max(...values.map(Math.abs))||1;
 const min=Math.min(...values)/scale,max=Math.max(...values)/scale;
 const pad=(max-min)*.1||.08,y0=min-pad,y1=max+pad;
 const x=(value:number)=>start===end?360:86+(axis(value)-start)/(end-start)*578;
 const y=(value:number)=>164-(value/scale-y0)/(y1-y0)*140;
 let connect=false;
 const path=sorted.map(({row,metric})=>{
  if(metric?.value==null){connect=false;return '';}
  const point=`${connect?'L':'M'}${x(row.value)},${y(metric.value)}`;connect=true;return point;
 }).join(' ');
 const interior=Array.from({length:5},(_,i)=>i/4);
 const ticks=start===end?[start]:interior.map(r=>start+(end-start)*r);
 return <figure className="wb-sweep-trend">
  <figcaption>{sample.label} · {measureLabels[sample.measure]}{sample.unit?` / ${sample.unit}`:''}</figcaption>
  <svg viewBox="0 0 690 220" role="img" aria-label={sample.label+' 扫描趋势'}>
   {ticks.map(t=>{const value=logarithmic?10**t:t,cx=x(value);return <g key={t}>
    <line className="grid-line" x1={cx} x2={cx} y1="24" y2="164"/><text x={cx} y="184" textAnchor="middle">{fmt(value)}</text>
   </g>;})}
   {interior.map((r,i)=>{const yy=164-r*140;return <g key={i}>
    <line className="grid-line" x1="86" x2="664" y1={yy} y2={yy}/><text x="76" y={yy+4} textAnchor="end">{fmt((y0+(y1-y0)*r)*scale)}</text>
   </g>;})}
   {limits.map(({name,value})=><g key={name}><line x1="86" x2="664" y1={y(value)} y2={y(value)} stroke="#e8b66f" strokeDasharray="5 4"/>
    <title>{name} {fmt(value,sample.unit)}</title></g>)}
   <path d={path} stroke="#67d8cd" fill="none" strokeWidth="2" vectorEffect="non-scaling-stroke"/>
   {valid.map(({row,metric})=><circle key={row.jobId} cx={x(row.value)} cy={y(metric!.value!)} r="4" fill={metric!.status==='fail'?'#f2a18e':'#67d8cd'}>
    <title>{fmt(row.value)} → {fmt(metric!.value,metric!.unit)} · {sweepMetricLabels[metric!.status]}</title>
   </circle>)}
   <text x="375" y="209" textAnchor="middle">{target}{logarithmic?'（对数轴）':''}</text>
  </svg>
  {limits.length>0&&<small>虚线目标 · {limits.map(limit=>`${limit.name} ${fmt(limit.value,sample.unit)}`).join(' / ')}</small>}
 </figure>;
}

function SweepReportDetail({report,reportPicker,runs,busy,onInspect,onReplay,managed,onManagedRun}:{
 report:SweepReport;runs:WorkbenchRun[];busy:boolean;onInspect:(run:WorkbenchRun)=>void;onReplay:(report:SweepReport,row:SweepRow)=>void;
 reportPicker:ReactNode;managed?:ManagedBatch;onManagedRun:(batchId:string,runId:string)=>void;
}){
 const analyses=report.setup.analyses.filter(a=>a.enabled).map(a=>a.analysis.kind);
 const [selectedAnalysis,setAnalysis]=useState(analyses[0]);
 const [selectedMetric,setMetric]=useState('');
 const rowId=useId();
 const rows=report.rows.filter(row=>row.analysis===selectedAnalysis);
 const options=report.setup.outputs.length?report.setup.outputs:rows.find(row=>row.metrics.length)?.metrics??[];
 const metricId=options.find(option=>option.id===selectedMetric)?.id??options[0]?.id??'';
 const measured=rows.map(row=>({row,metric:row.metrics.find(metric=>metric.id===metricId)}));
 const counts=measured.reduce((count,{row,metric})=>{
  if(row.state==='done')count[metric?.status??'unavailable']++;
  else if(row.state==='failed')count.failed++;
  return count;
 },{pass:0,fail:0,info:0,unavailable:0,failed:0});
 const ranked=measured.flatMap(({row,metric})=>{
  if(metric?.value==null||!['pass','fail'].includes(metric.status))return [];
  const {low,high}=metricLimits(metric);
  const margin=Math.min(low===null?Infinity:metric.value-low,high===null?Infinity:high-metric.value);
  return Number.isFinite(margin)?[{row,margin,unit:metric.unit}]:[];
 }).sort((a,b)=>a.margin-b.margin);
 const worst=ranked[0];
 const target=report.setup.sweep.target==='temperature'?'温度 / °C':report.setup.sweep.target;
 const showValue=(value:number)=>report.setup.sweep.target==='temperature'?`${Number(value.toPrecision(6))} °C`:fmt(value);
 return <>
  <div className="wb-sweep-toolbar">
   {reportPicker}
   <label>分析<select value={selectedAnalysis} onChange={event=>setAnalysis(event.target.value as SweepRow['analysis'])}>{analyses.map(kind=><option key={kind} value={kind}>{kind.toUpperCase()}</option>)}</select></label>
   <label>扫描指标<select value={metricId} disabled={!options.length} onChange={event=>setMetric(event.target.value)}>
    {!options.length&&<option value="">等待首项测量</option>}{options.map(option=><option value={option.id} key={option.id}>{option.label} · {measureLabels[option.measure]}</option>)}
   </select></label>
   <button onClick={()=>download('workbench-sweep-measurements.csv',sweepReportCsv(report),'text/csv;charset=utf-8')}>导出扫描结果 CSV</button>
  </div>
  <p className="wb-sweep-counts" aria-live="polite">通过 <b>{counts.pass}</b> · 未通过 <b>{counts.fail}</b> · 未设目标 {counts.info} · 指标不可用 {counts.unavailable} · 求解失败 {counts.failed} · 其余 {rows.length-counts.pass-counts.fail-counts.info-counts.unavailable-counts.failed}</p>
  {worst&&<p className="wb-sweep-margin">最小目标裕量 {fmt(worst.margin,worst.unit)}（{showValue(worst.row.value)}） <button onClick={()=>document.getElementById(rowId+worst.row.jobId)?.focus()}>定位最差点</button></p>}
  <div className="wb-sweep-data">
  <SweepTrend rows={measured} target={target} logarithmic={report.setup.sweep.spacing==='log'}/>
  <div className="wb-measure-table" role="region" aria-label="逐点扫描结果" tabIndex={0}>
   <table aria-label="逐点扫描结果"><thead><tr><th scope="col">{target}</th><th scope="col">指标值</th><th scope="col">状态</th><th scope="col">操作</th></tr></thead>
    <tbody>{measured.map(({row,metric})=>{
     const run=runs.find(run=>run.id===row.runId),remote=Boolean(row.runId&&managed?.runIds.includes(row.runId)),label=showValue(row.value);
     return <tr key={row.jobId} id={rowId+row.jobId} tabIndex={-1} data-sweep-job={row.jobId} data-output-status={metric?.status}>
      <th scope="row">{label}</th><td>{metric?fmt(metric.value,metric.unit):'—'}</td>
      <td>{metric?sweepMetricLabels[metric.status]:sweepStatusLabels[row.state]}{(row.error||metric?.status==='unavailable')&&<small>{row.error||metric?.message}</small>}</td>
      <td><div className="wb-sweep-point-actions">{(run||remote)&&<button aria-label={`查看 ${label} 的${row.state==='failed'?'失败日志':'原始波形'}`}
       onClick={()=>run?onInspect(run):onManagedRun(report.id,row.runId!)}>{row.state==='failed'?'看日志':'看波形'}</button>}
       {row.state!=='waiting'&&row.state!=='running'&&<button aria-label={`载入 ${label} 单点`} disabled={busy} onClick={()=>onReplay(report,row)}>载入单点</button>}</div></td>
     </tr>;
    })}</tbody>
   </table>
  </div>
  </div>
 </>;
}

export function WorkbenchSweepResults({reports,selected,onSelect,runs,busy,status,onInspect,onReplay,managed,onManagedRun,actions}:{
 reports:SweepReport[];selected:string;onSelect:(id:string)=>void;runs:WorkbenchRun[];busy:boolean;status:string;
 onInspect:(run:WorkbenchRun)=>void;onReplay:(report:SweepReport,row:SweepRow)=>void;managed?:ManagedBatch;onManagedRun:(batchId:string,runId:string)=>void;actions:ReactNode;
}){
 const report=selected?reports.find(item=>item.id===selected):reports[0];
 return <section aria-label="扫描结果" className="wb-sweep-results">
  <p className="wb-history-status" role="status">{status}</p>
  {!report&&<p>{selected?'正在连接所选批次…':'启用参数扫描并运行分析后，可在这里查看各点指标与历史批次。'} {selected&&reports.length>0&&<button onClick={()=>onSelect('')}>返回最近批次</button>}</p>}
  {report&&<>
   {actions}
   <p><strong>{batchLabels[report.state]} · {report.rows.filter(row=>row.state==='done'||row.state==='failed').length} / {report.rows.length} 项已求解</strong> · {report.courseVersion} / {report.buildId.slice(0,8)}。指标和目标取自启动快照。波形超出近期历史容量后，可载入该点重跑。</p>
   <SweepReportDetail key={report.id} report={report} runs={runs} busy={busy} onInspect={onInspect} onReplay={onReplay} managed={managed} onManagedRun={onManagedRun} reportPicker={<label>扫描批次<select aria-label="扫描批次" value={report.id} onChange={event=>onSelect(event.target.value)}>
    {reports.map(item=><option key={item.id} value={item.id}>{item.setup.name} · {new Date(item.at).toLocaleString('zh-CN')}</option>)}
   </select></label>}/>
  </>}
 </section>;
}
