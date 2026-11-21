import { defaultMosStimulus, stimulusText, validateMosStimulus } from '../mosStimulus';
import type { MosStimulus } from '../mosStimulus';
import { NumericParameter } from './NumericParameter';
export function MosStimulusControls({ stimulus, onStimulus, disabled }: { stimulus: MosStimulus; onStimulus: (s: MosStimulus) => void; disabled: boolean }) {
  const sign = Math.sign(stimulus.stepMv), amplitude = Math.abs(stimulus.stepMv);
  // Dynamic bounds keep every accepted input and its endpoint inside the supply rails.
  const amplitudeMax = Math.min(1000, (sign > 0 ? 3.1 - stimulus.baselineV : stimulus.baselineV - .2) * 1000);
  return <div className="measurement-section mos-stimulus"><h3>输入激励 · 小信号与大信号</h3>
    <div className="mos-design-grid">
      <label>输入基线<span><NumericParameter label="MOS 输入基线" min={sign < 0 ? .2 + amplitude / 1000 : .2} max={sign > 0 ? 3.1 - amplitude / 1000 : 3.1} value={stimulus.baselineV} disabled={disabled} onValue={baselineV => onStimulus(validateMosStimulus({ ...stimulus, baselineV }))}/>V</span></label>
      <label>阶跃方向<select aria-label="MOS 阶跃方向" value={sign} disabled={disabled} onChange={e => { const direction = Number(e.target.value); const baselineV = direction > 0 ? Math.min(3.099, stimulus.baselineV) : Math.max(.201, stimulus.baselineV); const headroom = direction > 0 ? 3.1 - baselineV : baselineV - .2; onStimulus(validateMosStimulus({ ...stimulus, baselineV, stepMv: direction * Math.min(amplitude, Math.max(1, headroom * 1000)) })); }}><option value={1}>上升 ↑</option><option value={-1}>下降 ↓</option></select></label>
      <label>阶跃幅度<span><NumericParameter label="MOS 阶跃幅度" min={1} max={Math.max(1, Number(amplitudeMax.toFixed(9)))} value={amplitude} disabled={disabled} onValue={v => onStimulus(validateMosStimulus({ ...stimulus, stepMv: sign * v }))}/>mV</span></label>
      <label>输入边沿时间<span><NumericParameter label="MOS 输入边沿时间" min={1} max={1000} value={stimulus.riseNs} disabled={disabled} onValue={riseNs => onStimulus(validateMosStimulus({ ...stimulus, riseNs }))}/>ns</span></label>
    </div><p className="measurement-verdict">{stimulusText(stimulus)}</p>
    <div className="button-row"><button disabled={disabled} onClick={() => onStimulus({ ...defaultMosStimulus })}>10 mV 小阶跃</button><button disabled={disabled} onClick={() => onStimulus({ ...defaultMosStimulus, stepMv: 500 })}>+500 mV 大阶跃</button><button disabled={disabled} onClick={() => onStimulus({ ...defaultMosStimulus, stepMv: -500 })}>−500 mV 大阶跃</button></div>
    <p className="plot-note">阶跃从 1 μs 开始，观察到 21 μs。基线用于 DC 工作点和 AC 线性化；幅度与边沿只改变瞬态。采集时间从边沿起点计时，包含输入爬升。方向切换若触及边界会收缩幅度，必要时微调基线以保留至少 1 mV 阶跃。输入范围并不保证 MOS 输入共模、输出摆幅或饱和条件，请检查实际响应。</p>
  </div>;
}
