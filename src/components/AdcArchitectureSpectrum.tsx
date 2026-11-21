import { useMemo } from 'react';
import { architectureSpectrum } from '../adcArchitectures';
import { useStoredSessionState } from '../useSessionState';
import { adcShapingDefaults, validateAdcShapingSettings } from '../labSettings';
import { Plot } from './Plot';
import type { Series } from './Plot';
import '../advanced-lessons.css';

const labels = ['过采样 SAR', '离散时间 ΔΣ', 'Noise-shaping SAR · EF'];
const colors = ['var(--trace-blue)', 'var(--trace-secondary)', 'var(--trace-primary)'];
const freq = (log: number) => (100 * 10 ** log).toPrecision(2) + '%';

export default function AdcArchitectureSpectrum() {
  const [settings, setSettings] = useStoredSessionState('adc-shaping', 'adc-shaping-v1', adcShapingDefaults, validateAdcShapingSettings);
  const { osr, bits, dsMode, alpha, noise, amplitude, view } = settings;
  const update = <K extends keyof typeof settings>(key: K, value: typeof settings[K]) => setSettings(s => ({ ...s, [key]: value }));
  const model = useMemo(() => architectureSpectrum(bits, dsMode === 'one' ? 1 : bits, osr, alpha, amplitude, noise), [bits, dsMode, osr, alpha, amplitude, noise]);
  const xDomain: [number, number] = [Math.log10(1 / 16384), Math.log10(.5)];
  const spectrum: Series[] = labels.map((label, i) => ({ label, color: colors[i], points: model.spectrum[i] }));
  const ntf: Series[] = labels.map((label, i) => ({ label, color: colors[i], points: Array.from({ length: 160 }, (_, j) => {
    const x = xDomain[0] + (xDomain[1] - xDomain[0]) * j / 159, k = i === 1 ? 1 : i === 2 ? alpha : 0;
    const power = (1 - k) ** 2 + 4 * k * Math.sin(Math.PI * 10 ** x) ** 2;
    return { x, y: 10 * Math.log10(Math.max(power, 1e-15)) };
  }) }));
  const steps: Series[] = [
    { label: '上拍残差 × α', color: colors[1], dashed: true, points: model.residue.slice(0, 72).map((_, x) => ({ x, y: x ? model.residue[x - 1] * alpha : 0 })).slice(1) },
    { label: '本拍残差 r', color: colors[2], points: model.residue.slice(0, 72).map((y, x) => ({ x, y })) },
    { label: '输出误差 y−x', color: colors[0], points: model.shaped.slice(0, 72).map((y, x) => ({ x, y: y - model.x[x] })) },
  ];
  const series = view === 'fft' ? spectrum : view === 'ntf' ? ntf : steps;
  const marker = { x: Math.log10(model.edge), label: '带内上限' };
  return <section id="adc-shaping-lab" tabIndex={-1} className="panel unit-table-panel advanced-lesson" aria-label="ADC 噪声整形对比">
    <header><span className="region">BEHAVIORAL FFT</span><h2>ADC 噪声整形对比</h2><p>同一组输入样本依次送入普通 SAR、一阶 DT ΔΣ 和误差反馈 NS-SAR。调 α 观察残差记忆消失时，NS-SAR 怎样退化为过采样 SAR。</p></header>
    <div className="advanced-fields">
      <label>过采样比 OSR<select value={osr} onChange={e => update('osr', +e.target.value)}>{[4, 8, 16, 32, 64, 128].map(v => <option key={v}>{v}</option>)}</select></label>
      <label>SAR 量化位数<select value={bits} onChange={e => update('bits', +e.target.value)}>{[4, 5, 6, 8, 10, 12].map(v => <option key={v}>{v}</option>)}</select></label>
      <label>ΔΣ 量化器<select value={dsMode} onChange={e => update('dsMode', e.target.value)}><option value="same">与 SAR 同位数</option><option value="one">1 位</option></select></label>
      <label>残差保留 α<select value={alpha} onChange={e => update('alpha', +e.target.value)}>{[0, .5, .8, .95, 1].map(v => <option key={v}>{v}</option>)}</select></label>
      <label>前端白噪声 RMS<select value={noise} onChange={e => update('noise', +e.target.value)}>{[0, .05, .2, .5].map(v => <option key={v} value={v}>{v} LSB</option>)}</select></label>
      <label>输入峰值 / 满量程半幅<select value={amplitude} onChange={e => update('amplitude', +e.target.value)}>{[.2, .55, .9, .99].map(v => <option key={v}>{v}</option>)}</select></label>
    </div>
    <div className="plot-tabs" role="group" aria-label="整形观察视图">{[['fft', '误差频谱'], ['ntf', '理论 NTF'], ['time', 'NS-SAR 逐拍残差']].map(([id, title]) =>
      <button key={id} className={view === id ? 'active' : ''} aria-pressed={view === id} onClick={() => update('view', id)}>{title}</button>)}</div>
    <div className="legend">{series.map(s => <span key={s.label}><i style={{ borderColor: s.color }}/>{s.label}</span>)}</div>
    <Plot title={view === 'fft' ? '三种 ADC 实际误差频谱' : view === 'ntf' ? '量化误差 NTF' : 'NS-SAR 残差记忆'} series={series}
      xLabel={view === 'time' ? '采样序号' : '频率 / fs'} yLabel={view === 'fft' ? 'dBFS / bin' : view === 'ntf' ? '幅度 / dB' : '归一化电压'}
      xDomain={view === 'time' ? undefined : xDomain} formatX={view === 'time' ? undefined : freq} marker={view === 'time' ? undefined : marker}/>
    <div className="table-scroll"><table aria-label="ADC 带内性能对比"><thead><tr><th>模型</th><th>带内 SNDR / dB</th><th>带内 N+D / dBFS</th><th>等效 ENOB / bit</th></tr></thead>
      <tbody>{model.metrics.map((m, i) => <tr key={labels[i]}><td>{labels[i]}</td><td>{m.sndr.toFixed(2)}</td><td>{m.noiseDbfs.toFixed(2)}</td><td>{m.enob.toFixed(2)}</td></tr>)}</tbody></table></div>
    {model.clipped > 0 && <p className="notice">SAR 或 NS-SAR 有 {model.clipped} 拍越过量化满量程，频谱包含削顶失真。</p>}
    <p className="plot-note">相干 FFT 取 16384 点，基波为 bin 19，带宽为 fs/(2·OSR)。表中 SNDR 由实际输出码流计算，去掉 DC 和基波后其余带内功率均计入。误差图为 y−x，按对数频段汇总每 bin 平均功率。ENOB 按当前输入幅度的 SNDR 换算。</p>
    {dsMode === 'same' && alpha === 1 && <p className="plot-note">同位数、α=1 时，这两个一阶行为模型的量化器输入满足同一个递推式，因此曲线重合。切换到 1 位 ΔΣ 或降低 α 即可分开观察。</p>}
    <details><summary>逐拍方程与实验边界</summary><dl className="advanced-reading">
      <div><dt>普通 SAR</dt><dd>每拍量化输入，量化误差传递为 1。此处用理想多位量化器代表 SAR 转换，逐位操作见 SAR 章节。</dd></div>
      <div><dt>DT ΔΣ</dt><dd>s[n]=s[n−1]+x[n]−y[n−1]，y[n]=Q(s[n])。在该一阶模型中 STF=1，NTF=1−z⁻¹。1 位模式反馈电平为 ±1。</dd></div>
      <div><dt>EF NS-SAR</dt><dd>u[n]=x[n]+αr[n−1]，y[n]=Q(u[n])，r[n]=u[n]−y[n]。因此 NTF=1−αz⁻¹。α 越低，近直流残留越高。输入白噪声沿信号通路进入。</dd></div>
      <div><dt>测量条件</dt><dd>抽取前按带宽积分，对应理想带通边界内的读数。硬件的抽取滤波、DAC 失配、时钟抖动和有源环路稳定性需另行验证。</dd></div>
    </dl></details>
  </section>;
}
