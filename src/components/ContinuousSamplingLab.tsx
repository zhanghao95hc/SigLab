import { useMemo } from 'react';
import type { Params } from '../models';
import { useSessionState } from '../useSessionState';
import type { ContinuousSamplingResult } from '../samplingContinuous';
import { continuousSamplingSchematic,continuousSamplingNumerics } from '../samplingContinuous';
import { withSchematicNumerics } from '../schematicNumerics';
import { compileSchematic } from '../schematic';
import { postSimulation,SimulationRequestError } from '../simulationRequest';
import type { SpiceConnection } from '../spiceConnection';
import { SpiceConnectionNotice } from './SpiceConnectionNotice';
import { SpiceLog } from './SpiceLog';
import { Plot } from './Plot';
import { continuousTrackResponse } from '../continuousSampling';
import type { SimulationProvenance } from '../simulationProvenance';
import { download } from '../storage';
import { courseHref } from '../coursePages';
import { formatMosValue as fmt } from '../schematicMos';

export function ContinuousSamplingLab({params,connection,onParams}:{params:Params;connection:SpiceConnection;onParams:(p:Params)=>void}) {
 const [result,setResult]=useSessionState<ContinuousSamplingResult|null>('continuous-sampling-result',null);
 const [busy,setBusy]=useSessionState('continuous-sampling-busy',false);
 const [failure,setFailure]=useSessionState('continuous-sampling-error','');
 const [failureLog,setFailureLog]=useSessionState<string|null>('continuous-sampling-log',null);
 const [failureAt,setFailureAt]=useSessionState('continuous-sampling-failure-at','');
 const [failureProvenance,setFailureProvenance]=useSessionState<SimulationProvenance|undefined>('continuous-sampling-failure-provenance',undefined);
 const netlist=useMemo(()=>withSchematicNumerics(compileSchematic(continuousSamplingSchematic(params)).netlist,continuousSamplingNumerics),[params]);
 const response=continuousTrackResponse(params,params.fin*1000);
 const stale=result&&JSON.stringify(result.params)!==JSON.stringify(params);
 async function run(input=params){
  setBusy(true);setFailure('');setFailureLog(null);setFailureProvenance(undefined);
  try{setResult(await postSimulation<ContinuousSamplingResult>('/api/sampling-continuous',{params:input}));}
  catch(error){setFailure((error as Error).message);setFailureLog(error instanceof SimulationRequestError?error.log:null);setFailureAt(new Date().toISOString());setFailureProvenance(error instanceof SimulationRequestError?error.provenance:undefined);}
  finally{setBusy(false);}
 }
 const rows=result?.circuit.rows??[],stride=Math.max(1,Math.ceil(rows.length/2400));
 const display=rows.filter((_,i)=>i%stride===0||i===rows.length-1),column=(n:string)=>result!.circuit.nodes.indexOf(n)+1;
 return <section className="panel" aria-label="连续输入采样 SPICE">
  <h3>连续输入跟踪与保持 · SPICE</h3>
  <p>0.5 V 共模、0.45 V 峰值的连续正弦，经 Ron 与 Cs 跟踪，时钟下降后保持。先运行 16 个启动周期，再保留 64 个完整采集相；相末读数使用实际 CLK 边沿前 1 ps 的原始波形插值。</p>
  <p>周期稳态解析增益 {response.gain.toFixed(6)} V/V，相位 {(response.phase*180/Math.PI).toFixed(3)}°。SPICE 从输入 DC 工作点启动，逐周期参考另计初始状态。</p>
  <div className="button-row"><button className="primary" disabled={busy||connection.status!=='ready'} onClick={()=>void run()}>{busy?'连续采样仿真中…':'运行连续输入 SPICE'}</button>
   <button disabled={busy||connection.status!=='ready'} onClick={()=>{const ratio=params.fin/params.fs*64,bin=Math.max(1,Math.round(ratio)|1),fin=bin*params.fs/64;if(fin<1||fin>900){setFailure('最近的 64 点相干频率超出 1–900 kHz，请先调整输入频率。');return;}const next={...params,fin};onParams(next);void run(next);}}>采用 64 点相干输入并运行</button>
   <button title={result&&!stale?'下载本次实际运行的原始网表':'下载当前参数及正式精度设置的网表'} onClick={()=>download('continuous-sampling.cir',result&&!stale?result.netlist:netlist,'text/plain')}>下载连续采样网表</button>
   <a href={courseHref('sampling','lab','measurements')}>打开测量窗口与频谱</a></div>
  <SpiceConnectionNotice connection={connection}/>
  {failure&&<p role="alert" className="notice">{failure}</p>}
  {stale&&<p role="status" className="notice">当前显示上次运行的参数快照。</p>}
  {result&&<>
   <div className="metrics"><div><span>相末解析／SPICE 最大差</span><strong>{fmt(result.maxErrorV,'V')}</strong></div>
    <div><span>完整采集相</span><strong>{result.samples.length}</strong></div><div><span>原始时间点</span><strong>{result.circuit.originalPoints}</strong></div></div>
   <p className="plot-note">跳过启动段后的解析周期稳态残差 {fmt(result.steadyResidualV,'V')}。可在测量子页选择“相末等间隔样本”进行 ADC 采样序列 FFT。</p>
   <Plot title="连续正弦输入与保持电压" xLabel="时间 / µs" yLabel="电压 / V" series={['IN','HOLD'].map((n,i)=>({label:n,color:i?'var(--trace-secondary)':'var(--trace-primary)',points:display.map(r=>({x:r[0]*1e6,y:r[column(n)]}))}))}/>
   <Plot title="各周期采集相末读数" xLabel="采集周期" yLabel="电压 / V" series={[{label:'逐周期解析参考',color:'var(--trace-primary)',points:result.samples.map(s=>({x:s.cycle,y:s.expected}))},{label:'ngspice 相末',color:'var(--trace-secondary)',dashed:true,points:result.samples.map(s=>({x:s.cycle,y:s.actual}))}]}/>
   <p className="plot-note">本次为理想开关、线性 Ron 和电容的确定性仿真。解析参考使用相同初始电压与实际相位时刻，完整求解向量可在测量子页选用。</p>
   <button onClick={()=>download('continuous-sampling.json',JSON.stringify(result,null,2),'application/json')}>导出完整结果与采样读数</button>
  </>}
  <SpiceLog lesson="sampling-continuous" provenance={failure?failureProvenance:result?.provenance} log={failure?failureLog:result?.log??null} at={failure?failureAt:result?.at||''} busy={busy} failed={!!failure} stale={!failure&&!!stale}/>
 </section>;
}
