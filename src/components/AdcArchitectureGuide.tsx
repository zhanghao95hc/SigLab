import { ArrowRight, CornerDownLeft } from 'lucide-react';
import { adcArchitectures } from '../adcArchitectures';
import { useSessionState } from '../useSessionState';
import '../advanced-lessons.css';

export default function AdcArchitectureGuide() {
  const [selected, setSelected] = useSessionState('adc-architecture-guide-v1', 'dt');
  const architecture = adcArchitectures.find(a => a.id === selected) ?? adcArchitectures[7];
  const families = [...new Set(adcArchitectures.map(a => a.family))];
  return <section id="architectures-atlas" className="advanced-lesson" aria-label="ADC 架构图谱">
    <header><span className="region">ARCHITECTURE ATLAS</span><h2>ADC 架构图谱</h2><p>先看量化发生在哪里，再看样本之间是否共享状态。下图的每个方块代表一个功能模块。</p></header>
    <div className="advanced-fields"><label>选择架构图<select value={architecture.id} onChange={e => setSelected(e.target.value)}>
      {families.map(family => <optgroup key={family} label={family}>{adcArchitectures.filter(a => a.family === family).map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</optgroup>)}
    </select></label></div>
    <figure className="advanced-diagram">
      <figcaption>{architecture.family} · <strong>{architecture.name}</strong></figcaption>
      <ol aria-label={architecture.name + ' 模块图'}>{architecture.stages.map((stage, i) => <li key={stage}>{i > 0 && <ArrowRight aria-hidden="true" size={16}/>}<span>{stage}</span></li>)}</ol>
      {architecture.branch && <div className="advanced-return"><CornerDownLeft aria-hidden="true" size={16}/><span>{architecture.branch}</span></div>}
    </figure>
    <dl className="advanced-reading">
      <div><dt>信号怎样走</dt><dd>{architecture.process}</dd></div>
      <div><dt>设计取舍</dt><dd>{architecture.tradeoff}</dd></div>
      <div><dt>上机测什么</dt><dd>{architecture.measure}</dd></div>
    </dl>
    <details><summary>比较架构时统一性能口径</summary><dl className="advanced-reading">
      <div><dt>速率、带宽、延迟</dt><dd>记录原始采样或调制速率、有效信号带宽、最终输出数据率和端到端延迟。ΔΣ 与 NS-SAR 的低通抽取会影响后两项。</dd></div>
      <div><dt>SNR、SNDR、SFDR、ENOB</dt><dd>在相同输入幅度、输入频率与测量带宽下做 FFT。SNR 排除谐波，SNDR 将噪声和失真一起计入，SFDR 量基波与最大杂散之差。满幅正弦口径下 ENOB=(SNDR−1.76)/6.02。</dd></div>
      <div><dt>静态精度与能效</dt><dd>用斜坡或正弦码密度检查 DNL、INL、缺码。比较 FoM 时同时给出功耗边界、有效带宽和 SNDR，明确 Walden 或 Schreier 的计算口径。</dd></div>
    </dl></details>
  </section>;
}
