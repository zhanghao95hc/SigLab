import { stimulusText } from '../mosStimulus';
import type { MosStimulus } from '../mosStimulus';
import { adcSettling, gainMargin, loopMetrics, settlingTime } from '../spiceAnalysis';
import type { SpiceResult, StepMeasurement } from '../spiceTypes';

export const timeText = (value: number | null) => value === null ? '窗口内未确认' : value.toFixed(4) + ' μs';
export const returnRows = (r: SpiceResult) => r.linear?.ac.map(row => [row[0], row[5], row[6]]) ?? [];

export function StabilityMeasurement({ result }: { result: SpiceResult }) {
  const voltage = loopMetrics(result.ac), rows = returnRows(result), bilateral = loopMetrics(rows), gm = gainMargin(rows), linear = result.linear;
  const measurements = [{ label: 'MOS 电压注入', pm: voltage, margin: gainMargin(result.ac) }, { label: '提取模型 · 双向回路', pm: bilateral, margin: gm }];
  return <div className="measurement-section">
    <h3>稳定性 · 交叉核对</h3>
    <div className="table-scroll"><table aria-label="稳定性测量"><thead><tr><th>方法</th><th>相位裕度</th><th>0 dB 交越</th><th>增益裕度</th></tr></thead><tbody>
      {measurements.map(({ label, pm, margin }) => <tr key={label}><td>{label}</td><td>{pm ? pm.pm.toFixed(2) + '°' : '扫描内未检出'}</td><td>{pm ? (pm.unity / 1e6).toFixed(3) + ' MHz' : '扫描内未检出'}</td><td>{margin ? margin.gm.toFixed(2) + ' dB' : '扫描内无 −180° 交越'}</td></tr>)}
    </tbody></table></div>
    <p className="plot-note">电压注入忽略反馈端反向传输；双向回路使用提取网络的两端口导纳 T=(Y12+Y21)/(Y11+Y22)，包含端口加载。PM 取最差向下 0 dB 交越，GM 取最差奇数倍 180° 交越；扫描为 1 Hz～1 GHz，未检出不等于无穷裕度。完整闭环极点另行核对内部动态。</p>
    {linear && <><p className="measurement-verdict">{linear.poles.length ? linear.poles.every(p => p.re < 0) ? '闭环极点：全部位于左半平面' : '闭环极点：存在右半平面或临界极点' : '闭环极点：未确认'}{voltage && bilateral && ` · 两种方法 PM 差 ${(bilateral.pm - voltage.pm).toFixed(3)}°`}</p>
      <details><summary>查看闭环极点与求解依据</summary><p className="plot-note">从单位反馈连接后的完整 G/C 矩阵求 det(G+sC)=0；归一化行列式最大残差 {linear.poleResidual?.toExponential(2) ?? '未确认'}。{linear.poleStatus}。PZ 原始输出保留在日志中；核对不一致时不采用其极点。</p>
        <div className="table-scroll"><table aria-label="闭环极点"><thead><tr><th>极点</th><th>Re(s) / 10⁶ s⁻¹</th><th>Im(s) / 10⁶ s⁻¹</th><th>振荡频率 / MHz</th><th>阻尼比 ζ</th></tr></thead><tbody>{linear.poles.map((p, i) => <tr key={i}><td>p{i + 1}</td><td>{(p.re / 1e6).toFixed(3)}</td><td>{(p.im / 1e6).toFixed(3)}</td><td>{(Math.abs(p.im) / (2 * Math.PI * 1e6)).toFixed(3)}</td><td>{(-p.re / Math.hypot(p.re, p.im)).toFixed(4)}</td></tr>)}</tbody></table></div>
      </details></>}
  </div>;
}

