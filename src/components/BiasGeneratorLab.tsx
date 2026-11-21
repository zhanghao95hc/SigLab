import { CourseMosResults } from './CourseMosResults';
import { useSessionState, useStoredSessionState } from '../useSessionState';
import { useMemo,useState } from 'react';
import { biasAnalysis,biasDefaults,biasSource,validateBiasConfig } from '../biasGenerator';
import type { BiasConfig,BiasKind } from '../biasGenerator';
import { makeBiasGeneratorNetlist } from '../biasGeneratorNetlist';
import type { BiasGeneratorResult } from '../biasGeneratorNetlist';
import type { SpiceConnection } from '../spiceConnection';
import { postSimulation,SimulationRequestError } from '../simulationRequest';
import { download } from '../storage';
import { BiasGeneratorSchematic } from './BiasGeneratorSchematic';
import { NumericParameter } from './NumericParameter';
import { Plot } from './Plot';
import { SpiceConnectionNotice } from './SpiceConnectionNotice';
import { SpiceLog } from './SpiceLog';
import '../bias-generator.css';
export function BiasGeneratorLab({connection}:{connection:SpiceConnection}) {
  const [c,setC]=useStoredSessionState<BiasConfig>("bias-config", "bias-generator-v1", {...biasDefaults}, validateBiasConfig),[result,setResult]=useSessionState<BiasGeneratorResult|null>("BiasGeneratorLab:BiasGeneratorLab:result", null),[error,setError]=useSessionState("BiasGeneratorLab:BiasGeneratorLab:error", ''),[busy,setBusy]=useSessionState("BiasGeneratorLab:BiasGeneratorLab:busy", false),[log,setLog]=useSessionState<string|null>("BiasGeneratorLab:BiasGeneratorLab:log", null),[at,setAt]=useSessionState("BiasGeneratorLab:BiasGeneratorLab:at", '');
  const a=useMemo(()=>biasAnalysis(c),[c]),netlist=useMemo(()=>makeBiasGeneratorNetlist(c),[c]);
  const stale=result!==null&&JSON.stringify(result.config)!==JSON.stringify(c);
  const curve=useMemo(()=>['diode','replica'].map((mode,i)=>({label:mode==='diode'?'二极管复制':'同位漏压复制',color:i?'var(--trace-secondary)':'var(--trace-primary)',points:Array.from({length:81},(_,n)=>{const x=-.4+n*.01;return {x,y:biasAnalysis({...c,mode:mode as BiasConfig['mode'],drainOffset:x}).errorPct};})})),[c]);
  function change(patch:Partial<BiasConfig>){setC(v=>({...v,...patch}));}
  async function simulate(){setBusy(true);setError('');setLog(null);setResult(null);setAt(new Date().toISOString());try{setResult(await postSimulation<BiasGeneratorResult>('/api/bias-generator',{config:c}));}catch(e){setError((e as Error).message);setLog(e instanceof SimulationRequestError?e.log:null);}finally{setBusy(false);}}
  return <section id="bias-generator-lab" tabIndex={-1} className="panel deep-lab bias-generator-lab" aria-label="VBP VBPC VBNC 偏置产生与同位管实验"><h2>VBP / VBPC / VBNC 怎样产生？同位管对照实验</h2><p className="unit-summary">这是独立的固定基准实验：VDD=3.3 V、VOV=0.2 V、fx=2.7 V、ns=0.3 V、输出静态点=1.65 V；不改动主 OTA 参数。选择“同位漏压复制”时，用理想静态伺服说明如何使复制管 D 端接近对应主管。参考电流、测试钳位与伺服放大器仍为理想元件。</p>
    <div className="button-row" role="group" aria-label="偏置产生电压">{(['vbp','vbpc','vbnc'] as BiasKind[]).map(kind=><button key={kind} aria-pressed={c.kind===kind} onClick={()=>change({kind,sourceOffset:0,drainOffset:0,wrongBody:false})}>{kind.toUpperCase()}</button>)}</div>
    <div className="button-row" role="group" aria-label="偏置复制方式">{(['diode','replica'] as const).map(mode=><button key={mode} aria-pressed={c.mode===mode} onClick={()=>change({mode})}>{mode==='diode'?'二极管复制＋电平移位':'同位管：受控漏压复制'}</button>)}</div>
    <BiasGeneratorSchematic config={c}/>
    <div className="deep-controls">{([['scale','复制比例 k',.25,2],['lambda','沟道长度调制 λ / V⁻¹',0,.1],['gamma','体效应 γ / V½',0,.6],['drainOffset','主管漏端偏移 / V',-.4,.4],['sourceOffset','主管源端偏移 / V',-.1,c.kind==='vbp'?0:.1]] as const).map(([key,label,min,max])=><label key={key}>{label}<NumericParameter label={label} value={c[key]} min={min} max={max} step="any" onValue={v=>change({[key]:v})}/></label>)}</div>
    <label><input type="checkbox" checked={c.wrongBody} disabled={c.kind==='vbp'} onChange={e=>change({wrongBody:e.target.checked})}/> 故意把复制管 B 接到自己的 S，破坏与主管的体端对应</label>
    <div className="metrics"><div><span>产生的 {c.kind.toUpperCase()}</span><strong>{a.gate.toFixed(4)} V</strong></div><div><span>主管目标 / 实际电流</span><strong>{(a.spec.current*1e6).toFixed(2)} / {(a.current*1e6).toFixed(2)} μA</strong></div><div><span>复制电流误差</span><strong>{a.errorPct.toFixed(3)}%</strong></div><div><span>参考管 / 主管 |VDS|</span><strong>{Math.abs(a.refDrain-a.spec.source).toFixed(3)} / {Math.abs(a.drain-a.source).toFixed(3)} V</strong></div></div>
    <p className="notice">同位条件：同类型与 L，匹配单位电流密度 I/(W/L)，对应源端/体端，再检查漏端与饱和。k 同时缩放电流与宽度，不是单独缩小 MOS。复制管体端改接源端只是反例，并不表示工艺一定允许独立体接。</p>
    <div className="legend"><span>青：二极管复制</span><span>橙：受控漏压复制</span></div><Plot title="同位漏压条件与电流复制误差" series={curve} xLabel="主管漏端相对设计点偏移 / V" yLabel="相对目标电流误差 / %" formatY={v=>v.toFixed(2)} marker={{x:c.drainOffset,label:'当前漏端'}}/>
    <p className="plot-note">平方律＋λ＋体效应解析结果；两种方式保持同一组电流密度、体端及源端设置。受控漏压复制只在设计 DC 点对齐 D，主管输出移动后仍有误差。</p>
    <details><summary>按图检查每一个条件，而不是只看偏压数值</summary><div className="table-scroll"><table><thead><tr><th>条件</th><th>复制管 MGEN</th><th>主管 MMAIN</th></tr></thead><tbody>{[['W/L',a.refWidth.toFixed(3),a.spec.width.toFixed(3)],['电流 / μA',(a.refCurrent*1e6).toFixed(3),(a.current*1e6).toFixed(3)],['S / V',a.spec.source.toFixed(3),a.source.toFixed(3)],['B / V',a.refBulk.toFixed(3),a.spec.bulk.toFixed(3)],['|VTH| / V',a.refVT.toFixed(4),a.mainVT.toFixed(4)],['|VDS|−VOV / V',a.refMargin.toFixed(4),a.mainMargin.toFixed(4)]].map(row=><tr key={row[0]}>{row.map((v,i)=><td key={i}>{v}</td>)}</tr>)}</tbody></table></div></details>
    <p>建议依次尝试：λ=0 且体端一致 → 增大 λ → 切换受控漏压复制 → 再把主管源端移动 50 mV → 故意错接复制管体端。观察误差能否仅靠对齐漏压消除。</p>
    <div className="button-row"><button className="primary" disabled={busy||connection.status!=='ready'} onClick={simulate}>{busy?'偏置产生仿真中…':'运行偏置产生 SPICE'}</button><button onClick={()=>download('bias-generator.cir',netlist,'text/plain')}>下载偏置网表</button><button onClick={()=>setC({...biasDefaults})}>恢复同位管实验默认值</button></div><SpiceConnectionNotice connection={connection}/>
    {error&&<p className="error-message" role="alert">{error}</p>}{stale&&<p className="notice">下面为旧配置的仿真快照，请重新运行后比较。</p>}
    {result&&<><p className="success-line">偏置产生仿真完成 · {result.config.kind.toUpperCase()}={result.op['v(gate)'].toFixed(5)} V · 复制管 |ID|={(Math.abs(result.op['@mgen[id]'])*1e6).toFixed(3)} μA · 主管 |ID|={(Math.abs(result.op['@mmain[id]'])*1e6).toFixed(3)} μA</p>
      <Plot title="实际 MOS 漏压扫描电流" series={[{label:'ngspice 主管',color:'var(--trace-primary)',points:result.sweep.map(r=>({x:r[0],y:r[1]*1e6}))}]} xLabel="主管漏端 / V" yLabel="主管电流 / μA"/>
      {result.waveform&&<><Plot title="参考电流增加 10% 后的偏压再建立" series={[{label:result.config.kind.toUpperCase(),color:'var(--trace-secondary)',points:result.waveform.map(r=>({x:r[0]*1e6,y:r[1]}))},{label:'复制源端',color:'var(--trace-blue)',points:result.waveform.map(r=>({x:r[0]*1e6,y:r[2]}))}]} xLabel="时间 / μs" yLabel="电压 / V" formatY={v=>v.toFixed(3)}/><p className="plot-note">t=1 μs 时 Iref 增加 10%，R 不变；IR 与 VGS/VSG 都会变化。这里是偏置再建立，不是自启动验证。</p></>}
      {!result.waveform&&<p className="notice">受控漏压模式只做工作点和漏端 DC 扫描；理想伺服不包含 MOS 误差放大器或补偿，不能从中认证偏置反馈环稳定性。</p>}
      <button onClick={()=>download('bias-generator-results.json',JSON.stringify(result,null,2),'application/json')}>导出偏置实验结果</button></>}
    <CourseMosResults snapshot={result?.mosSnapshot} stale={stale} busy={busy} failed={Boolean(error)}/><SpiceLog lesson="bias-generator" at={result?.at??at} log={result?.log??log} busy={busy} failed={Boolean(error)} stale={stale}/>
    <details className="netlist-preview"><summary>查看实际偏置网表与理想辅助元件</summary><pre>{netlist}</pre></details><p className="plot-note">原理参考：<a href={biasSource} target="_blank" rel="noreferrer">COCOA · Biasing Circuits：电流镜、high-swing cascode 与 replica bias</a>。图解与本实验的电阻移位/静态伺服变体由教程编写，未声称是教材原图。</p>
  </section>;
}
