import type { Params } from '../models';
import type { opampModel } from '../opamp';
type Model = ReturnType<typeof opampModel>;
export function OpampComparison({ params, miller, ahuja }: { params: Params; miller: Model; ahuja: Model }) {
  const time = (m: Model) => m.settling === null ? '> 50 μs' : `${m.settling.toFixed(3)} μs`;
  return <section className="panel compensation-comparison"><h2>同条件对比 · Miller / Ahuja</h2>
    <p>共享 Cc = {params.cc} pF、CL = {params.cl} pF 和相同 gm₁、gm₂、R₁、R₂、寄生电容；Ahuja 额外使用 gmB = {params.gmb} mS 的电流缓冲器。这里比较电气响应，未约束相同总功耗。</p>
    <div className="table-scroll"><table aria-label="补偿指标对比"><thead><tr><th>指标</th><th>普通 Miller</th><th>Ahuja</th></tr></thead><tbody>
      <tr><td>相位裕度</td><td>{miller.pm.toFixed(1)}°</td><td>{ahuja.pm.toFixed(1)}°</td></tr>
      <tr><td>0 dB 交越频率</td><td>{(miller.unity / 1e3).toFixed(1)} kHz</td><td>{(ahuja.unity / 1e3).toFixed(1)} kHz</td></tr>
      <tr><td>阶跃超调</td><td>{miller.overshoot.toFixed(2)}%</td><td>{ahuja.overshoot.toFixed(2)}%</td></tr>
      <tr><td>2% 建立时间</td><td>{time(miller)}</td><td>{time(ahuja)}</td></tr>
      <tr><td>补偿路径零点</td><td>RHP · {(miller.zeroHz / 1e6).toFixed(3)} MHz</td><td>LHP · {(ahuja.zeroHz / 1e6).toFixed(3)} MHz</td></tr>
      <tr><td>闭环稳定性（Routh）</td><td>{miller.stable ? '稳定' : '不稳定'}</td><td>{ahuja.stable ? '稳定' : '不稳定'}</td></tr>
    </tbody></table></div>
    <p className="comparison-verdict">当前 Ahuja 的相位裕度比 Miller {ahuja.pm >= miller.pm ? '高' : '低'} {Math.abs(ahuja.pm - miller.pm).toFixed(1)}°。
      {ahuja.settling !== null && miller.settling !== null ? `建立时间${ahuja.settling < miller.settling ? '更短' : ahuja.settling > miller.settling ? '更长' : '相同'}（${time(ahuja)} / ${time(miller)}，Ahuja / Miller）。` : '至少一种响应未在观察窗口内建立。'}相位裕度更大不代表建立时间一定更短。</p>
    {(miller.crossings.length > 1 || ahuja.crossings.length > 1) && <p className="notice">存在多个向下的 0 dB 交越点，表中报告最小相位裕度及其频率。闭环稳定性另用特征多项式的 Routh 条件检查。</p>}
    <details><summary>为什么不同，以及各自付出什么代价？</summary><p>普通 Miller 将 Cc 直接跨接第二级，形成极点分离，也允许信号通过电容前馈，产生右半平面零点；本实验 Rz = 0。Ahuja 将 Cc 接到低阻缓冲输入，并把补偿电流单向送回第一级，切断这条前馈路径。理想缓冲极限无有限零点；这里有限 Rin 和 Cb 会引入左半平面零点及第三极点，不能简单地删除 Miller 零点后沿用原来的两个极点。</p><p>Miller 结构简单；Ahuja 要增加共栅/共源共栅电流缓冲及偏置，实际需要核算电流、噪声、余量和寄生。PSRR 的潜在改善可参考原始论文，本模型没有电源注入与噪声支路，不给出对应数值。试试 CL = 1 pF、Cc = 5 pF，再把 gmB 降到 0.005 mS，观察“相位裕度更高”与“响应更快”何时不再一致。</p></details>
    <p className="muted">25 ns 采样、0～50 μs 归一化小信号阶跃；超调与建立时间为该网格上的测量值。青色为 Miller，琥珀色为 Ahuja。</p>
  </section>;
}
