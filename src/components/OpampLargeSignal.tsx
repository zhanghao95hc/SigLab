import type { SpiceResult } from '../spiceTypes';
import { stimulusText } from '../mosStimulus';
import { timeText } from './OpampMeasurements';
const rate = (v: number | null | undefined) => v == null ? '未确认' : v.toFixed(3);
export function OpampLargeSignal({ result }: { result: SpiceResult }) {
  const a = result.largeSignal, b = result.convergence?.fineLargeSignal;
  if (!a) return null;
  const rates = [['10–90% 平均斜率', a.edge.averageVus, b?.edge.averageVus], ['沿输入方向的峰值斜率', a.edge.peakForwardVus, b?.edge.peakForwardVus], ['反向回摆的峰值斜率', a.edge.peakReverseVus, b?.edge.peakReverseVus]] as const;
  const checked = [...rates, ['Cc 峰值电流', a.cc.peakAbsA, b?.cc.peakAbsA], ['CL 峰值电流', a.cl.peakAbsA, b?.cl.peakAbsA]] as const;
  const sensitive = checked.flatMap(([label, x, y]) => x != null && y != null && Math.max(Math.abs(x), Math.abs(y)) > 0 && Math.abs(x - y) / Math.max(Math.abs(x), Math.abs(y)) > .01 ? [label] : []);
  return <div className="measurement-section large-signal-measurement"><h3>大信号边沿与电容充放电</h3><p className="measurement-verdict">{stimulusText(result.stimulus)}</p>
    <div className="table-scroll"><table aria-label="大信号边沿测量"><thead><tr><th>测量 · 绝对值</th><th>{result.convergence?.stepNs ?? .5} ns / V·μs⁻¹</th><th>{result.convergence?.halfStepNs ?? .25} ns / V·μs⁻¹</th></tr></thead><tbody>{rates.map(([name, x, y]) => <tr key={name}><td>{name}</td><td>{rate(x)}</td><td>{rate(y)}</td></tr>)}</tbody></table></div>
    {sensitive.length > 0 && <p className="notice" role="status">步长敏感：{sensitive.join('、')}。两次测量相对差超过 1%（以较大绝对值为分母），这些指标尚未确认网格收敛；请结合波形、输入边沿及更细步长复查。</p>}
    <p className="plot-note">首次穿越本次最终输出增量的 10% / 90%：{timeText(a.edge.t10Us)} / {timeText(a.edge.t90Us)}。未确认终值、未到达或输出方向错误时不报告平均斜率。峰值斜率包含振铃，不等同于压摆率 SR；判断电流受限的压摆段，应逐步增大输入幅度、缩短输入边沿，并观察输出近似线性段及电容电流平台。小阶跃和慢输入边沿的平均斜率不能用作 SR 额定值。</p>
    <div className="table-scroll"><table aria-label="电容电流与电荷核对"><thead><tr><th>电容</th><th>|I|峰值 / μA · 粗 / 细</th><th>∫I dt / pC · 粗 / 细</th><th>C·ΔV / pC</th><th>电荷差 / fC · 粗 / 细</th></tr></thead><tbody>{(['cc', 'cl'] as const).map(key => <tr key={key}><td>{key === 'cc' ? 'Cc' : 'CL'}</td><td>{(a[key].peakAbsA * 1e6).toFixed(3)} / {b ? (b[key].peakAbsA * 1e6).toFixed(3) : '未确认'}</td><td>{(a[key].chargeC * 1e12).toFixed(5)} / {b ? (b[key].chargeC * 1e12).toFixed(5) : '未确认'}</td><td>{(a[key].voltageChargeC * 1e12).toFixed(5)}</td><td>{(a[key].chargeErrorC * 1e15).toFixed(4)} / {b ? (b[key].chargeErrorC * 1e15).toFixed(4) : '未确认'}</td></tr>)}</tbody></table></div>
    <p className="plot-note">电流直接读取 ngspice 保存的 @cc[i] / @cl[i]，正向均从 Vout 流入电容：Cc → {result.params.mode ? 'vb' : 'v₁'}，CL → VSS。积分从阶跃起点到窗口末端，Cc 的 ΔV 使用两端电压差。测量在抽稀前完成；电流向量与数值导数的离散时刻可能有差异，以上同时展示减半步长和 Q=C·ΔV 核对。Cc 另一端也在运动，不能把 I(Cc)/Cc 直接当作输出 SR。</p>
  </div>;
}
