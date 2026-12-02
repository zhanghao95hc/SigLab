import { useMemo, useState } from 'react';
import type { LessonId } from '../models';
import { projectDefaults,projectFields,validateAcquisition,runAcquisition } from '../acquisitionProject';
import { useSessionState,useStoredSessionState } from '../useSessionState';
import { NumericParameter } from './NumericParameter';
import { Plot } from './Plot';
import { download,readStored,writeStored } from '../storage';
import { LinkedPlots } from './LinkedPlots';
import { acquisitionBudgetEvidence,acquisitionEvidenceDefaults,acquisitionEvidenceKey,validateAcquisitionEvidence,persistAcquisitionEvidence } from '../acquisitionEvidence';
import type { AcquisitionEvidenceState } from '../acquisitionEvidence';
import type { AcquisitionEvidence } from '../acquisitionEvidence';
import { formatMosValue as fmt } from '../schematicMos';
export function AcquisitionProject({lesson}:{lesson:LessonId}){
 return <section id="acquisition-project" className="panel joint-project" aria-label="联合采集项目"><ProjectBody lesson={lesson}/></section>;
}
function ProjectBody({lesson}:{lesson:LessonId}){
 const [c,setC]=useStoredSessionState('@acquisition-project','acquisition-project-v1',projectDefaults,validateAcquisition);
 const [evidence,setEvidence]=useSessionState('@acquisition-evidence',()=>readStored(acquisitionEvidenceKey,acquisitionEvidenceDefaults,validateAcquisitionEvidence));
 const [evidenceMessage,setEvidenceMessage]=useState('');
 const [group,setGroup]=useSessionState('acquisition-group',['noise','sampling'].includes(lesson)?0:['digital','sram'].includes(lesson)?2:1),[view,setView]=useSessionState('acquisition-view',0),[sample,setSample]=useSessionState('acquisition-sample',0);
 const m=useMemo(()=>runAcquisition(c),[c]),selected=m.samples[sample],steps=selected.steps;
 const [readPage,setReadPage]=useState(0), rowsPerPage=64;
 const lastPage=Math.max(0,Math.ceil(m.readout.length/rowsPerPage)-1);
 const currentPage=Math.min(readPage,lastPage), firstRow=currentPage*rowsPerPage;
 const patch=(key:keyof typeof c,value:number)=>setC(p=>({...p,[key]:value}));
 const budget=acquisitionBudgetEvidence(evidence,c.bits,Math.exp(-m.acqNs/(c.ronKohm*c.capPf)),m.noiseV,m.thermalV);
 function updateEvidence(next:AcquisitionEvidenceState){
  try{setEvidence(persistAcquisitionEvidence(next));setEvidenceMessage('');}
  catch(error){setEvidenceMessage((error as Error).message);}
 }
 function traceSource(source:AcquisitionEvidence){
  if(source.spec&&!writeStored('course-measurements-'+source.lesson,{version:1,source:source.sourceArchiveId,spec:source.spec})){
   setEvidenceMessage('无法保存原始测量窗口，尚未跳转。请释放浏览器存储空间后重试，或先导出联合配置中的来源快照。');return;
  }
  location.hash=source.href;location.reload();
 }
 return <div className="joint-project-body"><h2>同一套配置，跨章节继续设计</h2><p>这是独立的 1 V 单端联合行为实验，修改会同步到其他章节的此项目；原有各章独立实验保留。1024 点相干输入，丢弃 512 点预热，固定种子，300 K。转换时钟、DAC 建立、参考恢复和比较器时限实际参与逐位计算。</p>
 <div className="button-row" role="group" aria-label="联合项目参数分组">{['采样与噪声','DAC 与判决','控制与缓存'].map((v,i)=><button key={v} aria-pressed={group===i} onClick={()=>setGroup(i)}>{v}</button>)}</div>
 <div className="deep-controls">{projectFields.filter(f=>f.group===group).map(f=><label key={f.key}>{f.label} / {f.unit}<NumericParameter label={'联合项目'+f.label} min={f.min} max={f.max} step={f.integer?1:'any'} integer={f.integer} value={c[f.key]} onValue={v=>{if(!f.integer||Number.isInteger(v))patch(f.key,v);}}/></label>)}</div>
 <div className="button-row"><button onClick={()=>setC({...projectDefaults})}>恢复联合项目默认值</button><button onClick={()=>setC({...projectDefaults,inputBin:533,aaPoleKHz:5})}>试试带外输入与滤波</button><button onClick={()=>setC({...projectDefaults,jitterPs:100000,inputBin:127})}>试试高频抖动</button><button onClick={()=>setC({...projectDefaults,dacTauNs:30,refChargeFc:100,comparatorTauNs:2})}>试试建立不足与未决</button><button onClick={()=>{setC({...projectDefaults,fsKHz:1000,clockMHz:25});setView(0);}}>试试转换期间错过采样</button><button onClick={()=>{setC({...projectDefaults,consumeKHz:20,bufferWords:32});setView(4);}}>试试缓存溢出</button></div>
 <section className="acquisition-evidence" aria-label="联合采集实测预算"><h3>实测来源与误差预算</h3>
 {evidenceMessage&&<p role="alert" className="notice">{evidenceMessage}</p>}
 <p>1 V 满量程、{c.bits} bit 的半 LSB 为 {fmt(budget.halfLsb,'V')}。模型建立项采用 1 V 阶跃的 RC 残差；可选择已保存的管级相末误差直接核对预算。</p>
 {(['settling','noise'] as const).map(kind=>{const source=evidence[kind],enabled=kind==='settling'?'useSettling':'useNoise';return <article key={kind}>
  <label><input type="checkbox" disabled={!source} checked={evidence[enabled]} onChange={event=>updateEvidence({...evidence,[enabled]:event.target.checked})}/>{kind==='settling'?'采用实测相末误差':'采用实测输入噪声并与采样 kT/C 合成'}</label>
  {source?<><p>{source.title} · {fmt(source.valueV,'V')} · {new Date(source.at).toLocaleString('zh-CN')}</p><p className="plot-note">适用条件 · {source.conditions}</p>
   <details><summary>来源、窗口与版本快照</summary><pre>{JSON.stringify(source,null,2)}</pre></details><div className="button-row"><button onClick={()=>traceSource(source)}>追溯原始测量</button><button onClick={()=>updateEvidence({...evidence,[kind]:null,[enabled]:false})}>移除此来源</button></div></>:<p className="plot-note">{kind==='settling'?'在课程测量页运行 SC 积分器等阶跃实验，再点“带入联合预算”。':'在课程 05 运行 NOISE，再从课程测量页保存输入参考积分噪声。'}</p>}
 </article>;})}
 <div className="metrics"><div><span>{budget.settlingSource}</span><strong>{fmt(budget.settlingV,'V')} · {budget.settlingPass?'半 LSB 预算内':'超出半 LSB'}</strong></div><div><span>{budget.noiseSource}</span><strong>{fmt(budget.inputNoiseV,'V')} RMS / {budget.randomNoiseLsb.toFixed(3)} LSB</strong></div></div>
 {(evidence.useSettling||evidence.useNoise)&&<p className="plot-note">实测值用于此处预算比较，逐拍码流仍按联合行为模型的 RC、噪声和时钟配置计算。带入前需核对源电路的输入幅度、负载、偏置、测量窗口及噪声频带；相末误差作为独立残差保存。</p>}
 </section>
 <div className="metrics"><div><span>输入 / 折返频率</span><strong>{(m.fin/1000).toFixed(3)} / {(m.aliasHz/1000).toFixed(3)} kHz</strong></div><div><span>ADC 码流 SNDR / ENOB</span><strong>{m.sndr===null?'未确认':m.sndr.toFixed(2)+' dB / '+m.enob?.toFixed(2)+' bit'}</strong></div><div><span>控制器忙 / 判决未决</span><strong>{m.busy} / {m.unresolved}</strong></div><div><span>缓存写入 / 丢弃</span><strong>{m.written} / {m.overflows}</strong></div></div>
 <p className="notice">单个采样保持电容。采集 {m.acqNs.toFixed(1)} ns＋转换 {m.conversionNs.toFixed(1)} ns，触发周期 {m.periodNs.toFixed(1)} ns。转换期间若再次触发，电容保持前一值，该拍没有 ADC 码。每位 SETTLE / COMPARE 各一拍。带外 RC 衰减 {20*Math.log10(m.filterGain)<-100?'<−100':(20*Math.log10(m.filterGain)).toFixed(2)} dB。</p>
 <div className="button-row" role="group" aria-label="联合项目观察视图">{['采样与码序列','ADC 码流频谱','逐位误差追踪','缓存传输','缓存读出'].map((v,i)=><button key={v} aria-pressed={view===i} onClick={()=>setView(i)}>{v}</button>)}</div>
 <LinkedPlots>{view===0&&<Plot title="联合采集前 64 个样本" xLabel="样本序号" yLabel="电压 / V" series={[{label:'抗混叠 RC 后输入',color:'var(--trace-reference)',points:m.samples.slice(0,64).map(r=>({x:r.sample,y:r.input}))},{label:'含噪声与有限采集',color:'var(--trace-primary)',points:m.samples.slice(0,64).map(r=>({x:r.sample,y:r.held}))},{label:'有效输出码 / 2^N',color:'var(--trace-secondary)',points:m.samples.slice(0,64).filter(r=>r.code!==null).map(r=>({x:r.sample,y:r.code!/2**c.bits}))}]}/>}
 {view===1&&(m.sndr===null?<p>ADC 端 FFT 需要 1024 个等间隔有效转换及非退化的相干基波。控制器忙或判决未决的拍保留缺口。</p>:<Plot title="入缓存前 ADC 码流 FFT" xLabel="频率 / kHz" yLabel="功率 / dBFS" series={[{label:'ADC 码流，去 DC',color:'var(--trace-primary)',points:m.powers.slice(1).map((p,i)=>({x:(i+1)*c.fsKHz/1024,y:10*Math.log10(Math.max(p,1e-20)/.125)}))}]}/>)}
 {view===2&&<><label>查看样本<input aria-label="联合项目样本序号" type="range" min="0" max="1023" value={sample} onChange={e=>setSample(Number(e.target.value))}/></label><p>样本 {sample} · 保持值 {selected.held.toFixed(6)} V · {selected.status}</p><div className="table-scroll"><table><thead><tr>{['位','试探码','目标 DAC / V','实际 DAC / V','参考 / V','残差 / mV','所需 / 可用 ns','判决'].map(v=><th key={v}>{v}</th>)}</tr></thead><tbody>{steps.map(s=><tr key={s.bit}><td>{s.bit}</td><td>{s.trial}</td><td>{s.target.toFixed(5)}</td><td>{s.dac.toFixed(5)}</td><td>{s.reference.toFixed(5)}</td><td>{(s.residual*1000).toFixed(3)}</td><td>{s.requiredNs===null?'未确认':s.requiredNs.toFixed(2)} / {s.availableNs.toFixed(2)}</td><td>{s.keep===null?'未决':s.keep?'保留 1':'清除 0'}{s.wrong?' · 与理想试探不同':''}</td></tr>)}</tbody></table></div><p>逐位表直接来自本样本的真实行为递推；参考状态跨样本传播。控制器忙时未执行转换，表内不生成虚假的判决。</p></>}
 {view===3&&<><Plot title="采集缓存占用" xLabel="采样触发序号" yLabel="占用 / 字" series={[{label:'触发时的队列占用',color:'var(--trace-primary)',points:m.samples.map(r=>({x:r.sample,y:r.queue}))},{label:'容量上限',color:'var(--trace-secondary)',dashed:true,points:[{x:0,y:c.bufferWords},{x:1023,y:c.bufferWords}]}]}/><p>有效写入 {m.written}，消费 {m.consumed}，剩余 {m.queue} 字，满缓存丢弃 {m.overflows}。每字 16 bit，容量 {(2*c.bufferWords/1024).toFixed(3)} KiB。</p></>}
 {view===4&&<><p role="status">读出 {m.consumed} 字，待取 {m.queue} 字，缓存丢弃 {m.overflows} 字。{m.fifoSpectrum.sndr===null?'读出端没有完整等间隔记录，FFT 不可用。':`缓存读出 SNDR ${m.fifoSpectrum.sndr.toFixed(2)} dB。`}</p>
  {m.fifoSpectrum.sndr!==null&&<Plot title="缓存实际读出 FFT" xLabel="频率 / kHz" yLabel="功率 / dBFS" series={[{label:'缓存读出，去 DC',color:'var(--trace-primary)',points:m.fifoSpectrum.powers.slice(1).map((p,i)=>({x:(i+1)*c.consumeKHz/1024,y:10*Math.log10(Math.max(p,1e-20)/.125)}))}]}/>}
  <details key={m.fifoSpectrum.sndr===null?'gaps':'complete'} open={m.fifoSpectrum.sndr===null}><summary>检查读出顺序与缺口</summary>
   {m.readout.length>0?<><div className="button-row" aria-label="缓存读出分页" role="group"><button disabled={currentPage===0} onClick={()=>setReadPage(currentPage-1)}>上一页</button><span>{firstRow+1}–{Math.min(firstRow+rowsPerPage,m.readout.length)} / {m.readout.length} 字</span><button disabled={currentPage===lastPage} onClick={()=>setReadPage(currentPage+1)}>下一页</button></div>
   <div className="table-scroll joint-readout"><table aria-label="缓存读出记录"><thead><tr><th>读出时刻 / μs</th><th>原采样序号</th><th>ADC 码</th><th>与上一读出的源序号间隔</th></tr></thead><tbody>{m.readout.slice(firstRow,firstRow+rowsPerPage).map((word,i)=>{const previous=m.readout[firstRow+i-1], gap=previous?word.sample-previous.sample:null;return <tr key={word.tick}><td>{word.timeUs.toFixed(3)}</td><td>{word.sample}</td><td>{word.code}</td><td>{gap??'—'}{gap!==null&&gap>1?' · 有缺口':''}</td></tr>;})}</tbody></table></div></>:<p>观察窗内没有读出字。</p>}</details></>}</LinkedPlots>
 <details><summary>方程、统计口径与实现边界</summary><p>采集采用冻结输入的一阶 RC 递推；输入抗混叠 RC 按稳态正弦幅相计算，抖动直接扰动采样时刻。附加输入噪声按冻结输入递推；热噪声每拍注入方差 (kT/C)·(1−α²)，并保留上一拍 α 倍记忆，使平衡态方差保持 kT/C。初始噪声从该平衡分布取样。抖动小误差参考 SNR≈−20log10(2πfinσt)，当前 {m.jitterLimit===null?'无抖动项':m.jitterLimit.toFixed(2)+' dB'}，只描述这一项。</p><p>每次试探按 ΔQ/Cref 抽取参考电荷，再按 RrefCref 恢复；它是等量抽取的行为源，没有模拟完整 CDAC 开关。DAC 是向目标电压的一阶建立，比较器按 τ·ln(0.5V/|残差|) 估算再生时限，未模拟实际亚稳态概率。FFT 使用完整有效等间隔码流、矩形窗和已知相干频点，SNDR 包含基波外全部功率。采集带宽、抖动和量化可能改变基波幅度，ENOB 未做输入回退修正。</p><p>缓存由转换完成事件和独立读时钟驱动，同刻先读后写。只有读出时钟连续且源序号完整时才做读出端 FFT；这是行为级队列，未模拟真实 SRAM 列或跨时钟域同步。器件级工作点与联合项目的行为误差分别验证。</p><a href="https://www.analog.com/media/en/training-seminars/tutorials/MT-007.pdf" target="_blank" rel="noreferrer">ADI MT-007 · 采样抖动</a></details>
 <button onClick={()=>download('acquisition-project.json',JSON.stringify({...m,evidence,budget},null,2),'application/json')}>导出联合配置、逐样本数据与频谱</button>
 </div>;
}
