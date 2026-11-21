import { compensationName } from '../opamp';
import { defaultMosStimulus } from '../mosStimulus';
import type { SpiceResult } from '../spiceTypes';
export function MosLinearTransient({ results }: { results: SpiceResult[] }) {
  const measured = results.filter(r => r.linear?.deviation);
  if (!measured.length) return null;
  return <div className="measurement-section"><h3>工作点线性瞬态对照</h3><p className="plot-note">冻结本次工作点的 gm、gmb、gds 与寄生电容，用独立 ngspice 网络施加相同输入增量。比较 MOS 输出增量与线性预测；两条曲线都以各自初始值为零。</p>
    <div className="table-scroll"><table aria-label="MOS 与工作点线性瞬态偏差"><thead><tr><th>补偿</th><th>最大波形差 / mV</th><th>占输入幅度</th><th>窗口末差 / mV · MOS−线性</th><th>MOS 粗细步长最大波形差 / mV</th></tr></thead><tbody>{measured.map(r => { const d = r.linear!.deviation!; return <tr key={r.params.mode}><td>{compensationName(r.params.mode)}</td><td>{(d.maxAbsV * 1000).toFixed(4)}</td><td>{(d.maxAbsV / Math.abs((r.stimulus ?? defaultMosStimulus).stepMv) * 1e5).toFixed(3)}%</td><td>{(d.finalDifferenceV * 1000).toFixed(5)}</td><td>{r.convergence?.waveformDeltaV == null ? '未确认' : (r.convergence.waveformDeltaV * 1000).toFixed(4)}</td></tr>; })}</tbody></table></div>
    <p className="plot-note">从阶跃起点到 20 μs，在两组完整求解时刻的并集上做线性插值后取最大差；抽稀前测量。线性预测使用本档基础步长，右列以减半步长估计 MOS 的步长敏感性。偏差包含器件参数随信号变化的影响和数值误差，不等同于 THD 或压摆率。先减小输入幅度验证局部近似，再比较大阶跃；若粗细波形差较大，应先加密步长。</p>
  </div>;
}
