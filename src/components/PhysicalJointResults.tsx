import { useMemo,useState } from 'react';
import { physicalJointConditions } from '../pvtMismatch';
import type { PvtReport,PvtRow } from '../workbenchPvt';
import { pvtMetrics } from '../workbenchPvt';
import { formatMosValue as fmt } from '../schematicMos';
import '../physical-samples.css';

const pct=(v:number|null)=>v===null?'—':(v*100).toFixed(1)+'%';
const verdict={pass:'全部通过',fail:'未通过',unknown:'未知',pending:'待完成',unscored:'需设置各台限值'};
const name=(r:PvtReport,i:number)=>{const c=r.conditions[i];return c.corner+' · '+c.voltage+' V · '+c.temperature+' °C';};
export function PhysicalJointResults({report,inspect}:{report:PvtReport;inspect:(row:PvtRow,metric?:string)=>void}){
 const groups=useMemo(()=>physicalJointConditions(report),[report]);
 const [condition,setCondition]=useState(0),[xBench,setXBench]=useState(0),[yBench,setYBench]=useState(Math.min(1,report.tests.length-1)),[sample,setSample]=useState<number|null>(null);
 if(!groups.length)return null;
 const group=groups[condition]??groups[0],chosen=group.samples.find(s=>s.sample===sample);
 const units=report.tests.map((test,bench)=>pvtMetrics[test.kind].unit||report.rows.find(row=>row.bench===bench&&row.unit)?.unit||'SI');
 const worst=groups.filter(g=>g.complete&&g.rate!==null&&g.worst).sort((a,b)=>a.rate!-b.rate!||(a.worst!.margin??Infinity)-(b.worst!.margin??Infinity)||a.condition-b.condition)[0];
 const points=group.samples.flatMap(s=>{const a=s.rows[xBench],b=s.rows[yBench];return a?.state==='done'&&b?.state==='done'&&Number.isFinite(a.value)&&Number.isFinite(b.value)?[{sample:s.sample,x:a.value!,y:b.value!,verdict:s.verdict}]:[];});
 const xs=points.map(p=>p.x),ys=points.map(p=>p.y),loX=Math.min(...xs),hiX=Math.max(...xs),loY=Math.min(...ys),hiY=Math.max(...ys);
 const x=(v:number)=>70+(hiX===loX?.5:(v-loX)/(hiX-loX))*420,y=(v:number)=>220-(hiY===loY?.5:(v-loY)/(hiY-loY))*175;
 const open=(index:number,which?:number)=>{setCondition(index);setSample(which??groups[index].worst?.sample??1);};
 return <section className="physical-joint-results" aria-label="同物理样本联合验收"><h4>同物理样本 · 联合通过率与相关性</h4>
  <p>{report.physicalSamples!.name} · 种子 {report.sampling!.seed}。每个样本需同时满足所有测试台的限值。求解失败或缺少有效测量计入未知，未完成样本等待补跑；存在未知时隐藏置信区间。</p>
  {!groups.every(g=>g.scored)&&<p>请为每个测试台的主指标或表达式至少设置一项限值，运行新的矩阵后即可计算联合通过率。</p>}
  {worst&&<button className="batch-worst" onClick={()=>{open(worst.condition,worst.worst!.sample);if(worst.worst!.witness)inspect(worst.worst!.witness,worst.worst!.witnessMetric);}}>查看联合最差条件 · {name(report,worst.condition)} · {worst.pass}/{worst.attempted}（{pct(worst.rate)}）</button>}
  <div className="pvt-table"><table aria-label="物理样本联合通过率"><thead><tr><th>条件</th><th>已尝试 / 计划</th><th>联合通过 / 未过 / 未知</th><th>联合通过率</th><th>95% Wilson 区间</th></tr></thead><tbody>
   {groups.map(g=><tr key={g.condition} aria-selected={group.condition===g.condition} data-physical-condition={g.condition}><th><button onClick={()=>open(g.condition)}>{name(report,g.condition)}</button></th><td>{g.attempted} / {g.planned}</td><td>{g.pass} / {g.fail} / {g.unknown}</td><td>{pct(g.rate)}</td><td>{g.interval?g.interval.map(pct).join(' ～ '):'—'}</td></tr>)}
  </tbody></table></div>
  <div className="pvt-fields"><label>关联条件<select aria-label="物理样本关联条件" value={group.condition} onChange={e=>open(Number(e.target.value))}>{report.conditions.map((_,i)=><option key={i} value={i}>{name(report,i)}</option>)}</select></label>
   {([['横轴测试台',xBench,setXBench],['纵轴测试台',yBench,setYBench]] as const).map(([label,value,set])=><label key={label}>{label}<select aria-label={label} value={value} onChange={e=>set(Number(e.target.value))}>{report.tests.map((t,i)=><option key={i} value={i}>{t.name}</option>)}</select></label>)}
  </div>
  {points.length>0&&<div className="plot-wrap"><svg role="img" aria-label="同样本指标相关散点" viewBox="0 0 550 285"><path d="M70 30V220H510" fill="none" stroke="#668087"/>
   <text x="290" y="278" textAnchor="middle">{report.tests[xBench].name} / {units[xBench]}</text><text transform="translate(16 125) rotate(-90)" textAnchor="middle">{report.tests[yBench].name} / {units[yBench]}</text>
   {[loX,hiX].map((v,i)=><text key={'x'+i} x={i?490:70} y="244" textAnchor="middle">{fmt(v,'',4)}</text>)}{[loY,hiY].map((v,i)=><text key={'y'+i} x="63" y={(i?45:220)+4} textAnchor="end">{fmt(v,'',4)}</text>)}
   {points.map(p=><circle key={p.sample} role="button" tabIndex={0} aria-label={'查看物理样本 '+p.sample} data-physical-sample={p.sample} cx={x(p.x)} cy={y(p.y)} r={p.sample===sample?7:5} fill={p.verdict==='fail'?'#f0b16d':p.verdict==='pass'?'#6de0c8':'#b8a4d7'} stroke={p.sample===sample?'white':'none'} onClick={()=>setSample(p.sample)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setSample(p.sample);}}}><title>样本 #{p.sample} · {verdict[p.verdict]} · {p.x}, {p.y}</title></circle>)}
  </svg></div>}
  <label>同编号样本<select aria-label="联合结果样本" value={sample??''} onChange={e=>setSample(Number(e.target.value))}><option value="" disabled>选择样本</option>{group.samples.map(s=><option key={s.sample} value={s.sample}>#{s.sample} · {verdict[s.verdict]}</option>)}</select></label>
  {chosen&&<div className="pvt-table"><table aria-label="同样本多测试台结果"><thead><tr><th>测试台</th><th>同样本 #{chosen.sample} 的主指标</th><th>原始记录</th></tr></thead><tbody>{report.tests.map((test,i)=>{const row=chosen.rows[i];return <tr key={i}><th>{test.name}</th><td>{row?.value===undefined?row?.error??row?.state??'等待':fmt(row.value,row.unit??pvtMetrics[test.kind].unit,6)}</td><td><button disabled={!row?.runId} onClick={()=>row&&inspect(row)}>查看此样本的波形与窗口</button></td></tr>;})}</tbody></table></div>}
  <small>散点中的每个点表示同一个物理样本的两项实测指标。最差样本按失败状态及最小归一化规格裕量定位。按结果筛选条件和追加样本会改变整体置信水平。</small>
 </section>;
}
