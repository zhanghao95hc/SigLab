import { useSessionState } from '../useSessionState';
import { useState } from 'react';
import type { Params } from '../models';
import { defaults } from '../models';
import type { SramRow } from '../sram';

export const sramCases: { title: string; patch: Params; expected: string }[] = [
  { title: '读 1 · 参考', patch: { mode: 1 }, expected: 'BLB 放电，QB 短时抬升；Q 应保持 1。' },
  { title: '读 0 · 对称性', patch: { mode: 1, initial: 0, data: 1 }, expected: 'BL 放电，Q 短时抬升；差分符号应反转。' },
  { title: '写 0 · 翻转', patch: { mode: 2 }, expected: 'BL 被拉低，Q 下降，QB 再生升高；WL 关闭后 Q=0。' },
  { title: '写 1 · 翻转', patch: { mode: 2, initial: 0, data: 1 }, expected: 'BLB 被拉低，QB 下降，Q 再生升高；WL 关闭后 Q=1。' },
  { title: '写失败 · 强上拉', patch: { mode: 2, pu: 4, pg: .5 }, expected: '访问管不足以战胜上拉；WL 关闭后回到原值。' },
  { title: '读太短 · 大位线', patch: { mode: 1, cbl: 500, pulse: .2, sense: 150 }, expected: '数据仍可能保持，但本次 WL 窗口内达不到 150 mV。' },
];
const methods = [
  { title: '搭建与保持', goal: '先证明测试平台和初始状态正确，再讨论速度。', steps: ['核对六管 D/G/S/B、VDD/VSS、Q/QB 的交叉连接；体端固定，源漏电气角色可随电压变化。', '明确 Q/QB 节点电容、每根位线负载、模型版本、供电和温度。这里是教学 LEVEL 1，不能拿宽度直接代替工艺电流。', '把 WL=0、写使能=0，给 Q/QB 指定互补初值，先运行保持，再交换初值重跑。', '本页 .ic + tran … uic 指定启动电压；.nodeset 只帮助 DC 迭代。二者都不证明实际上电会进入指定状态。', '检查 Q/QB 是否恢复到有效轨；真实保持仿真另需包含漏电、电源跌落和噪声注入。'], probes: 'Q、QB、WL、VDD；必要时保存每个管的 ID、VGS/VDS。', error: '两个节点同时停在中间电平：先检查接线、初值和对称亚稳点，避免靠放宽收敛容差掩盖问题。' },
  { title: '瞬态读', goal: '同时验收数据不被破坏，以及规定时间内能形成足够差分。', steps: ['关闭写驱动；先把两根位线预充到 VDD，再均衡。预充不足的残留差分会变成感测误差。', '释放预充后留出死区，再打开 WL。主实验 PRE 为高有效理想开关控制；辅助 PMOS 实验 PREb 为低有效。', '存 1 时 BLB 下降，存 0 时 BL 下降；检查原低存储节点的峰值与最终状态。', '以 WL 上升到 50% 的 1.01 ns 为基准，只在有效窗口内检测正确方向的位线差分，未达到就报告未达到。', '感测使能还需位线建立裕量；本页门限不是实际感测器的失调统计值。另到辅助实验改变差分、阈值失配及 SAE。'], probes: 'PRE、WL、Q/QB、BL/BLB、BL−BLB；系统测试还需 SAE 和 DOUT。', error: '只看 |BL−BLB| 可能接受反方向数据；只看最终 Q 正确，也可能遗漏过慢读出。' },
  { title: '瞬态写', goal: '区分节点短时下降、反馈真正翻转，以及字线关闭后保持。', steps: ['先做 1→0，再做 0→1；相同值写入只验收保持，不产生“翻转延迟”。', '先关闭预充，再使互补数据与写驱动就绪，然后升高 WL；数据必须覆盖整个写入窗口。', '观察被拉低节点和对侧再生节点。主实验翻转时间要求两者都跨过 50% VDD，且最终达到目标有效电平。', '先关闭 WL，再撤销写驱动，避免释放位线时把单元重新带回旧值。继续观察超过 1 ns 的保持区间。', '逐次缩短字线脉宽、增强上拉或减弱访问管，找到成功/失败边界。真实最小脉宽还需不同 PVT 与失配样本验证。'], probes: 'WE、D/DB、WL、BL/BLB、Q/QB、供电电流。', error: '短时 Q 穿越 50% 不等于成功；窗口结束后回弹或对侧未恢复都应保留为失败。' },
  { title: 'DC 与 SNM', goal: '让测试偏置和指标定义可复现，避免混淆静态与动态。', steps: ['保持 VTC：WL=0，打开反相器反馈，用独立输入电压从 0 扫到 VDD。读 VTC：WL、两根位线固定为 VDD。', '两条反相器 VTC 交换横纵坐标后叠加，横纵轴必须采用相同电压尺度。', '对每个叶瓣求可容纳的最大正方形，取较小边长定义该偏置下的 SNM；不能量图上垂直间距代替。', '本页 301 点 VTC 用于模型核对，没有执行自动 SNM 拟合。若正式提取，应加密转折区并报告步长、插值和左右叶瓣。', '写能力另用规定偏置的位线 DC 扫描或动态最小脉宽测试；先说明扫描哪根位线、WL 和对侧位线如何固定。'], probes: 'Vin、Vout、偏置 WL/BL/BLB；保存完整 DC 表及测试网表。', error: '读低节点峰值、VM−Qlow、写翻转时间和 SNM 是不同指标，不可互换。' },
  { title: '收敛与签核', goal: '把数值可信度、单元功能和工艺良率分开验证。', steps: ['先采用合理的电压/电荷容差和最大步长，确认仿真没有提前中止；读取 stdout/stderr。', '把最大步长从 2 ps 减到 1 ps，对完整波形插值比较，关注峰值、极性及截止时间附近的结论。仍敏感时继续细化，不能仅比较抽稀曲线。', '真实 PDK 下扫 VDD、温度、器件角与位线寄生；保持、读、写的最坏角不一定相同。', 'Monte Carlo 需启用有依据的器件失配，报告样本数、随机种子、失败定义及置信区间；对称模型中手动改变一个 VTH 只是敏感性实验。', '数组还需覆盖半选、列复用、相邻位耦合、连续读写、地址变化、供电压降、感测回踢和辅助时序。最后以布局寄生重跑。'], probes: '完整参数、模型/仿真器版本、激励、原始日志、完整测量和失败样本。', error: '网格差小只说明本模型在本次条件下数值接近；不代表已经通过 PVT、统计良率或芯片签核。' },
];

