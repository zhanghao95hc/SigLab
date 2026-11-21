import { CourseMosResults } from './CourseMosResults';
import { useSessionState } from '../useSessionState';
import { useState } from 'react';
import { Play,Download } from 'lucide-react';
import type { Params } from '../models';
import type { DigitalResult } from '../digital';
import { gateNames } from '../digital';
import { makeDigitalNetlist } from '../digitalNetlist';
import { download } from '../storage';
import type { SpiceConnection } from '../spiceConnection';
import { spiceStatusLabels } from '../spiceConnection';
import { SpiceConnectionNotice } from './SpiceConnectionNotice';
import { SpiceLog } from './SpiceLog';
import { Plot } from './Plot';
import type { Series } from './Plot';
import { postSimulation, SimulationRequestError } from '../simulationRequest';
import { DigitalSchematic } from './DigitalSchematic';
import { RetainedDetails } from './RetainedDetails';
export function DigitalSpice({params:p,connection,setGate}:{params:Params;connection:SpiceConnection;setGate:(gate:number)=>void}) {
  const [result,setResult]=useSessionState<DigitalResult|null>("DigitalSpice:DigitalSpice:result", null),[busy,setBusy]=useSessionState("DigitalSpice:DigitalSpice:busy", false),[error,setError]=useSessionState("DigitalSpice:DigitalSpice:error", ''),[failedLog,setFailedLog]=useSessionState<string|null>("DigitalSpice:DigitalSpice:failedLog", null),[at,setAt]=useSessionState("DigitalSpice:DigitalSpice:at", ''),[view,setView]=useSessionState("DigitalSpice:DigitalSpice:view", 0);
  const stale=result!==null&&JSON.stringify(result.params)!==JSON.stringify(p),ready=result!==null&&!stale;
  async function run(){setBusy(true);setError('');setFailedLog(null);setResult(null);setAt(new Date().toISOString());
    try {setResult(await postSimulation<DigitalResult>('/api/digital',{params:p}));
    }catch(e){setFailedLog(e instanceof SimulationRequestError?e.log:null);setError(e instanceof Error?e.message:'数字门仿真失败');}finally{setBusy(false);}}
  const m=ready?result.measurement:null,fmt=(x:number|null)=>x===null?'本窗口未达门限':x.toFixed(4)+' ns';
  const series:Series[]=!ready?[]:view===2?[{label:'VDD 送出电流',color:'var(--trace-primary)',points:result.waveform.map(r=>({x:r[0],y:r[4]*1e6}))}]:view===1?[
    {label:'Y VTC',color:'var(--trace-primary)',points:result.vtc.map(r=>({x:r[0],y:r[1]}))},
    {label:'Vin=Vout',color:'var(--trace-reference)',dashed:true,points:[{x:0,y:0},{x:p.vdd,y:p.vdd}]}]:[
    {label:'A 输入',color:'var(--trace-blue)',points:result.waveform.map(r=>({x:r[0],y:r[1]}))},
    {label:'Y 输出',color:'var(--trace-primary)',points:result.waveform.map(r=>({x:r[0],y:r[3]}))},
    {label:'B 固定',color:'var(--trace-reference)',dashed:true,points:result.waveform.map(r=>({x:r[0],y:r[2]}))}];
  return <section className="panel digital-panel" id="digital-spice" tabIndex={-1} aria-label="数字门 SPICE"><div className="panel-title"><h2>MOS SPICE · {gateNames[p.gate]}</h2><span className="engine-status">{spiceStatusLabels[connection.status]}</span></div>
    <p>测试平台：A 在 1 ns 开始上升、4 ns 开始下降，边沿 {p.slew.toFixed(2)} ns，运行至 10 ns。NAND 固定 B=VDD，NOR 固定 B=0，确保 A 能影响 Y；反相器不用 B。初始状态由工作点求解。另做 301 点 DC 扫描。</p>
    <div className="plot-tabs" role="group" aria-label="SPICE CMOS 门型">{gateNames.map((name,i)=><button key={name} disabled={busy} aria-pressed={p.gate===i} onClick={()=>setGate(i)}>{name}</button>)}</div>
    <RetainedDetails stateKey="digital-spice-circuit"><summary>查看数字门电路</summary>{open=>open&&<DigitalSchematic params={p}/>}</RetainedDetails>
    <div className="button-row"><button className="primary" disabled={busy||connection.status!=='ready'} onClick={run}><Play size={15}/>{busy?'正在运行数字门…':'运行数字门 SPICE'}</button><button onClick={()=>download('digital-gate.cir',makeDigitalNetlist(p),'text/plain')}><Download size={15}/>下载数字门网表</button></div><SpiceConnectionNotice connection={connection}/>
    {error&&<p className="error-message" role="alert">{error}</p>}{stale&&<p className="notice" role="status">参数已改变，请重新运行；日志保留上次条件。</p>}
    {ready&&m&&<div className="digital-spice-result"><p className="success-line" role="status">数字门运行完成 · {result.engine} · 2 / 1 ps 最大步长</p><div className="table-scroll"><table aria-label="数字门测量"><thead><tr><th>测量口径</th><th>结果</th></tr></thead><tbody>
      <tr><td>tPHL / tPLH · 输入/输出 50%</td><td>{fmt(m.phl)} / {fmt(m.plh)}</td></tr><tr><td>Y 上升 / 下降 · 10%～90%</td><td>{fmt(m.rise)} / {fmt(m.fall)}</td></tr>
      <tr><td>0～10 ns 电源净能量 / 正向峰值电流</td><td>{m.energyPj.toFixed(5)} pJ / {m.peakUa.toFixed(2)} μA</td></tr><tr><td>2 / 1 ps 的 Y 最大差</td><td>{result.refinementMv.toFixed(4)} mV</td></tr>
    </tbody></table></div>{result.refinementMv>1&&<p className="notice">输出波形仍对步长敏感；本次不能视为已收敛。</p>}
      <div className="plot-tabs" role="group" aria-label="数字 SPICE 波形">{['瞬态与延迟','DC 传输特性','供电电流'].map((x,i)=><button key={x} aria-pressed={view===i} className={view===i?'active':''} onClick={()=>setView(i)}>{x}</button>)}</div>
      <div className="legend">{series.map(s=><span key={s.label}><i style={{borderColor:s.color,borderTopStyle:s.dashed?'dashed':'solid'}}/>{s.label}</span>)}</div>
      <Plot series={series} title={'数字门 '+['瞬态','VTC','供电电流'][view]} xLabel={view===1?'输入电压 / V':'时间 / ns'} yLabel={view===2?'电流 / μA':'电压 / V'} yDomain={view===2?undefined:[0,p.vdd*1.05]}/>
      <div className="button-row"><button onClick={()=>download('digital-result.json',JSON.stringify(result,null,2),'application/json')}>配置与结果 JSON</button><button onClick={()=>download('digital-waveform.csv',['time_ns,A_V,B_V,Y_V,supply_A',...result.waveform.map(r=>r.join(','))].join('\n'),'text/csv')}>数字波形 CSV</button></div>
      <p className="plot-note">完整向量测量；图和 CSV 最多约 2001 点。只有 Y 电压做步长差核对，未单独验收电流峰值或积分收敛。电源能量包含门内充放电与短路，不含理想输入源供能、初始储能；与按 α、T 得到的负载功耗估算口径不同。</p>
    </div>}
    <CourseMosResults snapshot={result?.mosSnapshot} stale={stale} busy={busy} failed={Boolean(error)}/><SpiceLog key={at} lesson="digital" log={result?.log??failedLog} at={result?.at||at} busy={busy} failed={Boolean(error)} stale={stale}/>
    <details className="netlist-preview"><summary>查看数字门网表</summary><pre>{makeDigitalNetlist(p)}</pre></details>
  </section>;
}
