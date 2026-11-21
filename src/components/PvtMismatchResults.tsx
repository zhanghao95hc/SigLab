import { useEffect,useMemo,useRef,useState,type ReactNode } from 'react';
import type { PvtReport,PvtRow,SampleTarget } from '../workbenchPvt';
import { pvtMetrics } from '../workbenchPvt';
import { conditionMeasurements,conditionStatistics,lowestYieldCondition,primaryMetric,type PvtArtifact } from '../pvtMismatch';
import { formatMosValue as fmt } from '../schematicMos';
import { BatchMeasurementEvidence } from './BatchCalculationResults';
import { PvtRoundHistory, PvtAppendControls } from './PvtSamplingRounds';

type Props={report:PvtReport;canAppend:boolean;append:(targets:SampleTarget[])=>Promise<unknown>;read:(id:string)=>Promise<PvtArtifact>;primary:(run:PvtArtifact,row:PvtRow,close:()=>void)=>ReactNode};
const pct=(r:number|null)=>r===null?'—':(100*r).toFixed(1)+'%';
const stateNames={waiting:'等待',running:'运行中',done:'完成',invalid:'不可测',failed:'求解失败',interrupted:'中断',stopped:'停止'};
const verdicts={pass:'通过',fail:'未通过',info:'未设限值',unavailable:'不可测'};
function conditionName(report:PvtReport,index:number){const c=report.conditions[index];return c.corner+' · '+c.voltage+' V · '+c.temperature+' °C';}

