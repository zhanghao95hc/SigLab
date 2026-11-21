import {useMemo,useState} from 'react';
import type {PvtReport,PvtRow,SampleTarget} from '../workbenchPvt';
import {conditionMeasurements,conditionSampleCounts,maxMismatchJobs,summarizeCondition} from '../pvtMismatch';
import {formatMosValue as fmt} from '../schematicMos';
import {DistributionPlots} from './MonteDistribution';

type AppendProps={
 report:PvtReport;picked:number[];setPicked:(ids:number[])=>void;worst?:number;enabled:boolean;
 append:(targets:SampleTarget[])=>Promise<unknown>;
};
function conditionName(r:PvtReport,i:number){
 const c=r.conditions[i];return c.corner+' · '+c.voltage+' V · '+c.temperature+' °C';
}
export function PvtAppendControls({report,picked,setPicked,worst,enabled,append}:AppendProps){
 const [count,setCount]=useState('12'),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const n=Number(count),counts=conditionSampleCounts(report);
 const jobs=picked.length*n*report.tests.length;
 const valid=Number.isInteger(n)&&n>=1&&picked.every(i=>counts[i]+n<=1000)&&report.rows.length+jobs<=maxMismatchJobs;
 async function submit(){
  if(!enabled||busy||!valid||!picked.length)return;
  setBusy(true);setMessage('');
  try{
   await append(picked.map(condition=>({condition,through:counts[condition]+n})));
   setMessage('已提交 '+picked.length+' 个条件的追加请求。');
  }catch(e){setMessage((e as Error).message);}
  finally{setBusy(false);}
 }
 return <fieldset className="pvt-append"><legend>按条件追加样本</legend>
  <div className="pvt-fields"><button disabled={!enabled||worst===undefined||picked.includes(worst)} onClick={()=>{if(worst!==undefined)setPicked([...picked,worst]);}}>勾选当前指标的最差条件</button>
   <label>每个选中条件增加<input type="number" min="1" max="1000" value={count} onChange={e=>setCount(e.target.value)}/></label>
   <button className="sch-run" disabled={!enabled||busy||!picked.length||!valid} onClick={()=>void submit()}>追加所选条件</button>
   {!!picked.length&&<button onClick={()=>setPicked([])}>清空勾选</button>}</div>
  {picked.length?<><p>{picked.map(i=>conditionName(report,i)+'（已有 '+counts[i]+(valid?'，追加 #'+(counts[i]+1)+'–'+(counts[i]+n):'')+'）').join('；')}</p>
   <small>{valid?report.tests.length+' 个测试台共新增 '+jobs+' 次求解，沿用种子 '+report.sampling!.seed+'。':'请输入正整数，每条件累计最多 1000 个样本，每批最多 '+maxMismatchJobs+' 次求解。'}</small></>:<small>在下表勾选条件，也可以切换指标，分别勾选其最差条件。每个选中条件的所有测试台都会加跑。</small>}
  {!enabled&&<small>本批已有样本全部结束后即可追加。中断的样本可以先补跑。</small>}
  {message&&<p role="status">{message}</p>}
 </fieldset>;
}

const percent=(value:number|null)=>value===null?'—':(value*100).toFixed(1)+'%';
type HistoryProps={report:PvtReport;rows:PvtRow[];condition:number;bench:number;metric:string;unit:string;label:string};
export function PvtRoundHistory({report,rows,condition,bench,metric,unit,label}:HistoryProps){
 const stages=useMemo(()=>{
  const ends=[report.sampling!.count];
  for(const round of report.rounds??[]){
   const target=round.targets.find(t=>t.condition===condition);
   if(target)ends.push(target.through);
  }
  return ends;
 },[report.sampling,report.rounds,condition]);
 const [choice,setChoice]=useState(0),[pageBack,setPageBack]=useState(0);
 const through=choice||stages.at(-1)!;
 const test=report.tests[bench];
 const end=Math.max(1,stages.length-pageBack*6),start=Math.max(0,end-6);
 const summaries=useMemo(()=>stages.slice(start,end).map((n,i)=>({
  n,index:start+i,summary:summarizeCondition(rows.filter(r=>r.sample!<=n),condition,test,metric)
 })),[rows,condition,test,metric,stages,start,end]);
 const measurements=useMemo(()=>rows.flatMap(r=>{
  const m=conditionMeasurements(r,test,metric);
  return m?.value==null?[]:[{sample:r.sample!,value:m.value}];
 }),[rows,test,metric]);
 const values=measurements.filter(m=>m.sample<=through).map(m=>m.value);
 const baseline=through>stages[0]?measurements.filter(m=>m.sample<=stages[0]).map(m=>m.value):undefined;
 return <section className="pvt-history" aria-label="样本数与统计变化"><h4>样本数与统计变化</h4>
  <p>各轮按该条件的累计样本编号统计。95% Wilson 区间用于固定样本数下的单条件估计。根据初筛结果选点、反复追加时，整体置信水平会变化。</p>
  <div className="pvt-table"><table aria-label="各轮累计统计"><thead><tr><th>轮次</th><th>已尝试 / 计划</th><th>通过 / 未知</th><th>通过率</th><th>95% Wilson 区间</th><th>P5 / 中位数 / P95 · {unit}</th></tr></thead>
  <tbody>{summaries.map(({n,index,summary:s})=><tr key={n} data-through={n}><td>{index?'追加 '+index:'初筛'}</td><td>{s.attempted} / {n}</td><td>{s.pass} / {s.unknown}</td><td>{percent(s.rate)}</td><td>{s.interval?s.interval.map(percent).join(' ～ '):'—'}</td><td>{s.stats?[s.stats.p05,s.stats.median,s.stats.p95].map(v=>fmt(v,unit,5)).join(' / '):'—'}</td></tr>)}</tbody></table></div>
  {stages.length>6&&<div className="button-row"><button disabled={start===0} onClick={()=>setPageBack(pageBack+1)}>更早轮次</button><button disabled={pageBack===0} onClick={()=>setPageBack(pageBack-1)}>更近轮次</button></div>}
  <label>查看累计分布 <select value={choice} onChange={e=>setChoice(Number(e.target.value))}><option value={0}>最新 · 至 #{stages.at(-1)}</option>{stages.map((n,i)=><option key={n} value={n}>{i?'追加 '+i:'初筛'} · #1–{n}</option>)}</select></label>
  <DistributionPlots values={values} baseline={baseline} label={label} unit={unit}/>
 </section>;
}
