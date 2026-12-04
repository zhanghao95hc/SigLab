import { useEffect,useId,useMemo,useRef,useState } from 'react';
import { analyzeWaveStatistics,waveStatisticsCsv } from '../waveStatistics';
import type { StatisticsCurve,WaveStatistics } from '../waveStatistics';
import { parseEngineering } from '../schematic';
import { formatMosValue as fmt } from '../schematicMos';
import { download } from '../storage';
import { observeElementWidth } from '../observeElementWidth';
import '../result-statistics.css';

export type { StatisticsCurve } from '../waveStatistics';
type Props={curves:StatisticsCurve[];window?:[number,number];axisUnit?:string};
const percent=(value:number)=>`${(value*100).toFixed(2)}%`;

function Distribution({stats,unit}:{stats:WaveStatistics;unit:string}){
 const [view,setView]=useState<'histogram'|'cdf'>('histogram'),[active,setActive]=useState(0),[cue,setCue]=useState<number|null>(null);
 const container=useRef<HTMLDivElement>(null),[width,setWidth]=useState(700);
 useEffect(()=>observeElementWidth(container.current,setWidth),[]);
 const id=useId(),bins=stats.histogram,cdf=stats.cdf;
 const low=stats.min??0,high=stats.max??1,padding=low===high?Math.max(Math.abs(low)*.05,1e-12):0;
 const xmin=low-padding,xmax=high+padding,span=xmax-xmin;
 const w=Math.max(300,Math.min(1000,width)),l=62,plotWidth=w-l-20;
 const x=(value:number)=>l+(value-xmin)/span*plotWidth,y=(value:number)=>232-value*210;
 const maxProbability=bins.reduce((max,bin)=>Math.max(max,bin.probability),0)||1;
 const selected=bins[Math.min(active,bins.length-1)];
 const cueValue=cue??stats.median??low;
 let left=0,right=cdf.length;while(left<right){const mid=Math.floor((left+right)/2);if(cdf[mid].value<=cueValue)left=mid+1;else right=mid;}
 const cumulative=left?cdf[left-1]:null;
 const displayed=useMemo(()=>cdf.length<=512?cdf:Array.from({length:512},(_,i)=>cdf[Math.round(i*(cdf.length-1)/511)]),[cdf]);
 const cdfPath=displayed.length?'M'+x(xmin)+' '+y(0)+displayed.map(p=>' H'+x(p.value)+' V'+y(p.probability)).join('')+' H'+x(xmax):'';
 function keyboard(event:React.KeyboardEvent<SVGSVGElement>){
  if(event.key!=='ArrowLeft'&&event.key!=='ArrowRight')return;
  event.preventDefault();event.stopPropagation();const direction=event.key==='ArrowRight'?1:-1;
  if(view==='histogram')setActive(value=>Math.max(0,Math.min(bins.length-1,value+direction)));
  else{const step=event.shiftKey?Math.max(1,Math.floor(cdf.length/100)):1;setCue(cdf[Math.max(0,Math.min(cdf.length-1,Math.max(0,left-1)+step*direction))]?.value??null);}
 }
 return <div className="result-distribution">
  <div className="result-distribution-tabs" role="tablist" aria-label="分布显示方式">
   <button id={id+'-hist'} role="tab" aria-selected={view==='histogram'} aria-controls={id+'-plot'} onClick={()=>setView('histogram')}>直方图</button>
   <button id={id+'-cdf'} role="tab" aria-selected={view==='cdf'} aria-controls={id+'-plot'} onClick={()=>setView('cdf')}>累计分布 CDF</button>
  </div>
  <div id={id+'-plot'} role="tabpanel" aria-labelledby={id+(view==='histogram'?'-hist':'-cdf')} className="result-distribution-plot" ref={container}>
   <svg viewBox={`0 0 ${w} 286`} role="img" aria-label={view==='histogram'?'原始样本幅值直方图':'原始样本幅值累计分布'} tabIndex={0} onKeyDown={keyboard}
    onPointerMove={event=>{if(view!=='cdf')return;const box=event.currentTarget.getBoundingClientRect(),at=(event.clientX-box.left)/box.width*w;setCue(xmin+Math.max(0,Math.min(1,(at-l)/plotWidth))*span);}}>
    {[0,.25,.5,.75,1].map(value=><g key={value}><line className="result-stats-grid" x1={l} x2={w-20} y1={y(value)} y2={y(value)}/><text x={l-8} y={y(value)+4} textAnchor="end">{percent(view==='cdf'?value:value*maxProbability)}</text></g>)}
    {[0,.25,.5,.75,1].map(value=><g key={value}><text x={l+value*plotWidth} y="251" textAnchor="middle">{fmt(xmin+value*span,'',4)}</text></g>)}
    {view==='histogram'?bins.map((bin,index)=>{
     const bx=bin.lower===bin.upper?x(bin.lower)-30:x(bin.lower),width=bin.lower===bin.upper?60:Math.max(1,x(bin.upper)-x(bin.lower)-1);
     return <rect key={index} data-statistics-bin={bin.count} x={bx} y={y(bin.probability/maxProbability)} width={width} height={232-y(bin.probability/maxProbability)} className={index===Math.min(active,bins.length-1)?'is-active':''}
      onPointerEnter={()=>setActive(index)} onPointerDown={()=>setActive(index)}><title>{fmt(bin.lower,unit,6)} ～ {fmt(bin.upper,unit,6)} · {bin.count} 点 · {percent(bin.probability)}</title></rect>;
    }):<><path className="result-stats-cdf" d={cdfPath}/><line className="result-stats-cue" x1={x(Math.max(xmin,Math.min(xmax,cueValue)))} x2={x(Math.max(xmin,Math.min(xmax,cueValue)))} y1="22" y2="232"/>{cumulative&&<circle cx={x(Math.max(xmin,Math.min(xmax,cueValue)))} cy={y(cumulative.probability)} r="4"/>}</>}
    <text x={l+plotWidth/2} y="278" textAnchor="middle">幅值{unit?' / '+unit:''}</text><text transform="translate(15 128) rotate(-90)" textAnchor="middle">{view==='cdf'?'累计样本比例':'每箱样本比例'}</text>
   </svg>
   <p className="result-stats-readout" aria-live="polite">{view==='histogram'&&selected?<><b>{fmt(selected.lower,unit,6)} ～ {fmt(selected.upper,unit,6)}</b><span>{selected.count} / {stats.sampleCount} 点 · {percent(selected.probability)}</span></>:<><b>幅值 ≤ {fmt(cueValue,unit,6)}</b><span>{cumulative?.count??0} / {stats.sampleCount} 点 · {percent(cumulative?.probability??0)}</span></>}</p>
   <small>指向图形查看读数；图形聚焦后用左右方向键切换。CDF 图按需抽稀显示，统计和 CSV 保留完整分布。</small>
  </div>
 </div>;
}