export function AdcMeasurement({ step, fineStep, stimulus, bits, fullScaleV, acquisitionUs, onBits, onFullScale, onAcquisition }: { step: StepMeasurement; fineStep?: StepMeasurement; stimulus?: MosStimulus; bits: number; fullScaleV: number; acquisitionUs: number; onBits: (value: number) => void; onFullScale: (value: number) => void; onAcquisition: (value: number) => void }) {
  const adc = adcSettling(step, bits, fullScaleV, acquisitionUs);
  const fine = fineStep ? adcSettling(fineStep, bits, fullScaleV, acquisitionUs) : null;
  const status = (value: number | null, refined: number | null | undefined) => value === null || refined === null ? '未确认' : refined !== undefined && (value <= .5) !== (refined <= .5) ? '步长敏感' : value <= .5 ? '通过' : '未通过';
  return <div className="measurement-section adc-settling">
    <h3>面向 ADC 的建立精度</h3>
    <p className="plot-note">动态参考采用{step.reference==='dc'?'阶跃后独立求解的 DC 工作点':'旧快照的尾部终值估计'}，参考电压 {step.finalV.toFixed(9)} V。</p>
    <div className="adc-measure-controls">
      <label>ADC 位数<select aria-label="ADC 位数" value={bits} onChange={e => onBits(Number(e.target.value))}>{Array.from({ length: 9 }, (_, i) => i + 8).map(n => <option key={n} value={n}>{n} bit</option>)}</select></label>
      <label>满量程电压<select aria-label="满量程电压" value={fullScaleV} onChange={e => onFullScale(Number(e.target.value))}>{[...new Set([.5, 1, 2, 3.3, fullScaleV])].sort((a, b) => a - b).map(v => <option key={v} value={v}>{v} V</option>)}</select></label>
      <label>采集时间 / μs<input aria-label="ADC 采集时间" type="number" min="0" max="20" step="any" value={acquisitionUs} onChange={e => { const v = e.target.valueAsNumber; if (Number.isFinite(v)) onAcquisition(Math.max(0, Math.min(20, v))); }}/></label>
    </div>
    <p className="measurement-verdict">½ LSB = {(adc.halfLsbV * 1e6).toFixed(3)} μV · 静态偏差 {(step.staticErrorV * 1e6).toFixed(2)} μV · 2% 动态建立 {timeText(settlingTime(step, Math.abs(step.deltaV) * .02))}</p>
    <div className="table-scroll"><table aria-label="ADC 建立精度"><thead><tr><th>误差口径</th><th>½ LSB 建立时间</th><th>采集后误差上界 / LSB</th><th>验收</th></tr></thead><tbody>
      <tr><td>动态 · |Vout−最终值|</td><td>{timeText(adc.dynamicUs)}</td><td>{adc.dynamicLsb?.toFixed(4) ?? '未确认'}</td><td>{status(adc.dynamicLsb, fine?.dynamicLsb)}</td></tr>
      <tr><td>总误差 · |Vout−Vin|</td><td>{timeText(adc.totalUs)}</td><td>{adc.totalLsb?.toFixed(4) ?? '未确认'}</td><td>{status(adc.totalLsb, fine?.totalLsb)}</td></tr>
    </tbody></table></div>
    {fine && <p className="plot-note">减半步长核对：动态 ½ LSB 建立 {timeText(fine.dynamicUs)}，采集后动态/总误差上界 {fine.dynamicLsb?.toFixed(4) ?? '未确认'} / {fine.totalLsb?.toFixed(4) ?? '未确认'} LSB。两个步长的验收结论不一致时标为“步长敏感”。</p>}
    <p className="plot-note">在完整求解采样上寻找最后一次越界，要求此后直到 20 μs 窗口结束都保持在误差带内。采集后误差上界包含后续振铃；尾部未稳定则不确认建立。动态口径假定已校准静态偏差，总误差口径包含该偏差。本次仅验收 {stimulusText(stimulus)}；满量程电压用于定义 LSB，修改满量程不会改变输入激励，也未验证噪声或其他输入基线下的失调。</p>
    {!step.finalConfirmed && <p className="notice">窗口尾部仍有变化，不能把最后一个采样值当成最终值；尾部峰峰值 {(step.tailSpanV * 1e6).toFixed(2)} μV。</p>}
  </div>;
}

export function OperatingPointModel({ result, onDownload }: { result: SpiceResult; onDownload: () => void }) {
  const linear = result.linear;
  return <div className="measurement-section">
    <h3>MOS 工作点 → 小信号等效模型</h3>
    {linear && <><p className="measurement-verdict">提取网络与 MOS AC 核对 · 最大幅度差 {linear.maxGainErrorDb.toExponential(2)} dB · 最大相位差 {linear.maxPhaseErrorDeg.toExponential(2)}°</p><p className="plot-note">每个 MOS 保留 gm、gmbs、gds、结电导及 Cgs/Cgd/Cgb/Cbd/Cbs，电流镜和尾节点也参与求解。核对电压注入回路与单位反馈的全部频点。这是当前偏置附近的完整小信号模型；上方固定 gm-R-C 推导模型仍为独立实验。</p></>}
    <div className="table-scroll"><table aria-label="MOS 工作点"><thead><tr><th>MOS</th><th>|ID| / μA</th><th>gm / μS</th><th>ro / kΩ</th><th>Cgs / fF</th><th>Cgd / fF</th><th>饱和余量 / V</th><th>工作区</th></tr></thead><tbody>{result.devices?.map(m => <tr key={m.id}><td>{m.id} · {m.type}</td><td>{(Math.abs(m.current) * 1e6).toFixed(3)}</td><td>{(m.gm * 1e6).toFixed(2)}</td><td>{m.gds > 0 ? (1e-3 / m.gds).toFixed(2) : '∞'}</td><td>{(m.cgs * 1e15).toFixed(2)}</td><td>{(m.cgd * 1e15).toFixed(2)}</td><td>{m.margin.toFixed(4)}</td><td>{m.region}</td></tr>)}</tbody></table></div>
    <details><summary>查看端子电压与节点电容</summary><div className="table-scroll"><table aria-label="MOS 端子电压"><thead><tr><th>MOS</th><th>|VGS| / V</th><th>|VDS| / V</th><th>|VDSAT| / V</th></tr></thead><tbody>{result.devices?.map(m => <tr key={m.id}><td>{m.id}</td><td>{Math.abs(m.vgs).toFixed(4)}</td><td>{Math.abs(m.vds).toFixed(4)}</td><td>{Math.abs(m.vdsat).toFixed(4)}</td></tr>)}</tbody></table></div><p className="plot-note">节点电容为 C 矩阵对角项，即连接该节点的所有电容之和，包含 Cc/CL；没有进行 Miller 倍增：{linear?.nodeCaps.map(n => `${n.node}=${n.pf.toFixed(4)} pF`).join('；')}。</p></details>
    {linear && <button onClick={onDownload}>下载工作点等效网表</button>}
  </div>;
}
