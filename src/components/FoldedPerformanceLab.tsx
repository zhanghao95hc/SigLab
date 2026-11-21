import { useEffect, useMemo, useState } from 'react';
import type { Params } from '../models';
import type { SpiceConnection } from '../spiceConnection';
import { defaultPerformanceConfig, validatePerformanceConfig, crossingFrequency, performanceBenchPlan } from '../foldedPerformance';
import type { AcPerformanceRow, FoldedPerformanceResult, PerformanceConfig, PerformanceMode } from '../foldedPerformance';
import { useSessionState, useStoredSessionState } from '../useSessionState';
import { courseHref } from '../coursePages';
import { RetainedDetails } from './RetainedDetails';
import { postSimulation, SimulationRequestError } from '../simulationRequest';
import { formatMosValue as fmt } from '../schematicMos';
import { download } from '../storage';
import { PerformancePlot as Plot } from './PerformancePlot';
import { LinkedPlots } from './LinkedPlots';
import { NoiseResults } from './NoiseResults';
import { SpiceLog } from './SpiceLog';
import { SpiceConnectionNotice } from './SpiceConnectionNotice';
import { PerformanceBenchPanel } from './PerformanceBenchPanel';
import { FoldedOffsetMonteLab } from './FoldedOffsetMonteLab';
import '../performance.css';
const modes:{id:PerformanceMode;title:string;description:string}[]=[
 {id:'ac',title:'增益 / CMRR / PSRR',description:'同一偏置运行四个独立 AC：差模、共模、VDD、VSS。输出端口、输入参考和抑制比口径分别标明。'},
 {id:'offset',title:'DC 输入失调',description:'保持输入共模，扫描 VOS=VIP−VIN；以 OUTP−OUTN 的唯一零点定义外加补偿失调。'},
 {id:'noise',title:'NOISE 噪声与预算',description:'实际 ngspice NOISE，差分输出、VOS 输入参考。包括电阻与 MOS 热噪声，可显式加入教学 1/f 项。'},
 {id:'transient',title:'闭环阶跃与建立',description:'四只 1 MΩ 电阻交叉负反馈，信号增益约 +1、噪声增益约 2；再求阶跃后的 DC 目标，用其评估 0.1% 建立。'},
 {id:'icmr',title:'输入共模范围',description:'0.60～2.40 V 的 13 个真实工作点；每点再做 1 Hz 小信号，逐点核对全部器件饱和及相对参考增益 −3 dB。'},
];
function acSeries(rows:AcPerformanceRow[],key:keyof AcPerformanceRow,label:string,color:string){
 const groups:{label:string;color:string;points:{x:number;y:number}[]}[]=[];let current:{x:number;y:number}[]=[];
 const flush=()=>{if(current.length){groups.push({label:label+(groups.length?' · 区段 '+(groups.length+1):''),color,points:current});current=[];}};
 for(const row of rows){const y=row[key];if(y===null)flush();else current.push({x:Math.log10(row.frequency),y});}flush();return groups;
}
export default function FoldedPerformanceLab({params,connection,mode:modeId,monte}:{params:Params;connection:SpiceConnection;mode:PerformanceMode;monte:boolean}){
 const [storedConfig,setConfig]=useStoredSessionState('performance-config','folded-performance-config-v1',defaultPerformanceConfig,validatePerformanceConfig);
 const config=useMemo(()=>({...storedConfig,mode:modeId}),[storedConfig,modeId]);
 const [result,setResult]=useSessionState<FoldedPerformanceResult|null>('performance-result:'+modeId,null);
 const [busy,setBusy]=useSessionState('performance-busy:'+modeId,false),[error,setError]=useSessionState('performance-error:'+modeId,'');
 const [failureLog,setFailureLog]=useSessionState<string|null>('performance-failure:'+modeId,null),[at,setAt]=useSessionState('performance-at:'+modeId,'');
 const [bench,setBench]=useSessionState('performance-bench:'+modeId,''),[snapshotOpen,setSnapshotOpen]=useState(false);
 const [pendingBench,setPendingBench]=useSessionState<string|null>('performance-pending-bench',null),[preview,setPreview]=useSessionState('performance-preview:'+modeId,'');
 useEffect(()=>{
  if(!pendingBench)return;
  if(pendingBench!=='offset-mc')setPreview(pendingBench);
  setPendingBench(null);
 },[pendingBench,setPendingBench,setPreview]);
 const plan=useMemo(()=>{try{return{items:performanceBenchPlan(params,config),error:''};}catch(e){return{items:[],error:(e as Error).message};}},[params,config]);
 const selectedPreview=plan.items.find(b=>b.id===preview)??plan.items[0],selectedResult=result?.benches.find(b=>b.id===bench)??result?.benches[0];
 const mode=modes.find(m=>m.id===config.mode)!,stale=result!==null&&(JSON.stringify(result.params)!==JSON.stringify(params)||JSON.stringify(result.config)!==JSON.stringify(config));
 const update=(patch:Partial<PerformanceConfig>)=>setConfig(v=>({...v,...patch,mode:modeId}));
 async function run(){if(busy)return;setBusy(true);setError('');setFailureLog(null);setAt(new Date().toISOString());try{const locked=validatePerformanceConfig(config),r=await postSimulation<FoldedPerformanceResult>('/api/folded-performance',{params:structuredClone(params),config:locked});setResult(r);setBench(selectedPreview?.id??'');}catch(e){setError((e as Error).message);setFailureLog(e instanceof SimulationRequestError?e.log:(e as Error).message);}finally{setBusy(false);}}
 const field=(key:keyof Omit<PerformanceConfig,'version'|'mode'>,label:string,step?:number)=><label key={key}>{label}<input aria-label={`性能测试 ${key}`} type="number" step={step??'any'} value={config[key]} disabled={busy} onChange={e=>update({[key]:Number(e.target.value)})}/></label>;
 const dc=result?.dc,ac=result?.ac,low=ac?.[0],band=ac&&low?.gainDb!==null&&low?.gainDb!==undefined?crossingFrequency(ac,'gainDb',low.gainDb-3):null,unity=ac?crossingFrequency(ac,'gainDb',0):null;
 const conditions=<>{field('mismatchPct','M2 宽度相对不对称 / %',.1)}{field('vtoOffsetMv','M1 阈值受控偏差 / mV',.1)}{field('temperatureC','实际 TEMP / °C',1)}</>;
 if(monte)return <section className="panel folded-performance" aria-label="全差分运放失调统计测试台">
  <p>以 11 管 OTA 与 5 管 MOS CMFB 为基准，沿用 DC 输入失调的接线与偏置。这里设定批次基线。</p>
  <div className="perf-form">{conditions}</div>
  <div className="button-row"><button onClick={()=>update({mismatchPct:0,vtoOffsetMv:0})}>理想匹配基线</button><a href={courseHref('folded','lab','performance-offset')}>对照单次 DC 输入失调</a></div>
  <SpiceConnectionNotice connection={connection}/>
  {plan.error&&<p className="notice">{plan.error}</p>}
  <FoldedOffsetMonteLab bench={plan.items[0]} conditions={config} ready={connection.status==='ready'}/>
  {selectedPreview&&<RetainedDetails stateKey="offset-mc-fixture"><summary>查看失调统计使用的测试接线</summary>{open=>open&&<PerformanceBenchPanel bench={selectedPreview}/>}</RetainedDetails>}
 </section>;
 return <section id="folded-performance-lab" tabIndex={-1} className="panel folded-performance" aria-label="全差分运放性能测试台">
 <p className="sch-eyebrow">COURSE 05 / REAL MOS MEASUREMENTS</p>
 <h3>{mode.title} · 测试接线与测量</h3><p>{mode.description}</p>
 <p className="perf-note">11 管 folded-cascode 核心＋5 管 MOS CMFB。NMOS KP=200 μA/V²、PMOS KP=90 μA/V²、λ=0.04 V⁻¹、γ=0.4。VBT、VBP、VBPC、VBNC、VBN0 和 VCMref 是相对实验地的理想偏压。PSRR 对应这一测试夹具的供电路径。</p>
 <div className="perf-form">{conditions}{(['ac','noise'].includes(config.mode))&&<>{field('fStart','扫频起点 / Hz')}{field('fStop','扫频终点 / Hz')}{field('points','每十倍频点数',1)}</>}{config.mode==='noise'&&<>{field('kfN','NMOS 教学 KF')}{field('kfP','PMOS 教学 KF')}</>}{config.mode==='transient'&&field('stepMv','差分输入阶跃 / mV（可负）',1)}</div>
 <div className="button-row"><button disabled={busy} onClick={()=>update({mismatchPct:0,vtoOffsetMv:0})}>理想匹配基线</button><button disabled={busy} onClick={()=>update({mismatchPct:1,vtoOffsetMv:0})}>加入 1% 宽度不对称</button>{config.mode==='noise'&&<button disabled={busy} onClick={()=>update({kfN:1e-25,kfP:1e-25})}>加入教学 1/f 噪声</button>}{config.mode==='offset'&&<button disabled={busy} onClick={()=>update({mismatchPct:0,vtoOffsetMv:5})}>核对 +5 mV 阈值失调</button>}</div>
 <div className="perf-fixture-selector"><h3>运行前先看测试电路</h3>
 {plan.items.length>1&&<label>预览本次接线<select aria-label="运行前测试接线" value={selectedPreview?.id} onChange={e=>setPreview(e.target.value)}>{plan.items.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>}
 <p className="perf-wave-note">此图和网表随当前测试参数更新。选择只切换预览；运行时会完成该模式所需的全部轮次。</p>
 {selectedPreview&&<PerformanceBenchPanel key={selectedPreview.id} bench={selectedPreview}/>}
 {plan.error&&<p className="notice">{plan.error}</p>}
 </div>
 <div className="button-row"><button className="primary" disabled={busy||connection.status!=='ready'} onClick={()=>void run()}>{busy?'性能测试中…':'运行性能测试'}</button>{config.mode==='offset'&&<a href={courseHref('folded','lab','offset-mc')}>打开失调蒙特卡洛</a>}<a href="#workbench">打开电路工作台</a></div><SpiceConnectionNotice connection={connection}/>
 {error&&<p className="error-message" role="alert">{error}；上次成功结果仍保留，不能当作本次运行。</p>}{stale&&<p className="notice" role="status">测试条件已变化；以下是上次 {modes.find(m=>m.id===result!.config.mode)?.title} 的冻结结果，请重跑后比较。</p>}
 {result&&dc&&<div className="perf-real-results" data-performance-result={result.config.mode}><div className="perf-results-header"><strong>真实 ngspice · {modes.find(m=>m.id===result.config.mode)?.title}</strong><span>{new Date(result.at).toLocaleString('zh-CN')} · TEMP={result.config.temperatureC} °C · {result.circuit.mosOperatingPoints.length} MOS</span></div>
 <div className="perf-metric-cards"><div><small>输出 DC 共模 / 参考</small><strong>{fmt(dc.outputCommon,'V')} / {fmt(result.params.cmref,'V')}</strong></div><div><small>输出 DC 差分</small><strong>{fmt(dc.outputDiff,'V')}</strong></div><div><small>VDD 静态供电电流</small><strong>{fmt(dc.supplyCurrent,'A')}</strong></div><div><small>VDD 静态供电功耗</small><strong>{fmt(dc.supplyPower,'W')}</strong></div></div>
 <p className="perf-wave-note">IQ / 功耗只统计 VDD 端，未把理想偏置／参考源提供的能量合并为整机功耗。受控宽度不对称和 VTO 偏差不是随机工艺分布。</p>{dc.nonSaturated.length>0&&<p role="alert" className="notice">当前工作点未处于正向饱和区：{dc.nonSaturated.join('、')}。这些曲线不是满足目标工作区的设计结果，请先检查电流和电压余量。</p>}
 {ac&&low&&<><div className="perf-metric-cards"><div><small>扫频起点差模增益</small><strong data-performance-gain>{fmt(low.gainDb,'dB')}</strong></div><div><small>起点参考 −3 dB</small><strong>{fmt(band,'Hz')}</strong></div><div><small>首次向下单位增益交越</small><strong>{fmt(unity,'Hz')}</strong></div><div><small>起点 CMRR</small><strong data-performance-cmrr>{fmt(low.cmrrDb,'dB')}</strong></div><div><small>起点 PSRR+ / PSRR−</small><strong data-performance-psrr>{fmt(low.psrrPlusDb,'dB')} / {fmt(low.psrrMinusDb,'dB')}</strong></div></div>
 <p className="notice">CMRR=20log|A_dd/A_dc|；PSRR±=20log|A_dd/A_sd±|，均为相同频点的输入参考口径。小于 1e−9 V/V 的转换项记为未分辨，不报告无限抑制。A_dd 相位不是自动测得的环路 PM。</p>
 <LinkedPlots><Plot title="性能测试 差模增益与共模转差分" xLabel="频率 / Hz（对数）" yLabel="传递幅值 / dB V/V" formatX={v=>fmt(10**v,'Hz')} series={[...acSeries(ac,'gainDb','A_dd','var(--trace-primary)'),...acSeries(ac,'commonToDiffDb','A_dc','var(--trace-secondary)')]}/><Plot title="性能测试 差模开环相位" xLabel="频率 / Hz（对数）" yLabel="A_dd 相位 / °" formatX={v=>fmt(10**v,'Hz')} series={acSeries(ac,'phaseDeg','差模相位','var(--trace-blue)')}/><Plot title="性能测试 CMRR 与正负电源 PSRR" xLabel="频率 / Hz（对数）" yLabel="输入参考抑制比 / dB" formatX={v=>fmt(10**v,'Hz')} series={[...acSeries(ac,'cmrrDb','CMRR','var(--trace-primary)'),...acSeries(ac,'psrrPlusDb','PSRR+','var(--trace-secondary)'),...acSeries(ac,'psrrMinusDb','PSRR−','var(--trace-blue)')]}/><Plot title="性能测试 输入到输出共模与电源共模耦合" xLabel="频率 / Hz（对数）" yLabel="共模输出传递 / dB V/V" formatX={v=>fmt(10**v,'Hz')} series={[...acSeries(ac,'commonGainDb','A_cc','var(--trace-primary)'),...acSeries(ac,'diffToCommonDb','A_cd','var(--trace-reference)'),...acSeries(ac,'supplyPlusCommonDb','VDD→V_oc','var(--trace-secondary)'),...acSeries(ac,'supplyMinusCommonDb','VSS→V_oc','var(--trace-blue)')]}/></LinkedPlots>
 <button onClick={()=>download('fully-differential-ac.csv',[Object.keys(ac[0]).join(','),...ac.map(r=>Object.values(r).map(v=>v??'').join(','))].join('\n'),'text/csv;charset=utf-8')}>导出增益与抑制完整 CSV</button></>}
 {result.offset&&<><h3>输入补偿失调 <span data-performance-offset>{fmt(result.offset.value,'V')}</span></h3><p>{result.offset.message}</p><Plot title="性能测试 输入失调 DC 零交点" xLabel="VOS=VIP−VIN / mV" yLabel="OUTP−OUTN / V" series={[{label:'差分输出',color:'var(--trace-primary)',points:result.offset.points.filter(p=>p.y!==null).map(p=>({x:p.x*1000,y:p.y!}))}]}/><p>增加 M1 阈值，所需外加补偿为正。单次 DC 给出这一组固定器件参数下的失调，多个样本的分布在「失调蒙特卡洛」子页中测量。</p></>}
 {result.circuit.noise&&<NoiseResults data={result.circuit.noise}/>}
 {result.transient&&<><h3>差分电阻闭环 · 动态误差与静态误差分开</h3><div className="perf-metric-cards"><div><small>实际 DC 目标</small><strong>{fmt(result.transient.target,'V')}</strong></div><div><small>实际 DC 增量增益</small><strong>{fmt(result.transient.staticGain,'V/V')}</strong></div><div><small>10–90% 上升 / 下降时间</small><strong>{fmt(result.transient.riseSeconds,'s')}</strong></div><div><small>持续 0.1% 建立时间</small><strong data-performance-settling>{fmt(result.transient.settlingSeconds,'s')}</strong></div><div><small>相对 DC 增量的超调</small><strong>{fmt(result.transient.overshootPct,'%')}</strong></div><div><small>平均 10–90% 变化率（非 SR 保证）</small><strong>{fmt(result.transient.averageSlew===null?null:result.transient.averageSlew/1e6,'V/µs')}</strong></div></div>
 <Plot title="性能测试 闭环差分阶跃与实际 DC 目标" xLabel="时间 / μs" yLabel="差分输出 / V" series={[{label:'V_od',color:'var(--trace-primary)',points:result.circuit.rows.map(r=>({x:r[0]*1e6,y:r[result.circuit.nodes.indexOf('OUTP')+1]-r[result.circuit.nodes.indexOf('OUTN')+1]}))},{label:'高电平 DC 目标',color:'var(--trace-secondary)',dashed:true,points:[{x:1,y:result.transient.target},{x:5,y:result.transient.target}]}]}/><Plot title="性能测试 相对 DC 目标的建立残差" xLabel="时间 / μs" yLabel="残差 / mV" series={[{label:'V_od−DC目标',color:'var(--trace-blue)',points:result.circuit.rows.filter(r=>r[0]>=1e-6).map(r=>({x:r[0]*1e6,y:(r[result.circuit.nodes.indexOf('OUTP')+1]-r[result.circuit.nodes.indexOf('OUTN')+1]-result.transient!.target)*1000}))}]}/><p>阶跃从 1 μs 开始，输入边沿 10 ns，最大步长 1 ns；测量起点按 1 μs。误差带是实际输出 DC 增量的 0.1%，末端至少保留 5% 观测窗口。理想闭环信号增益为 +1，有限增益造成的静态偏差另看“实际 DC 增量增益”。</p></>}
 {result.icmr&&<><h3>ICMR 扫点结果 · 不外推未测区间</h3><Plot title="性能测试 输入共模扫描低频增益" xLabel="输入共模 / V" yLabel="1 Hz 差模增益 / dB" series={[{label:'差模增益',color:'var(--trace-primary)',points:result.icmr.filter(r=>r.gainDb!==null).map(r=>({x:r.inputCommon,y:r.gainDb!}))}]}/><div className="table-scroll"><table aria-label="输入共模范围逐点检查"><thead><tr><th>VICM / V</th><th>输出共模 / V</th><th>增益 / dB</th><th>未正向饱和管数</th><th>全部饱和且增益≥参考−3dB</th></tr></thead><tbody>{result.icmr.map(r=><tr key={r.inputCommon} data-icmr-qualified={r.qualified}><td>{r.inputCommon.toFixed(2)}</td><td>{r.outputCommon.toFixed(5)}</td><td>{fmt(r.gainDb)}</td><td>{r.nonSaturated}</td><td>{r.qualified?'此扫点合格':'此扫点不合格'}</td></tr>)}</tbody></table></div><p>0.15 V 步进只提供离散点证据，边界应加密并覆盖 PVT；此判据也不等同于所有失真／摆幅要求。</p></>}
 <details onToggle={e=>setSnapshotOpen(e.currentTarget.open)}><summary>查看本次真实 MOS 电路与工作点</summary>
 {snapshotOpen&&selectedResult&&<><p>切换下方轮次，电路、网表、求解日志及 MOS 工作点同步切换。</p>
 {result.benches.length>1&&<label>本次实际运行<select aria-label="性能测试结果轮次" value={selectedResult.id} onChange={e=>setBench(e.target.value)}>{result.benches.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>}
 <PerformanceBenchPanel key={selectedResult.id} bench={selectedResult} result={selectedResult}/></>}
 </details><div className="button-row"><button onClick={()=>download('folded-performance.json',JSON.stringify(result,null,2),'application/json')}>导出完整性能测试结果</button><button onClick={()=>download('folded-performance-waveform.csv',[result.circuit.columns.join(','),...result.circuit.rows.map(r=>r.join(','))].join('\n'),'text/csv;charset=utf-8')}>导出主测试原始波形 CSV</button></div>
 </div>}
 <SpiceLog lesson="folded-performance" log={error?failureLog:result?.log??null} at={at||result?.at||''} busy={busy} failed={Boolean(error)} stale={stale}/>

 </section>;
}
