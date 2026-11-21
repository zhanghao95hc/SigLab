import { useState } from 'react';
import type { NoiseData } from '../noise';
import { noiseCsv } from '../noise';
import { formatMosValue as fmt } from '../schematicMos';
import { download } from '../storage';
import { PerformancePlot as Plot } from './PerformancePlot';
import { LinkedPlots } from './LinkedPlots';
import '../performance.css';
export function NoiseResults({data}:{data:NoiseData}){
 const [all,setAll]=useState(false),parts=[...data.contributors].sort((a,b)=>(b.outputRms??-1)-(a.outputRms??-1)),rows=all?parts:parts.slice(0,12),power=data.outputRms**2,accounted=parts.reduce((n,p)=>n+(p.outputRms??0)**2,0),first=data.rows[0][0],last=data.rows.at(-1)![0];
 const output=data.rows.filter(r=>r[1]>0).map(r=>({x:Math.log10(r[0]),y:Math.log10(r[1])})),input=data.inputUnavailable?[]:data.rows.filter(r=>r[2]!==null&&r[2]>0).map(r=>({x:Math.log10(r[0]),y:Math.log10(r[2]!)}));
 return <section className="noise-results" aria-label="NOISE 噪声分析结果"><h3>NOISE · 噪声密度与带内 RMS</h3><p>输出：V({data.config.positive}{data.config.negative==='0'?'':','+data.config.negative})；输入参考：{data.config.source}（{data.inputUnit==='V'?'电压':'电流'}源）。温度与偏置来自本次电路快照。</p><div className="perf-metric-cards"><div><small>输出积分噪声</small><strong data-noise-output-rms>{fmt(data.outputRms,'V RMS')}</strong></div><div><small>输入参考积分噪声</small><strong data-noise-input-rms>{fmt(data.inputRms,data.inputUnit+' RMS')}</strong></div><div><small>实际积分频带</small><strong>{fmt(first,'Hz')} ～ {fmt(last,'Hz')}</strong></div><div><small>频点 / 有效器件分项</small><strong>{data.rows.length} / {parts.filter(p=>p.outputRms!==null).length}</strong></div></div>
 <p className="notice">密度单位是 V/√Hz 或 A/√Hz；先平方为 PSD，再对线性频率 df 积分，最后开方得到 RMS。不能直接积分密度，也不能用 d(log f) 替代 df。差分输出直接由 ngspice 联合求解，保留两端噪声的相关性。</p>
 {data.inputUnavailable>0&&<p role="alert">{data.inputUnavailable} 个频点的输入到输出传输低于数值阈值，输入参考曲线和带内 RMS 不可判定；没有补为零。输出噪声仍有效。</p>}
 <LinkedPlots><Plot title="输出噪声幅度谱密度 ASD" xLabel="频率 / Hz（对数）" yLabel="输出 ASD / V/√Hz（对数）" formatX={v=>fmt(10**v,'Hz')} formatY={v=>fmt(10**v)} series={[{label:'输出噪声',color:'var(--trace-primary)',points:output}]}/>{input.length>0&&<Plot title="输入参考噪声幅度谱密度 ASD" xLabel="频率 / Hz（对数）" yLabel={`输入 ASD / ${data.inputUnit}/√Hz（对数）`} formatX={v=>fmt(10**v,'Hz')} formatY={v=>fmt(10**v)} series={[{label:'输入参考噪声',color:'var(--trace-secondary)',points:input}]}/>}</LinkedPlots>
 {!output.length&&<p>当前输出的模型噪声为零。理想源、理想电容和电感不自动产生噪声，输出被理想源钳位也可能使噪声为零。</p>}
 <details><summary>引擎原生积分与频率网格核对</summary><p>本页 RMS 按返回 PSD 样本做梯形积分：输出 {fmt(data.outputRms,'V')}，输入 {fmt(data.inputRms,data.inputUnit)}。ngspice 原生积分：输出 {fmt(data.engineOutputRms,'V')}，输入 {fmt(data.engineInputRms,data.inputUnit)}。两种积分器会有网格与算法差异，请增加点数检验收敛；不是工艺精度误差估计。</p><p>KF,N={data.config.kfN}，KF,P={data.config.kfP}，AF=1。KF=0 时未加入该 MOS1 闪烁噪声项；非零 KF 为显式教学假设，不是 PDK 拟合值。普通 NOISE 围绕 DC 点线性化，不是开关电容的周期噪声或瞬态随机波形；噪声大到改变工作点或限幅时，这个线性分析也不会自动模拟非线性。</p></details>
 <h4>器件输出噪声预算</h4><p>分项为该器件噪声经电路传输后的输出贡献，不能直接当作器件栅端噪声。RMS 不能相加，应相加功率。已识别分项功率 / 总功率：{power?`${(accounted/power*100).toFixed(3)}%`:'—'}；密度读数位于实际 {fmt(data.referenceHz,'Hz')} 频点。</p>
 <div className="table-scroll"><table aria-label="器件噪声分项"><thead><tr><th>器件</th><th>输出 RMS / V</th><th>热噪声 RMS / V</th><th>1/f RMS / V</th><th>总输出功率占比</th><th>参考频点 / V/√Hz</th></tr></thead><tbody>{rows.map(p=><tr key={p.path}><td>{p.path}<small>{p.kind}</small></td><td>{fmt(p.outputRms)}</td><td>{fmt(p.thermalRms)}</td><td>{fmt(p.flickerRms)}</td><td>{power&&p.outputRms!==null?(100*p.outputRms**2/power).toFixed(2)+'%':'—'}</td><td>{fmt(p.density)}</td></tr>)}</tbody></table></div>
 {parts.length>12&&<button onClick={()=>setAll(!all)}>{all?'仅显示前 12 项':'显示全部器件分项'}</button>}<div className="button-row"><button onClick={()=>download('noise-spectrum.csv',noiseCsv(data),'text/csv;charset=utf-8')}>导出噪声频谱 CSV</button><button onClick={()=>download('noise-analysis.json',JSON.stringify(data,null,2),'application/json')}>导出噪声分析 JSON</button></div>
 </section>;
}
