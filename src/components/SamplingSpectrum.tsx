import { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import type { Params } from '../models';
import { samplingSpectrum, samplingSpectrumCsv, spectrumLengths, gainDb } from '../samplingSpectrum';
import type { SpectrumTone, SpectrumWindow } from '../samplingSpectrum';
import { download } from '../storage';
import { Plot } from './Plot';
import { useStoredSessionState, useSessionState } from '../useSessionState';
import { spectrumSettings, validateSpectrumSettings } from '../labSettings';
import { continuousTrackResponse } from '../continuousSampling';

const green = 'var(--trace-primary)', orange = 'var(--trace-secondary)', gray = 'var(--trace-reference)';
const tabs = ['采样序列 FFT', '谱线复制与折返', '建立与保持响应'];

export function SamplingSpectrum({ params }: { params: Params }) {
  const [settings, setSettings] = useStoredSessionState('spectrum-settings', 'sampling-spectrum-v1', spectrumSettings, validateSpectrumSettings);
  const { n, window, tone, noise } = settings;
  const setN=(n:number)=>setSettings(p=>({...p,n})), setWindow=(window:SpectrumWindow)=>setSettings(p=>({...p,window})), setTone=(tone:SpectrumTone)=>setSettings(p=>({...p,tone})), setNoise=(noise:boolean)=>setSettings(p=>({...p,noise}));
  const [tab, setTab] = useSessionState('spectrum-tab', 0);
  const model=settings.model??'continuous';
  const m = useMemo(() => samplingSpectrum(params, n, window, tone,model), [params, n, window, tone,model]);
  const fftSeries = [
    { label: '理想采样序列', color: gray, points: m.idealPoints, dashed: true },
    { label: model==='continuous'?'连续输入跟踪相末序列':'冻结输入 RC 递推', color: orange, points: m.actualPoints },
    ...(noise ? [{ label: '独立白 kT/C 参考（未叠加）', color: green, dashed: true, points: [
      { x: m.binWidth * 2, y: m.noiseBinDbfs }, { x: params.fs / 2 - m.binWidth, y: m.noiseBinDbfs },
    ] }] : []),
  ];
  const responseSeries = [
    { label: model==='continuous'?'连续输入跟踪 |H|':'离散 RC 记忆 |H|', color: green, points: m.responsePoints.map(v => ({ x: v.x, y: v.rc })) },
    { label: '整周期零阶保持 |sinc|', color: gray, dashed: true, points: m.responsePoints.map(v => ({ x: v.x, y: v.zoh })) },
    { label: 'RC 后再零阶保持', color: orange, points: m.responsePoints.map(v => ({ x: v.x, y: v.combined })) },
  ];
  return <section className="panel sampling-spectrum" aria-labelledby="sampling-spectrum-title">
    <div className="panel-title"><h2 id="sampling-spectrum-title">采样 · 频谱实验室</h2><span className="region">行为级 FFT / 解析响应</span></div>
    <p className="unit-summary">从“采到了什么频率”到“为什么峰变宽”：对比理想采样和有限 RC 采集，观察窗函数、记录长度与保持效应。</p>
    <p className="spectrum-parameters">联动主参数：fs = {params.fs} kS/s · fin = {params.fin} kHz · Ron = {params.ron} kΩ · Cs = {params.cap} pF · 采集占空比 {params.duty}%</p>
    <div className="spectrum-controls">
      <label>采集模型<select aria-label="采集模型" value={model} onChange={e=>setSettings(p=>({...p,model:e.target.value as 'continuous'|'frozen'}))}><option value="continuous">连续正弦跟踪</option><option value="frozen">冻结输入递推</option></select></label>
      <label>FFT 点数<select aria-label="FFT 点数" value={n} onChange={e => setN(Number(e.target.value))}>{spectrumLengths.map(v => <option key={v} value={v}>{v} 点</option>)}</select></label>
      <label>窗函数<select aria-label="频谱窗函数" value={window} onChange={e => setWindow(e.target.value as SpectrumWindow)}><option value="rect">矩形窗</option><option value="hann">Hann 窗（周期型）</option></select></label>
      <label>测试频率<select aria-label="频谱测试频率" value={tone} onChange={e => setTone(e.target.value as SpectrumTone)}><option value="follow">跟随主参数 fin</option><option value="coherent">相干近邻（仅此面板）</option><option value="half-bin">半 bin 偏移（仅此面板）</option></select></label>
    </div>
    <div className="metrics spectrum-metrics">
      <div><span>实际测试 → 折返 / kHz</span><strong>{m.frequency.toFixed(4)} → {m.alias.toFixed(4)}</strong></div>
      <div><span>bin 间距 Δf / kHz</span><strong>{m.binWidth.toFixed(5)}</strong></div>
      <div><span>记录时长 / ms</span><strong>{m.durationMs.toFixed(3)}</strong></div>
      <div><span>所选采集模型增益</span><strong>{m.response.gain.toFixed(6)} V/V</strong></div>
      <div><span>折返周期数 / 记录</span><strong>{m.cycles.toFixed(3)}<small>{m.coherent ? '相干采样' : '非相干 · 存在泄漏'}</small></strong></div>
    </div>
    {tone !== 'follow' && <p className="notice">此面板使用 {m.frequency.toFixed(6)} kHz 测试音；上方时域实验仍使用主参数 fin = {params.fin} kHz。切回“跟随主参数 fin”可比较同一输入。</p>}
    <div className="plot-tabs" role="group" aria-label="采样频谱视图">{tabs.map((label, i) => <button key={label} className={tab === i ? 'active' : ''} aria-pressed={tab === i} onClick={() => setTab(i)}>{label}</button>)}</div>
    {tab === 0 && <>
      <div className="legend">{fftSeries.map(s => <span key={s.label}><i style={{ borderColor: s.color, borderStyle: s.dashed ? 'dashed' : 'solid' }}/>{s.label}</span>)}</div>
      <Plot title="采样序列单边 FFT" series={fftSeries} xLabel="折返后的频率 / kHz" yLabel="CG 校正功率 / dBFS" xDomain={[0, params.fs / 2]} yDomain={[-160, 6]}/>
      <label className="spectrum-noise"><input type="checkbox" checked={noise} onChange={e => setNoise(e.target.checked)}/>显示充分建立、独立白 kT/C 的每 bin 理论参考</label>
      <p className="plot-note">FFT 峰值 {m.atDc ? '无交流分量' : m.peakDbfs.toFixed(2) + ' dBFS @ ' + m.peakFrequency.toFixed(5) + ' kHz'}；解析 RC 幅度变化 {gainDb(m.response.gain).toFixed(2)} dB，相位 {(m.response.phase * 180 / Math.PI).toFixed(2)}°。峰频只精确到 bin；非相干时峰值受栅栏效应影响，不能当作精确幅度测量。</p>
      <p className="plot-note">灰线和橙线都由 {n} 个稳态样本实际计算 FFT。输入为 0.5 V 偏置、0.45 V 峰值余弦；先去样本均值，再加窗。参考 0 dBFS = 1 Vpp 满幅正弦的 0.125 V²。曲线连接离散 bin 以便阅读，显示下限 −160 dBFS；未加入量化、随机噪声、失真或时钟抖动，因此不计算 SNR / ENOB。</p>
      {m.atDc && <p className="notice">输入折返到 DC：此相位的余弦变为常量，去均值后没有交流谱线。这不代表输入不存在；其频率身份已丢失。</p>}
      {m.atNyquist && <p className="notice">恰好位于 fs/2：此余弦仅在 ±峰值之间交替，功率比一般同峰值正弦大 3.01 dB。DC 与奈奎斯特 bin 不翻倍；任意相位信息在这个边界无法保留。</p>}
      {noise && <p className="notice">虚线仅为独立白噪声的充分建立极限参考，未加入 FFT 样本，也未经过此 RC 递推。σ = {(m.noise * 1e6).toFixed(2)} μV rms，内部 bin 参考 {m.noiseBinDbfs.toFixed(2)} dBFS。未充分建立时的相关采样噪声、近 DC 去均值效应需单独建模；不能用橙线与虚线的距离读取 ADC SNR。</p>}
    </>}
    {tab === 1 && <>
      <div className="spectrum-replicas">
        <svg viewBox="0 0 720 210" role="img" aria-label="理想冲激采样的双边频谱复制示意">
          <rect x="282.5" y="28" width="155" height="128" fill="var(--accent-soft)"/>
          {[-2, -1.5, -1, -.5, 0, .5, 1, 1.5, 2].map(v => <g key={v}><line x1={360 + 155 * v} x2={360 + 155 * v} y1="36" y2="156" className="grid-line"/><text x={360 + 155 * v} y="179" textAnchor="middle">{v}</text></g>)}
          <line x1="50" x2="670" y1="156" y2="156" stroke={gray}/>
          {m.replicas.map(f => <g key={f}><line x1={360 + 155 * f} x2={360 + 155 * f} y1="156" y2="65" stroke={Math.abs(f) <= .5 + 1e-10 ? green : orange} strokeWidth="2.5"/><circle cx={360 + 155 * f} cy="65" r="3.5" fill={Math.abs(f) <= .5 + 1e-10 ? green : orange}/></g>)}
          <text x="360" y="24" textAnchor="middle">第一奈奎斯特区：−fs/2 ～ fs/2</text><text x="360" y="204" textAnchor="middle">归一化频率 f / fs · 谱线高度归一化，仅示意位置</text>
        </svg>
      </div>
      <p className="plot-note">理想冲激采样使双边频谱每隔 fs 重复。青色标出第一奈奎斯特区，琥珀色为复制谱线；重合谱线合并显示。当前原始测试频率 {m.frequency.toFixed(4)} kHz，位于第 {Math.floor(m.frequency / (params.fs / 2)) + 1} 区{m.atDc || m.atNyquist ? '的边界' : ''}。</p>
      <div className="table-scroll"><table aria-label="同一折返频率的候选模拟输入"><thead><tr><th>候选输入</th><th>频率 / kHz</th><th>采样后 / kHz</th><th>连续跟踪增益</th></tr></thead><tbody>{[
        ['falias', m.alias], ['fs − falias', params.fs - m.alias], ['fs + falias', params.fs + m.alias], ['2fs − falias', 2 * params.fs - m.alias],
      ].map(([label, f]) => <tr key={label}><td>{label}</td><td>{Number(f).toFixed(4)}</td><td>{m.alias.toFixed(4)}</td><td>{continuousTrackResponse(params,Number(f)*1000).gain.toFixed(6)}</td></tr>)}</tbody></table></div>
      <p className="notice">这些候选频率的余弦在均匀采样点上相同。采样后再做 FFT 或数字滤波，无法判断输入来自哪个奈奎斯特区；需要采样前的模拟抗混叠滤波器。窗函数只能改变有限记录的泄漏。</p>
    </>}
    {tab === 2 && <>
      <div className="legend">{responseSeries.map(s => <span key={s.label}><i style={{ borderColor: s.color, borderStyle: s.dashed ? 'dashed' : 'solid' }}/>{s.label}</span>)}</div>
      <Plot title="采集记忆与零阶保持幅频响应" series={responseSeries} xLabel="第一奈奎斯特区频率 / kHz" yLabel="幅度响应 / dB" xDomain={[0, params.fs / 2]}/>
      <p className="plot-note">当前 falias = {m.alias.toFixed(4)} kHz：RC 为 {gainDb(m.response.gain).toFixed(2)} dB，零阶保持为 {gainDb(m.zohAtAlias).toFixed(2)} dB，串联为 {gainDb(m.response.gain * m.zohAtAlias).toFixed(2)} dB。</p>
      <p className="spectrum-equation">α = exp(−tacq / RonCs) = {m.alpha.toFixed(6)}<br/>{model==='continuous'?'H(jω) = (1−α exp(−jωtacq)) / [(1+jωRonCs)(1−α exp(−jωTs))]':'H(z) = (1−α) / (1−αz⁻¹)'}<br/>|Hzoh(f)| = |sin(πf/fs) / (πf/fs)|</p>
      <p className="notice">{model==='continuous'?'青色曲线用连续正弦在采集相内的 RC 积分求得，并取周期稳态相末值；模拟频率直接进入跟踪响应。':'青色曲线采用采集相内冻结输入的离散递推。'}灰色零阶保持响应表示整周期阶梯重建的 sinc 包络，样本 FFT 保留原始相末序列。</p>
    </>}
    <details className="spectrum-reading"><summary>怎样正确读谱：窗增益、ENBW 与噪声</summary>
      <p>当前窗的相干增益 CG = {m.actual.coherentGain.toFixed(3)}，等效噪声带宽 ENBW = {m.actual.enbw.toFixed(3)} bin = {(m.actual.enbw * m.binWidth).toFixed(5)} kHz。单边 bin 功率已除以 CG²，内点乘 2，DC / fs/2 不乘 2。</p>
      <p>矩形窗 CG = 1、ENBW = 1；周期 Hann 窗 CG = 0.5、ENBW = 1.5。Hann 减小远端泄漏但主瓣更宽，CG 校正不消除非相干峰的栅栏误差。相干指记录包含整数周期，并不要求周期数一定为奇数；ADC 码型覆盖测试另有互素要求。</p>
      <p>独立白噪声参考：内部 bin 功率 ≈ 2σ²·ENBW/N。固定窗时 N 加倍，每 bin 噪声参考下降约 3.01 dB，积分总噪声不变；Hann 的 CG 校正 bin 功率求和需除 ENBW 才恢复窗加权均方值。Δf 是 bin 间距，分辨近邻信号还取决于窗的主瓣宽度。目标位数只用于上方误差预算，本实验没有量化器。</p>
    </details>
    <div className="chart-footer"><span>稳态单音行为分析；原有 SPICE 仍验证采集阶跃 / 导通 RC。</span><button className="text-button" onClick={() => download('sampling-spectrum.csv', samplingSpectrumCsv(params, m), 'text/csv;charset=utf-8')}><Download size={14}/>导出频谱 CSV</button></div>
    <p className="spectrum-sources">延伸阅读：<a href="https://www.analog.com/media/en/training-seminars/tutorials/MT-002.pdf" target="_blank" rel="noreferrer">ADI MT-002 · 采样与混叠</a> · <a href="https://www.ni.com/en/shop/data-acquisition/measurement-fundamentals/analog-fundamentals/understanding-ffts-and-windowing.html" target="_blank" rel="noreferrer">NI · FFT 与窗函数</a></p>
  </section>;
}
