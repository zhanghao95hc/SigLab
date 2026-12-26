import { useEffect,useMemo,useRef,useState } from 'react';
import { analyzeSpectrum,resampleWave,spectrumCsv } from '../spectralAnalysis';
import type { WavePoint } from '../workbenchWaveforms';
import { parseEngineering } from '../schematic';
import { formatMosValue as fmt } from '../schematicMos';
import { Plot } from './Plot';
import { download as downloadFile } from '../storage';
import '../course-measurements.css';

type Props={
 points:WavePoint[];start:number;stop:number;fundamental?:number;fullScalePeak?:number;
 unit:string;xUnit:string;sampleRate?:number;
 steady?:boolean;onCoherentWindow?:(stop:number)=>void;sourceLabel?:string;toneMetadata?:import('../courseSignals').CourseSignals['tone'];
};
export function SignalSpectrum(p:Props) {const surface=useRef<HTMLElement>(null);function download(name:string,content:string,type:string){downloadFile(name,content,type,surface.current?.ownerDocument);}
 const maximum=2**Math.floor(Math.log2(Math.min(16384,p.points.length)));
 const [count,setCount]=useState(Math.max(64,maximum));
 const [window,setWindow]=useState<'rect'|'hann'>('rect');
 const [tone,setTone]=useState(p.fundamental?String(p.fundamental):'');
 const [scale,setScale]=useState(String(p.fullScalePeak??1));
 const [bandwidth,setBandwidth]=useState('');
 const [harmonics,setHarmonics]=useState(5);
 const [message,setMessage]=useState('');
 const [steady,setSteady]=useState(p.steady??false);
 useEffect(()=>setSteady(p.steady??false),[p.points,p.start,p.stop,p.steady]);
 const result=useMemo(()=>{
  try {
   let values:number[],sampleRate:number,largestGap=0,firstSample=p.start;
   if(p.sampleRate){
    const samples=p.points.filter(row=>row.x>=p.start&&row.x<=p.stop);
    if(samples.length<count)throw Error('所选窗口不足 '+count+' 个原始样本，请减少 FFT 点数或扩大窗口');
    values=samples.slice(0,count).map(row=>{if(row.y===null)throw Error('样本含无效数值');return row.y;});
    firstSample=samples[0].x;
    sampleRate=p.sampleRate;largestGap=1/sampleRate;
   }else {
    const sampled=resampleWave(p.points,p.start,p.stop,count);
    values=sampled.values;sampleRate=sampled.sampleRate;largestGap=sampled.largestGap;
   }
   if(!tone.trim())throw Error('填写单音基波频率后计算 FFT 与失真指标');
   const config={sampleRate,fundamental:parseEngineering(tone),window,harmonics,bandwidth:bandwidth.trim()?parseEngineering(bandwidth):sampleRate/2,fullScalePeak:parseEngineering(scale)};
   return {spectrum:analyzeSpectrum(values,config),largestGap,firstSample,error:''};
  }catch(error){return {spectrum:null,largestGap:0,firstSample:p.start,error:(error as Error).message};}
 },[p.points,p.start,p.stop,p.sampleRate,count,window,tone,bandwidth,scale,harmonics]);
 const s=result.spectrum,frequencyUnit=p.xUnit==='周期'?'f/fs':'Hz';
 const sourceResolution=!!s&&!p.sampleRate&&result.largestGap*s.config.fundamental*harmonics>.1;
 const unconfirmed=sourceResolution||!steady;
 const numbers=s?[['SNR',s.snr,'dB'],['SNDR',s.sndr,'dB'],['THD',s.thd,'dB'],['SFDR',s.sfdr,'dBc'],['当前幅度 ENOB',s.enob,'bit'],['满量程折算 ENOB',s.fullScaleEnob,'bit']] as const:[];
 function exportSpectrum(){
  if(!s)return;
  const metadata={tone:p.toneMetadata,source:p.sourceLabel??'',selectedStart:p.start,selectedStop:p.stop,firstSample:result.firstSample,
   lastSample:result.firstSample+(s.n-1)/s.config.sampleRate,recordDuration:s.n/s.config.sampleRate,
   unit:p.unit,axisUnit:p.xUnit,method:p.sampleRate?'original_uniform_samples':'linear_resampling',steadyConfirmed:steady,largestOriginalGap:result.largestGap};
  const measured=unconfirmed?{...s,snr:null,sndr:null,thd:null,sfdr:null,enob:null,fullScaleEnob:null,
   warnings:[...s.warnings,...(sourceResolution?['原始时间网格对指定谐波偏稀，需缩小步长复核']:[]),...(!steady?['稳态区间尚未确认']:[])]}:s;
  download('course-spectrum.csv','# '+JSON.stringify(metadata)+'\n'+spectrumCsv(measured),'text/csv;charset=utf-8');
 }
 function coherentWindow(){
  try{
   const fundamental=parseEngineering(tone),cycles=Math.floor((p.stop-p.start)*fundamental+1e-8);
   if(cycles<1)throw Error('所选窗口不足一个输入周期');
   if(p.onCoherentWindow&&!p.sampleRate){p.onCoherentWindow(p.start+cycles/fundamental);setMessage('已采用 '+cycles+' 个完整输入周期。');return;}
   setMessage('请把测量窗口终点设为 '+String(p.start+cycles/fundamental)+' '+p.xUnit+'，使记录包含 '+cycles+' 个基波周期。');
  }catch(error){setMessage((error as Error).message);}
 }
 return <section ref={surface} className="course-spectrum" aria-label="共用 FFT 与失真分析">
  <h3>FFT 与失真分析</h3>
  <div className="course-measure-grid">
   <label>FFT 点数<select value={count} onChange={e=>setCount(Number(e.target.value))}>{[64,128,256,512,1024,2048,4096,8192,16384].map(n=><option key={n}>{n}</option>)}</select></label>
   <label>窗函数<select value={window} onChange={e=>setWindow(e.target.value as typeof window)}><option value="rect">矩形窗</option><option value="hann">周期 Hann</option></select></label>
   <label>基波频率 / {frequencyUnit}<input placeholder="单音稳态频率" value={tone} onChange={e=>setTone(e.target.value)}/></label>
   <label>积分上限 / {frequencyUnit}<input placeholder="默认 Nyquist" value={bandwidth} onChange={e=>setBandwidth(e.target.value)}/></label>
   <label>满量程半幅 / {p.unit}<input value={scale} onChange={e=>setScale(e.target.value)}/></label>
   <label>最高谐波阶数<select value={harmonics} onChange={e=>setHarmonics(Number(e.target.value))}>{[3,5,7,10].map(n=><option key={n}>{n}</option>)}</select></label>
  </div>
  <label className="wb-inline-check"><input type="checkbox" checked={steady} onChange={e=>setSteady(e.target.checked)}/>所选区间为稳态单音，已避开启动过程</label>
  {result.error&&<p role="status" className="notice">{result.error}</p>}
  {s&&<>
   <p className="plot-note">{p.sampleRate?'采用原始等间隔样本':'对本次窗口做等间隔线性重采样'} · fs={fmt(s.config.sampleRate,frequencyUnit==='Hz'?'Hz':'拍⁻¹')} · Δf={fmt(s.binWidth)} · {s.toneBin.toPrecision(7)} 周期 · CG={s.coherentGain} · ENBW={s.enbw.toFixed(3)} bin</p>
   {s.warnings.map(w=><p key={w} role="status" className="notice">{w}</p>)}
   {sourceResolution&&<p role="status" className="notice">原始时间网格对所选最高谐波偏稀。请缩小仿真最大步长后复核；当前仅展示频谱。</p>}
   {!steady&&<p role="status" className="notice">确认稳态区间后显示标量指标。</p>}
   <div className="metrics">{numbers.map(([name,value,unit])=><div key={name}><span>{name}</span><strong data-spectral-metric={name}>{fmt(unconfirmed?null:value,unit)}</strong></div>)}</div>
   <Plot title="所选窗口的单边频谱" xLabel={'频率 / '+frequencyUnit} yLabel="dBFS / bin" series={[{label:'当前输出',color:'var(--trace-primary)',points:s.powers.slice(1).map((power,i)=>({x:(i+1)*s.binWidth,y:Math.max(-180,10*Math.log10(Math.max(power,1e-30)/(s.config.fullScalePeak**2/2)))}))}]}/>
   <div className="button-row"><button onClick={exportSpectrum}>导出 FFT 与测量条件</button><button onClick={coherentWindow}>{p.onCoherentWindow&&!p.sampleRate?'采用整周期测量窗口':'计算整周期窗口终点'}</button></div>
   <details><summary>测量定义与谐波分量</summary>
    <p>先减去均值。相干矩形窗取对应 bin；相干 Hann 窗合并中心及相邻 bin，并以 ENBW 校正功率。SNDR 排除 DC 和基波，SNR 进一步排除指定阶数的可分辨谐波。THD 使用这些谐波的功率和，SFDR 搜索带内最大杂散。谐波折返或主瓣重叠会影响可分辨性。</p>
    <p>当前幅度 ENOB 由本次 SNDR 换算；满量程折算按本次噪声与失真残差归一化。改变输入幅度后应重新仿真，并记录频率和积分带宽。</p>
    <p>随机噪声需要实际出现在所选时域数据中。确定性 TRAN 的频谱残差会包含数值积分、插值及未列出的谐波，器件 NOISE 的频域预算需按其自身频带另行读取。</p>
    <div className="table-scroll"><table><thead><tr><th>分量</th><th>折返频率</th><th>功率 / {p.unit}²</th><th>状态</th></tr></thead><tbody>{s.components.map(c=><tr key={c.order}><td>HD{c.order}</td><td>{fmt(c.frequency,frequencyUnit)}</td><td>{fmt(c.power)}</td><td>{c.message||'可分辨'}</td></tr>)}</tbody></table></div>
   </details>
  </>}
  {message&&<p role="status">{message}</p>}
 </section>;
}