export function SramGuide({ onParams }: { onParams: (p: Params) => void }) {
  const [method, setMethod] = useSessionState("SramGuide:SramGuide:method", 0), [loaded, setLoaded] = useSessionState("SramGuide:SramGuide:loaded", '');
  const m = methods[method];
  return <section className="panel sram-guide" id="sram-guide" tabIndex={-1} aria-label="SRAM 仿真方法"><div className="panel-title"><h2>如何搭测试平台、看波形和下结论</h2><span className="region">仿真手册</span></div>
    <p>选择案例会载入整组参考参数。然后到对应子页观察即时波形或运行六管 SPICE。</p>
    <div className="sram-case-grid">{sramCases.map(c => <button key={c.title} onClick={() => { onParams({ ...defaults.sram, ...c.patch }); setLoaded(c.title + '：' + c.expected); }}><strong>{c.title}</strong><span>{c.expected}</span></button>)}</div>
    {loaded && <p role="status" className="success-line">已载入 {loaded}</p>}
    <div className="button-row"><a href="#sram/lab/core">观察单元电路与波形</a><a href="#sram/lab/spice">打开六管 SPICE</a></div>
    <div className="plot-tabs" role="group" aria-label="SRAM 仿真方法分类">{methods.map((v, i) => <button key={v.title} aria-pressed={method === i} className={method === i ? 'active' : ''} onClick={() => setMethod(i)}>{v.title}</button>)}</div>
    <h3>{m.title} · {m.goal}</h3><ol>{m.steps.map(s => <li key={s}>{s}</li>)}</ol><p><strong>探针：</strong>{m.probes}</p><p className="notice"><strong>常见误判：</strong>{m.error}</p>
    <details><summary>测试平台与网表命令对照</summary><div className="table-scroll"><table><thead><tr><th>命令 / 元件</th><th>本页用途</th><th>使用边界</th></tr></thead><tbody>
      <tr><td>.model / M…</td><td>器件模型、端子和尺寸</td><td>模型来源决定物理适用性</td></tr><tr><td>PWL / CBL</td><td>控制边沿、数据时序和负载</td><td>真实边沿与寄生应来自设计约束</td></tr><tr><td>.ic / uic</td><td>指定启动状态并跳过 DC 工作点</td><td>不等同于随机上电或 DC 保持验证</td></tr><tr><td>tran / TMAX</td><td>瞬态数值积分，限定最大步长</td><td>保存点间隔不等于内部最大步长</td></tr><tr><td>dc VTEST</td><td>独立反相器 VTC 副本</td><td>不是闭环单元动态波形</td></tr><tr><td>wrdata / i(VDD)</td><td>输出完整探针，供电电流取负号为送出</td><td>外围理想源供能未全部计入 VDD</td></tr>
    </tbody></table></div></details>
  </section>;
}
export function SramWaveGuide({ params: p, rows }: { params: Params; rows: SramRow[] }) {
  const [time, setTime] = useSessionState("SramGuide:SramWaveGuide:time", 1.05);
  const t = Math.min(time, rows.at(-1)![0]), row = rows.reduce((a, b) => Math.abs(a[0] - t) <= Math.abs(b[0] - t) ? a : b);
  const phase = p.mode === 0 ? '保持：访问管始终关闭，节点由反馈维持。' : row[0] < .8 ? '预充：两根位线恢复高电平，WL 低。' : row[0] < 1 ? p.mode === 2 && row[0] >= .9 ? '数据准备：位线已被钳位为目标值，WL 尚未上升。' : '死区：预充已释放，WL 尚未打开。' : row[0] <= 1.04 + p.pulse ? p.mode === 1 ? '读窗口：原低节点短时抬升，对应位线放电并形成差分。' : '写窗口：位线施加目标值，节点与反馈竞争。' : '恢复：WL 已关断，检查单元是否恢复并保持正确数据。';
  return <div className="sram-wave-guide"><h3>沿时间轴读波形</h3><label>观察时刻 · {row[0].toFixed(3)} ns<input type="range" aria-label="SRAM 波形观察时刻" min="0" max={rows.at(-1)![0]} step=".001" value={t} onChange={e => setTime(Number(e.target.value))}/></label>
    <div className="button-row">{[.4, .9, 1.05, 1.02 + p.pulse, 1.3 + p.pulse].map(v => <button key={v} onClick={() => setTime(v)}>{v.toFixed(2)} ns</button>)}</div>
    <output aria-label="SRAM 波形游标读数">Q {row[1].toFixed(3)} V · QB {row[2].toFixed(3)} V · BL {row[3].toFixed(3)} V · BLB {row[4].toFixed(3)} V · WL {row[5].toFixed(3)} V · ΔBL {((row[3] - row[4]) * 1000).toFixed(1)} mV</output><p>{phase}</p>
    <details><summary>读写波形的四个检查点</summary><ol><li>边沿前：位线是否预充/均衡，写数据是否提前就绪？</li><li>边沿后：先变化的是哪根位线、哪个存储节点，极性是否符合初值？</li><li>有效窗口：读门限何时达到，写节点是否真正再生，是否超时？</li><li>WL 关闭后：新/旧目标状态是否保持？本平台只做一次访问，末尾没有再次预充。</li></ol></details>
  </div>;
}
