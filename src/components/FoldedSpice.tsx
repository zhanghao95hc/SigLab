import { CourseMosScope } from './CourseMosScope';
import { CourseMosResults } from './CourseMosResults';
import { useSessionState, useStoredSessionState } from '../useSessionState';
import { validateGeneratedBiasMode } from '../biasGenerator';
import { useState } from 'react';
import type { Params } from '../models';
import type { SpiceConnection } from '../spiceConnection';
import type { FoldedSpiceResult } from '../foldedNetlist';
import { makeFoldedNetlist } from '../foldedNetlist';
import { foldedDevices } from '../folded';
import type { GeneratedBiasMode } from '../biasGenerator';
import { postSimulation,SimulationRequestError } from '../simulationRequest';
import { download } from '../storage';
import { Plot } from './Plot';
import { SpiceLog } from './SpiceLog';
import { SpiceConnectionNotice } from './SpiceConnectionNotice';
import { validateFoldedCmfbMode,mosCmfbDevices } from '../foldedMosCmfb';
import type { FoldedCmfbMode } from '../foldedMosCmfb';
import { loopMetrics } from '../spiceAnalysis';
import { MosSymbol } from './OpampMosSchematic';
import { LinkedPlots } from './LinkedPlots';
import { FoldedSchematic } from './FoldedSchematic';
import { RetainedDetails } from './RetainedDetails';
export function FoldedSpice({params,connection}:{params:Params;connection:SpiceConnection}) {
  const [result,setResult]=useSessionState<FoldedSpiceResult|null>("FoldedSpice:FoldedSpice:result", null),[busy,setBusy]=useSessionState("FoldedSpice:FoldedSpice:busy", false),[error,setError]=useSessionState("FoldedSpice:FoldedSpice:error", ''),[failureLog,setFailureLog]=useSessionState<string|null>("FoldedSpice:FoldedSpice:failureLog", null);
  const [biasMode,setBiasMode]=useStoredSessionState<GeneratedBiasMode>("folded-bias-mode", "folded-bias-mode-v1", 'generated', validateGeneratedBiasMode);
  const [cmfbMode,setCmfbMode]=useStoredSessionState<FoldedCmfbMode>('folded-cmfb-mode','folded-cmfb-mode-v1','mos',validateFoldedCmfbMode);
  const [selectedEa,setSelectedEa]=useSessionState('folded-ea-selected','MEP1');
  const [selectedCore,setSelectedCore]=useSessionState('folded-spice-core-selection','');
  const [runAt,setRunAt]=useSessionState("FoldedSpice:FoldedSpice:runAt", '');
  let netlist='';try{netlist=makeFoldedNetlist(params,.5,biasMode,cmfbMode);}catch(e){netlist=(e as Error).message;}
  const stale=result!==null&&(JSON.stringify(result.params)!==JSON.stringify(params)||(result.biasMode??'ideal')!==biasMode||(result.cmfbMode??'behavioral')!==cmfbMode),devices=foldedDevices(params);
  async function run(){setBusy(true);setError('');setFailureLog(null);setRunAt(new Date().toISOString());try{setResult(await postSimulation<FoldedSpiceResult>('/api/folded',{params,biasMode,cmfbMode}));}catch(e){setError((e as Error).message);setFailureLog(e instanceof SimulationRequestError?e.log:null);}finally{setBusy(false);}}
  return <CourseMosScope endpoint="/api/folded" payload={{params,biasMode,cmfbMode}} netlist={netlist}><section className="panel spice-panel" aria-label="折叠共源共栅 MOS SPICE"><h2>11 管 OTA ＋连续时间 CMFB · SPICE</h2><p>实电路偏置模式以 3 只 MOS、2 只电阻和外部参考电流产生 VBP、VBPC、VBNC；共模误差级可用 5 MOS 差分对与镜像负载实现。VBT、VBN0、VCMref 仍为理想基准。1 μs 注入同向电流，4 μs 施加 1 mV 差分阶跃；分别以 0.5 / 0.25 ns 最大步长核对，MOS EA 模式还分别进行共模和差模回路电压注入。</p>
    <RetainedDetails stateKey="folded-spice-circuit"><summary>查看 OTA 管级电路</summary>{open=>open&&<FoldedSchematic params={params} selected={selectedCore} onSelect={setSelectedCore}/>}</RetainedDetails>
    <label>主 OTA 偏置方式 <select aria-label="主 OTA 偏置方式" value={biasMode} disabled={busy} onChange={e=>setBiasMode(e.target.value as GeneratedBiasMode)}><option value="generated">MOS＋电阻实际产生 VBP/VBPC/VBNC</option><option value="ideal">原理想电压源基线</option></select></label>
    <label>共模误差放大器 <select aria-label="共模误差放大器" value={cmfbMode} disabled={busy} onChange={e=>setCmfbMode(e.target.value as FoldedCmfbMode)}><option value="mos">5 MOS 误差级＋R/C 负载</option><option value="behavioral">原行为 EA 对照</option></select></label>
    {cmfbMode==='mos'&&<details><summary>查看 MOS 共模误差级与反馈极性</summary><p>PMOS 输入对 MEP1/MEP2 比较 Vsense、VCMref，MENT 提供尾电流，MEN1/MEN2 将差分电流转为单端。Vsense 上升→左 PMOS 电流下降→右侧净上拉增加→VBN 上升→主 OTA 下拉增强。输出电阻接 VBN0，按目标 Acm/gm 估算；电容按目标 fEA 与该电阻配置，实际回路看下方 AC，不假定等于行为模型。</p><div className="unit-canvas"><svg className="circuit mos-schematic" viewBox="0 0 850 510" role="img" aria-label="PMOS 差分输入、NMOS 电流镜和 PMOS 尾源构成五管共模误差级">{mosCmfbDevices.map(([id,d,g,s,b,type,w],i)=><MosSymbol key={id} device={{id,type,d,g,s,b,w,x:[240,600,420,240,600][i],y:[200,200,70,390,390][i],role:id,detail:`D=${d}, G=${g}, S=${s}, B=${b}`}} selected={selectedEa===id} onSelect={()=>setSelectedEa(id)}/>)}<g className="mos-lines"><path d="M420 40V20h80M420 100v35H240v35m180-35h180v35M240 230V360M600 230V360M240 420v40H600v-40M200 390H160V270h80M560 390H500M200 200H90M560 200H450M380 70H300M600 270H790M690 270v50m-15 0h30m-30 10h30m-15 0v130m-15 0h30M770 270v50l-7 6 14 7-14 7 14 7-7 6v67"/></g><g fill="var(--trace-blue)"><text x="620" y="255">eaout → VBN</text><text x="60" y="200">G：Vsense</text><text x="420" y="185">VCMref</text><text x="280" y="55">VBP</text><text x="480" y="380">en</text><text x="735" y="440">VBN0</text><text x="700" y="360">CEA</text><text x="35" y="490">同名节点电气相连；RLOAD 到 VBN0、CEA 到地，完整连接与尺寸见网表。</text></g></svg></div><p>当前器件 {selectedEa}：{mosCmfbDevices.filter(d=>d[0]===selectedEa).map(d=>`D=${d[1]}，G=${d[2]}，S=${d[3]}，B=${d[4]}，W/L=${d[6]}/1 μm`)}</p></details>}
    <div className="button-row"><button className="primary" disabled={busy||connection.status!=='ready'||!netlist.startsWith('Full')} onClick={run}>{busy?'折叠共源共栅仿真中…':'运行折叠共源共栅 SPICE'}</button><button disabled={!netlist.startsWith('Full')} onClick={()=>download('folded-cascode-cmfb.cir',netlist,'text/plain')}>下载 MOS 网表</button></div><SpiceConnectionNotice connection={connection}/>
    {error&&<p role="alert" className="error-message">{error}</p>}{stale&&<p className="notice">参数已变化，下面保留上一次运行结果，请重新运行后再比较。</p>}
    {result&&<><p className="success-line">运行完成 · 输出 DC 共模 {((result.op.outp+result.op.outn)/2).toFixed(5)} V · 相对本次运行参考偏差 {(((result.op.outp+result.op.outn)/2-result.params.cmref)*1000).toFixed(3)} mV · VBN={result.op.vbn.toFixed(5)} V · 步长细化最大差 {result.refinementMv.toFixed(4)} mV</p>
      <p className="notice">本次偏置：{result.biasMode==='generated'?'MOS＋电阻产生':'理想电压源'} · VBP={result.op.vbp?.toFixed(5)} V，VBPC={result.op.vbpc?.toFixed(5)} V，VBNC={result.op.vbnc?.toFixed(5)} V。生成电路更完整不意味着已有偏置误差会自动消失；请重新检查共模与全部余量。</p>
      {result.devices.some(d=>d.margin<0)&&<p className="notice">工作点存在未饱和器件，请对照下表重新分配偏置；仿真完成不等于设计合格。</p>}
      <div className="legend"><span>青：Vout+</span><span>橙：Vout−</span><span>蓝：平均值</span></div><Plot title="折叠共源共栅 MOS 输出波形" series={[{label:'Vout+',color:'var(--trace-primary)',points:result.waveform.map(r=>({x:r[0]*1e6,y:r[1]}))},{label:'Vout−',color:'var(--trace-secondary)',points:result.waveform.map(r=>({x:r[0]*1e6,y:r[2]}))},{label:'平均值',color:'var(--trace-blue)',points:result.waveform.map(r=>({x:r[0]*1e6,y:r[3]}))}]} xLabel="时间 / μs" yLabel="输出 / V"/>
      <Plot title="MOS 输出共模相对参考偏差" series={[{label:'Vcm−VCMref',color:'var(--trace-blue)',points:result.waveform.map(r=>({x:r[0]*1e6,y:(r[3]-result.params.cmref)*1000}))}]} xLabel="时间 / μs" yLabel="共模偏差 / mV" formatY={v=>v.toFixed(3)}/>
      <Plot title="CMFB 执行偏压 VBN 增量" series={[{label:'VBN−VBN,DC',color:'var(--trace-secondary)',points:result.waveform.map(r=>({x:r[0]*1e6,y:(r[4]-result.op.vbn)*1000}))}]} xLabel="时间 / μs" yLabel="相对 DC 栅压变化 / mV" formatY={v=>v.toFixed(3)}/>
      <p className="plot-note">这些图来自同一次 MOS 运行。首轮尺寸忽略 λ，因此无扰动时也可能存在初始共模偏差；原理页只预算扰动增量。MOS EA 的实际 gm 与 R/C 负载共同决定回路；两档步长差值不表示工艺精度。</p>
      {result.loops&&<div className="measurement-section"><h3>同一 MOS 网络 · 两个回路分别注入</h3><LinkedPlots>{(['common','differential']as const).map((key,i)=>{const rows=result.loops![key],metric=loopMetrics(rows);return <div key={key}><p>{i?'差模 β=1 回路':'共模回路'}：{metric?`PM=${metric.pm.toFixed(2)}°，交越 ${(metric.unity/1e6).toFixed(4)} MHz`:'扫描内未确认 0 dB 交越'}。</p><Plot title={i?'MOS 差模单位反馈回路':'MOS 共模回路'} xLabel="频率 / Hz（对数）" yLabel="回路增益 / dB" formatX={v=>(10**v).toExponential(1)} series={[{label:i?'差模回路':'共模回路',color:i?'var(--trace-secondary)':'var(--trace-primary)',points:rows.map(r=>({x:Math.log10(r[0]),y:r[1]}))}]}/><Plot title={i?'MOS 差模回路相位':'MOS 共模回路相位'} xLabel="频率 / Hz（对数）" yLabel="相位 / °" formatX={v=>(10**v).toExponential(1)} series={[{label:'相位',color:'var(--trace-blue)',points:rows.map(r=>({x:Math.log10(r[0]),y:r[2]}))}]}/></div>;})}</LinkedPlots><p>DC 保持闭环，AC 串联电压注入；共模取 −V(eaout)/V(vbn)，差模通过理想单位差分反馈测试夹具取 −V(dint)/V(dx)。适用于本教学模型的连接点与负载，不是双向回路通用证明。主 MOS 未加入完整寄生，特别是差模相位可能过于理想；PM 仅在已扫描交越附近给出局部线性证据。</p></div>}
      <div className="table-scroll"><table><thead><tr>{['MOS','ID / μA','gm / mS','|VDS|−|VDSAT| / V'].map(v=><th key={v}>{v}</th>)}</tr></thead><tbody>{result.devices.map(d=><tr key={d.id}><td>{d.id}</td><td>{(d.current*1e6).toFixed(3)}</td><td>{(d.gm*1e3).toFixed(3)}</td><td>{d.margin.toFixed(4)}</td></tr>)}</tbody></table></div><button onClick={()=>download('folded-spice.json',JSON.stringify(result,null,2),'application/json')}>导出完整结果</button></>}
    <CourseMosResults snapshot={result?.mosSnapshot} stale={stale} busy={busy} failed={Boolean(error)}/><SpiceLog lesson="folded" at={result?.at??runAt} log={result?.log??failureLog} busy={busy} failed={Boolean(error)} stale={stale}/>
    <details><summary>首轮 MOS 尺寸和端子连接</summary><div className="table-scroll"><table><thead><tr>{['MOS','D','G','S','B','W/L · μm'].map(v=><th key={v}>{v}</th>)}</tr></thead><tbody>{devices.map(d=><tr key={d.id}><td>{d.id}</td><td>{d.d}</td><td>{d.g}</td><td>{d.s}</td><td>{d.b}</td><td>{d.w.toFixed(3)} / 1</td></tr>)}</tbody></table></div></details><details className="netlist-preview"><summary>查看网表</summary><pre>{netlist}</pre></details>
  </section></CourseMosScope>;
}