function MetricResults({report,bench,metric,read,primary,canAppend,append,picked,setPicked}:Props&{bench:number;metric:string;picked:number[];setPicked:(ids:number[])=>void}){
 const test=report.tests[bench],def=test.calculations?.find(d=>d.id===metric);
 const goal=def??test.limits??test.configured?.output;
 const groups=useMemo(()=>conditionStatistics(report,bench,metric),[report,bench,metric]);
 const worst=lowestYieldCondition(groups);
 const unit=groups.flatMap(g=>g.rows).map(r=>conditionMeasurements(r,test,metric)?.unit).find(Boolean)??'';
 const extents=groups.flatMap(g=>g.stats?[g.stats.min,g.stats.max]:[]);
 const low=Math.min(...extents),high=Math.max(...extents);
 const x=(v:number)=>high===low?50:3+94*(v-low)/(high-low);
 const [selected,setSelected]=useState<number|null>(null),[sample,setSample]=useState<number|null>(null),[run,setRun]=useState<PvtArtifact|null>(null),[notice,setNotice]=useState('');
 const seq=useRef(0),details=useRef<HTMLElement>(null);
 useEffect(()=>()=>{seq.current++;},[]);
 const group=selected===null?null:groups[selected];
 const row=group?.rows.find(r=>r.sample===sample),measured=row&&conditionMeasurements(row,test,metric);
 async function open(index:number,pick?:PvtRow){
  const request=++seq.current;
  const g=groups[index],r=pick??g.worst??g.rows.find(v=>v.runId&&conditionMeasurements(v,test,metric)?.value!=null)??g.rows.find(v=>v.runId);
  setSelected(index);setSample(r?.sample??null);setRun(null);setNotice('');
  requestAnimationFrame(()=>details.current?.scrollIntoView({block:'start'}));
  if(!r?.runId)return;
  setNotice('正在读取样本原始记录…');
  try{const record=await read(r.runId);if(request!==seq.current)return;
   if(record.id!==r.runId||record.draw&&record.draw.sample!==r.sample)throw Error('样本与运行记录不匹配');
   setRun(record);setNotice('');
  }catch(e){if(request===seq.current)setNotice((e as Error).message);}
 }
 return <><p><code>{def?.formula??test.configured?.output.label??pvtMetrics[test.kind].name}</code> · 下限 {goal?.lower||'不限'} / 上限 {goal?.upper||'不限'} {unit}</p>
 <p>通过率 = 通过数 / 已尝试数。求解失败和缺少测量的样本计入未知；等待与中断样本待补跑。最差条件按已完成且有可判定样本的条件通过率排序，同率时取最小裕量。分位区间使用有效样本和统一量程；Wilson 区间仅对无未知样本的条件显示。</p>
 {worst?<button className="batch-worst" onClick={()=>void open(worst.condition,worst.worst)}>查看最差条件 · {conditionName(report,worst.condition)} · {worst.pass}/{worst.attempted}（{pct(worst.rate)}）</button>:<small>{goal?.lower||goal?.upper?'完成一个含有效测量的条件后显示最差条件。':'设置限值后可比较通过率，当前可以比较实测分布。'}</small>}
 <PvtAppendControls report={report} picked={picked} setPicked={setPicked} worst={worst?.condition} enabled={canAppend} append={append}/>
 <div className="pvt-table"><table aria-label="失配条件通过率与分布"><thead><tr><th>条件</th><th>已尝试 / 计划</th><th>通过 / 未过 / 未知</th><th>指标通过率</th><th>本测试台全部限值通过</th><th>95% Wilson 区间</th><th>P5 / 中位数 / P95 · {unit}</th></tr></thead><tbody>
 {groups.map(g=><tr key={g.condition} data-mismatch-condition={g.condition} aria-selected={selected===g.condition}><td><input type="checkbox" aria-label={'追加条件 '+conditionName(report,g.condition)} checked={picked.includes(g.condition)} onChange={e=>setPicked(e.target.checked?[...picked,g.condition]:picked.filter(i=>i!==g.condition))}/> <button onClick={()=>void open(g.condition)}>{conditionName(report,g.condition)}</button></td><td>{g.attempted} / {g.planned}</td><td>{g.pass} / {g.fail} / {g.unknown}</td><td>{pct(g.rate)}</td><td>{g.hasGates?g.allPass+" / "+g.attempted:"—"}{g.allUnknown>0&&<small>未知 {g.allUnknown}</small>}</td><td>{g.interval?g.interval.map(pct).join(' ～ '):'—'}</td><td>{g.stats?<><svg width="140" height="13" viewBox="0 0 100 13" role="img" aria-label="共同量程下的 P5 至 P95"><line x1="3" x2="97" y1="6" y2="6" stroke="#42565c"/><line x1={x(g.stats.p05)} x2={x(g.stats.p95)} y1="6" y2="6" stroke="#69c5c0" strokeWidth="4"/><circle cx={x(g.stats.median)} cy="6" r="3.5" fill="#eab86d"/></svg><small>{[g.stats.p05,g.stats.median,g.stats.p95].map(v=>fmt(v,unit,4)).join(' / ')}</small></>:'—'}</td></tr>)}
 </tbody></table></div>
 {group&&<section ref={details} className="pvt-evidence" aria-label="条件失配样本" data-selected-condition={group.condition}><h4>{conditionName(report,group.condition)} · {test.name}</h4>
 <p>种子 {report.sampling!.seed} · 有效测量 {group.stats?.n??0} · 均值 {fmt(group.stats?.mean??null,unit)} · 样本标准差 {fmt(group.stats?.std??null,unit)}</p>
 <label>查看样本 <select value={sample??''} onChange={e=>{const r=group.rows.find(r=>r.sample===Number(e.target.value));if(r)void open(group.condition,r);}}><option value="" disabled>等待样本</option>{group.rows.map(r=>{
 const m=conditionMeasurements(r,test,metric);
 return <option key={r.sample} value={r.sample} disabled={!r.runId}>#{r.sample} · {m?.value!=null?fmt(m.value,m.unit)+' · '+verdicts[m.status]:r.error??m?.message??stateNames[r.state]}</option>;
 })}</select></label>
 {notice&&<p role="status">{notice}</p>}
 {run&&row&&<>{def&&measured&&run.result?<BatchMeasurementEvidence key={run.id} run={run} d={def} point={{label:'样本 #'+sample,metric:measured,runId:run.id,state:row.state,verdict:measured.status}}/>:primary(run,row,()=>setRun(null))}
 {row.error&&<p>{row.error}</p>}{measured?.status==='unavailable'&&<p>{measured.message}</p>}
 {run.draw&&<details><summary>样本 #{run.draw.sample} 的实际器件参数</summary><div className="pvt-table"><table><thead><tr><th>实例 / 参数</th><th>工艺角标称值</th><th>失配后</th></tr></thead><tbody>{run.draw.parameters.map(v=><tr key={v.key}><td>{v.key}</td><td>{fmt(v.nominal,v.unit,7)}</td><td>{fmt(v.value,v.unit,7)}</td></tr>)}</tbody></table></div></details>}</>}
 <PvtRoundHistory key={group.condition} report={report} rows={group.rows} condition={group.condition} bench={bench} metric={metric} unit={unit} label={def?.name??test.name}/>
 </section>}</>;
}

export function PvtMismatchResults(p:Props){
 const [bench,setBench]=useState(0),[choice,setChoice]=useState('');
 const [picked,setPicked]=useState<number[]>([]);
 const test=p.report.tests[bench],defs=test.calculations??[];
 const metric=choice===primaryMetric||defs.some(d=>d.id===choice)?choice:defs[0]?.id??primaryMetric;
 return <section aria-label="各条件失配对比"><h4>各条件通过率与分布</h4><div className="pvt-fields"><label>比较测试台<select value={bench} onChange={e=>{setBench(Number(e.target.value));setChoice('');}}>{p.report.tests.map((t,i)=><option key={i} value={i}>{t.name}</option>)}</select></label>
 <label>比较指标<select value={metric} onChange={e=>setChoice(e.target.value)}>{defs.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}<option value={primaryMetric}>主指标 · {test.configured?.output.label??pvtMetrics[test.kind].name}</option></select></label></div>
 <MetricResults key={bench+'/'+metric} {...p} bench={bench} metric={metric} picked={picked} setPicked={setPicked}/></section>;
}

