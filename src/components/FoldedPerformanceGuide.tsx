import { useMemo, useState } from 'react';
import { performanceTopics, validatePerformanceReading } from '../foldedPerformanceContent';
import { useSessionState, useStoredSessionState } from '../useSessionState';
import { PerformanceIllustration } from './PerformanceFixture';
import { PerformanceBenchPanel, PerformanceLoopPanel } from './PerformanceBenchPanel';
import { performanceTopicFixtures } from '../foldedFixtureCatalog';
import type { PerformanceMode } from '../foldedPerformance';
import { performancePages } from '../coursePages';
import type { Params } from '../models';
import '../performance.css';
export default function FoldedPerformanceGuide({params,onExperiment}:{params:Params;onExperiment:(page:string)=>void}){
 const [reading,setReading]=useStoredSessionState('performance-reading','folded-performance-reading-v1',{topic:'ports',step:0},validatePerformanceReading),[query,setQuery]=useState(''),[caseId,setCaseId]=useState('');
 const [,setPendingBench]=useSessionState<string|null>('performance-pending-bench',null);
 const current=performanceTopics.find(t=>t.id===reading.topic)!,visible=performanceTopics.filter(t=>(t.title+' '+t.meaning+' '+t.analysis).toLowerCase().includes(query.toLowerCase())),choose=(id:string)=>{setReading({topic:id,step:0});setCaseId('');};
 const fixtures=useMemo(()=>{try{return {items:performanceTopicFixtures(current.id,params),error:''};}catch(e){return {items:[],error:(e as Error).message};}},[current.id,params]);
 const selected=fixtures.items.find(b=>b.id===caseId)??fixtures.items[0];
 function openExperiment(mode:PerformanceMode,id:string){
  setPendingBench(id);onExperiment(id==='offset-mc'?id:performancePages[mode]);
 }
 return <section id="folded-performance-guide" className="performance-guide" aria-label="全差分运放性能指标与测试方法"><p className="sch-eyebrow">SPECIFICATION / TESTBENCH / EVIDENCE</p><h2>全差分运放的 19 项性能与仿真方法</h2><p>先定义端口和测试条件，再选择 OP、DC、AC、TRAN 或 NOISE。每个数字都应带着偏置、温度、负载、反馈、频率／时间窗口和模型来源。下方逐项说明“测什么、怎样接、怎样读、哪些结果不能下结论”。</p>
 <details><summary>展开指标地图与当前实现范围</summary><div className="table-scroll"><table aria-label="全差分运放性能指标地图"><thead><tr><th>指标主题</th><th>分析方式</th><th>本教程支持范围</th></tr></thead><tbody>{performanceTopics.map(t=><tr key={t.id}><td><button onClick={()=>choose(t.id)}>{t.title}</button></td><td>{t.analysis}</td><td>{t.support}</td></tr>)}</tbody></table></div></details>
 <div className="perf-form"><label>查找指标<input aria-label="查找性能指标" value={query} onChange={e=>setQuery(e.target.value)} placeholder="CMRR、PSRR、Offset、noise、建立…"/></label><label>当前指标主题<select aria-label="性能指标主题" value={reading.topic} onChange={e=>choose(e.target.value)}>{performanceTopics.map(t=><option key={t.id} value={t.id}>{t.title}</option>)}</select></label></div>
 <div className="perf-topic-nav" role="group" aria-label="性能主题快捷选择">{visible.map(t=><button key={t.id} aria-pressed={reading.topic===t.id} onClick={()=>choose(t.id)}>{t.title}</button>)}{!visible.length&&<p>没有匹配项，可清空搜索或使用主题下拉框。</p>}</div>
 <article className="perf-guide-card" data-performance-topic={current.id}><p className="sch-eyebrow">{current.group} / {current.analysis}</p><h3>{current.title}</h3><p>{current.meaning}</p><pre className="perf-definition">{current.formula}</pre>
 <div className="perf-fixture-selector"><h4>本指标的具体仿真电路</h4><p className="perf-wave-note">下图采用本章器件参数及教学测试默认设置。进入实验后，运行前电路会跟随实际测试设置。</p>
 {fixtures.items.length>1&&<label>选择仿真接线<select aria-label="指标仿真接线" value={selected?.id} onChange={e=>setCaseId(e.target.value)}>{fixtures.items.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>}
 {fixtures.error&&<p className="notice">{fixtures.error}</p>}
 {selected&&('graph' in selected?<PerformanceBenchPanel key={selected.id} bench={selected} onExperiment={selected.mode?()=>openExperiment(selected.mode!,selected.id):undefined}/>:<PerformanceLoopPanel key={selected.id} bench={selected}/>)}
 {current.id==='offset'&&selected?.id!=='offset-mc'&&<button onClick={()=>openExperiment('offset','offset-mc')}>在本章运行失调蒙特卡洛</button>}</div>
 <div className="perf-step-controls button-row"><button disabled={reading.step===0} onClick={()=>setReading({...reading,step:reading.step-1})}>上一步测试方法</button><strong>步骤 {reading.step+1} / 4</strong><button disabled={reading.step===3} onClick={()=>setReading({...reading,step:reading.step+1})}>下一步测试方法</button></div><div className="perf-note" role="status"><strong>现在做什么</strong><p>{current.steps[reading.step]}</p></div>
 <details><summary>一次查看全部测试步骤</summary><ol className="perf-steps">{current.steps.map(s=><li key={s}>{s}</li>)}</ol></details>{['ports','gain','cmrr','psrr','offset','noise','noise-budget','range','settling'].includes(current.id)&&<PerformanceIllustration kind={current.fixture}/>}
 <div className="perf-detail-grid"><section><h4>结果怎样读</h4><p>{current.read}</p></section><section><h4>常见误读</h4><p>{current.pitfall}</p></section></div><div className="perf-note"><strong>本页实现与边界：{current.support}</strong><p>{current.boundary}</p></div></article>
 <p>在「交互实验」里打开对应的性能测试子页。也可在电路工作台的「噪声分析」中测试自建电路。原有偏置与双环路平台继续保留，各平台的模型与夹具条件分别标明。</p>
 <p className="muted">方法依据：Razavi《Design of Analog CMOS Integrated Circuits》的差分、反馈与噪声分析；Gray 等《Analysis and Design of Analog Integrated Circuits》的性能与测试方法；<a href="https://ngspice.sourceforge.io/docs.html" target="_blank" rel="noreferrer">ngspice 官方 NOISE 文档</a>；<a href="https://www.ti.com/lit/ds/symlink/ths4551.pdf" target="_blank" rel="noreferrer">TI 全差分放大器的测试口径示例</a>。后者用于理解端口和测量定义，参数不用于本 CMOS 教学电路。</p>
 </section>;
}