export function ResultStatistics({curves,window:externalWindow,axisUnit='s'}:Props){
 const [selected,setSelected]=useState(''),[mode,setMode]=useState<'all'|'window'|'custom'>(externalWindow?'window':'all'),[start,setStart]=useState('0'),[stop,setStop]=useState('1u'),[bins,setBins]=useState(32);
 const curve=curves.find(item=>item.id===selected)??curves[0];
 const from=externalWindow?.[0],to=externalWindow?.[1];
 const analysis=useMemo(()=>{
  if(!curve)return{stats:null,error:''};
  try{
   const range=mode==='all'?undefined:mode==='window'?from===undefined||to===undefined?undefined:[Math.min(from,to),Math.max(from,to)] as [number,number]:[parseEngineering(start),parseEngineering(stop)] as [number,number];
   if(mode==='window'&&!range)throw Error('当前没有外部游标或测量窗口，请先在波形中设置范围');
   return{stats:analyzeWaveStatistics(curve.points,{range,bins}),error:''};
  }catch(error){return{stats:null,error:(error as Error).message};}
 },[curve?.points,mode,from,to,start,stop,bins]);
 const stats=analysis.stats,timeBased=axisUnit==='s';
 const metrics=stats?[['最小值',stats.min],['最大值',stats.max],['样本均值',stats.mean],['总体 σ',stats.standardDeviation],['样本 RMS',stats.rms],['P1',stats.p1],['P50 / 中位数',stats.median],['P99',stats.p99]] as const:[];
 return <section className="result-statistics" aria-label="波形统计与分布">
  <header><h3>波形统计与分布</h3><p>选择当前结果中的实值曲线，统计完整原始数据的幅值与分布。</p></header>
  {!curve?<p className="result-stats-empty">当前没有可统计的曲线。先运行分析，并添加要观察的电压、电流或表达式曲线。</p>:<>
   <div className="result-statistics-controls">
    <label>统计曲线<select aria-label="统计曲线" value={curve.id} onChange={event=>setSelected(event.target.value)}>{curves.map(item=><option key={item.id} value={item.id}>{item.label}{item.unit?' / '+item.unit:''}</option>)}</select></label>
    <label>统计范围<select aria-label="统计范围" value={mode} onChange={event=>setMode(event.target.value as typeof mode)}><option value="all">完整波形</option><option value="window" disabled={!externalWindow}>当前游标 / 测量窗口</option><option value="custom">自定义横轴范围</option></select></label>
    <label>直方图分箱<select aria-label="统计分箱数" value={bins} onChange={event=>setBins(Number(event.target.value))}>{[8,16,32,64,100].map(value=><option key={value} value={value}>{value}</option>)}</select></label>
    {mode==='custom'&&<><label>起点 / {axisUnit}<input aria-label="统计范围起点" value={start} onChange={event=>setStart(event.target.value)} placeholder="例如 10n"/></label><label>终点 / {axisUnit}<input aria-label="统计范围终点" value={stop} onChange={event=>setStop(event.target.value)} placeholder="例如 20n"/></label></>}
   </div>
   {analysis.error&&<p className="notice" role="alert">{analysis.error}</p>}
   {stats&&<>
    <div className="result-stats-meta"><span>{stats.sampleCount.toLocaleString()} 个有效原始点</span><span>{stats.range?fmt(stats.range[0],axisUnit,6)+' ～ '+fmt(stats.range[1],axisUnit,6):'与原始波形无重叠范围'}</span>{stats.missingCount>0&&<span>{stats.missingCount} 个缺失或未定义点</span>}</div>
    <div className="result-stats-metrics">{metrics.map(([label,value])=><div key={label} data-statistic={label} data-value={value??undefined}><span>{label}</span><strong>{fmt(value,curve.unit,6)}</strong></div>)}</div>
    <p className="result-stats-note">样本统计对每个原始点等权，百分位采用排序后的线性插值。自适应 TRAN 的采样密度会影响这组统计；时间均值与 RMS 请看下方积分结果。</p>
    {stats.sampleCount>0?<Distribution key={curve.id+'|'+mode+'|'+start+'|'+stop+'|'+String(from)+'|'+String(to)+'|'+bins} stats={stats} unit={curve.unit}/>:<p className="result-stats-empty">此范围内没有有效原始样本点。若窗口位于两个有效点之间，仍可查看下方的区间积分结果。</p>}
    <details className="result-weighted-statistics"><summary>{timeBased?'时间加权':'横轴区间加权'}均值、RMS 与覆盖率</summary>
     <div className="result-stats-metrics"><div><span>{timeBased?'时间':'横轴'}均值</span><strong>{fmt(stats.weightedMean,curve.unit,6)}</strong></div><div><span>{timeBased?'时间':'横轴'} RMS</span><strong>{fmt(stats.weightedRms,curve.unit,6)}</strong></div><div><span>{timeBased?'时间':'横轴'} σ</span><strong>{fmt(stats.weightedStandardDeviation,curve.unit,6)}</strong></div><div><span>有效区间覆盖率</span><strong>{stats.coverage===null?'—':percent(stats.coverage)}</strong></div></div>
     <p>{stats.weightingMessage}</p>{!timeBased&&<p>此横轴不是时间；数值表示按横轴区间长度平均，不能解释为时域 RMS 或带内噪声积分。</p>}
    </details>
    {stats.invalidXCount>0&&<p className="notice">原始数据含 {stats.invalidXCount} 个无效横轴点，已排除，并在这些点处中断积分。</p>}
    <button disabled={!stats.sampleCount&&!stats.coveredSpan} onClick={event=>download('wave-statistics.csv',waveStatisticsCsv(stats,{label:curve.label,unit:curve.unit,axisUnit}),'text/csv;charset=utf-8',event.currentTarget.ownerDocument)}>导出统计与完整分布 CSV</button>
   </>}
  </>}
  <p className="result-stats-note">这里是单次波形的幅值分布，不表示独立芯片样本的蒙特卡洛良率。芯片失配、PVT 和通过率应查看相应批次统计。</p>
 </section>;
}
