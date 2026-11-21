import { useSessionState } from '../useSessionState';
import { useEffect, useMemo, useState } from 'react';
import { Download, FlaskConical, Play, RotateCcw } from 'lucide-react';
import { cmfbBehavior, cmfbDefaults, cmfbParameters, cmfbRanges, validateCmfb, cmfbLectureUrl } from '../cmfb';
import type { CmfbConfig, CmfbSpiceResult } from '../cmfb';
import { makeCmfbNetlist } from '../cmfbNetlist';
import { download, readStored, writeStored } from '../storage';
import type { SpiceConnection } from '../spiceConnection';
import { spiceStatusLabels } from '../spiceConnection';
import { SpiceConnectionNotice } from './SpiceConnectionNotice';
import { SpiceLog } from './SpiceLog';
import { postSimulation, SimulationRequestError } from '../simulationRequest';
import { NumericParameter } from './NumericParameter';
import { CmfbMotion } from './LessonMotion';
import { CmfbSchematic } from './CmfbSchematic';
import { Plot as BasePlot } from './Plot';

function Plot(props: Parameters<typeof BasePlot>[0]) {
  return <><div className="legend">{props.series.map(s => <span key={s.label}><i style={{ borderColor: s.color, borderStyle: s.dashed ? 'dashed' : 'solid' }}/>{s.label}</span>)}</div><BasePlot {...props}/></>;
}

const green = 'var(--trace-primary)', orange = 'var(--trace-secondary)', blue = 'var(--trace-blue)', grey = 'var(--trace-reference)';
const discoveries: { title: string; patch: Partial<CmfbConfig>; explanation: string }[] = [
  { title: '共模偏移会被拉回吗', patch: {}, explanation: '先看 150 mV 扰动怎样逐拍收敛，再比较有限增益留下的约 16.7 mV 残差。稳定不等于误差为零。' },
  { title: '差模为什么串进共模', patch: { mismatchPct: 5 }, explanation: '与参考案例只差 ε=5%。匹配电容能抵消差模，失配后出现 ε·vd/2 项，稳态共模随差模周期起伏。' },
  { title: '增益越大越好吗', patch: { gain: 40 }, explanation: '与参考案例只差 Acm=40。离散极点模超过 1，轨迹触及限幅；有限输出范围使波形有界，不能据此称环路稳定。' },
];
const fields: [keyof CmfbConfig, string, string][] = [
  ['csPf', '每支感测电容 Cs', 'pF'], ['holdPf', '偏置保持电容 Ch', 'pF'], ['cmStepMv', '输出共模扰动 d', 'mV'], ['diffMv', '差模峰值幅度', 'mV'], ['gain', '行为共模增益 Acm', 'V/V'], ['tauCycles', '行为对象时间常数', '周期'],
  ['mismatchPct', '感测电容不对称 ε', '%'], ['parasiticPf', 'Vfb 寄生 Cp', 'pF'], ['deadPct', '每段死区 δ/T', '%'], ['fsKHz', '时钟频率', 'kHz'], ['ronOhm', '开关 Ron', 'Ω'], ['chargeFc', '每拍显式注入 Q', 'fC'], ['cmrefV', '共模参考 VCMref', 'V'],
];
export function ScCmfbLab({ connection }: { connection: SpiceConnection }) {
  const [c, setC] = useSessionState("ScCmfbLab:ScCmfbLab:c", () => readStored('sc-cmfb-v1', { ...cmfbDefaults }, validateCmfb));
  const [discovery, setDiscovery] = useSessionState("ScCmfbLab:ScCmfbLab:discovery", -1);
  const [backup, setBackup] = useSessionState<CmfbConfig | null>("ScCmfbLab:ScCmfbLab:backup", () => readStored('cmfb-discovery-backup-v1', null, v => v === null ? null : validateCmfb(v)));
  const [tab, setTab] = useSessionState("ScCmfbLab:ScCmfbLab:tab", 0), [phase, setPhase] = useSessionState("ScCmfbLab:ScCmfbLab:phase", 1), [error, setError] = useSessionState("ScCmfbLab:ScCmfbLab:error", '');
  const [inputRevision, setInputRevision] = useSessionState("ScCmfbLab:ScCmfbLab:inputRevision", 0);
  const [busy, setBusy] = useSessionState("ScCmfbLab:ScCmfbLab:busy", false), [result, setResult] = useSessionState<CmfbSpiceResult | null>("ScCmfbLab:ScCmfbLab:result", null), [failureLog, setFailureLog] = useSessionState<string | null>("ScCmfbLab:ScCmfbLab:failureLog", null), [runAt, setRunAt] = useSessionState("ScCmfbLab:ScCmfbLab:runAt", '');
  const [runFailed, setRunFailed] = useSessionState("ScCmfbLab:ScCmfbLab:runFailed", false);
  const p = useMemo(() => cmfbParameters(c), [c]), rows = useMemo(() => cmfbBehavior(c), [c]), netlist = useMemo(() => makeCmfbNetlist(c), [c]);
  const clipped = rows.some(r => r.clipped), last = rows.at(-1)!, stale = result !== null && JSON.stringify(result.config) !== JSON.stringify(c);
  useEffect(() => { writeStored('sc-cmfb-v1', c); }, [c]);
  useEffect(() => { writeStored('cmfb-discovery-backup-v1', backup); }, [backup]);
  function update(key: keyof CmfbConfig, value: number) { try { setC(validateCmfb({ ...c, [key]: value })); setError(''); } catch (e) { setError((e as Error).message + ' 已保留上次有效配置。'); setInputRevision(v => v + 1); } }
  const controls = (entries: typeof fields) => <div className="cmfb-controls">{entries.map(([key, label, unit]) => <label key={key}>{label} / {unit}<NumericParameter key={inputRevision} label={'CMFB ' + label} value={c[key]} min={cmfbRanges[key][0]} max={cmfbRanges[key][1]} disabled={busy} onValue={v => update(key, v)}/></label>)}</div>;
  async function simulate() {
    setBusy(true); setError(''); setRunFailed(false); setResult(null); setFailureLog(null); setRunAt(new Date().toISOString());
    try {
      setResult(await postSimulation<CmfbSpiceResult>('/api/cmfb', { config: c }, { timeoutMs: 40000 }));
    } catch (e) { setFailureLog(e instanceof SimulationRequestError ? e.log : null); setRunFailed(true); setError(e instanceof Error ? e.message : '本地服务请求失败'); } finally { setBusy(false); }
  }
  return <section className="panel cmfb-lab" aria-label="开关电容共模反馈实验"><div className="panel-title"><h2>专题 · 开关电容共模反馈 SC-CMFB</h2><span className="region">全差分输出的另一条环路</span></div>
    <p>差模反馈控制 Vout+−Vout−，共模反馈控制 (Vout++Vout−)/2。这里采用双感测电容、预充参考与偏置保持电容的教学电路，逐步观察电荷怎样变成共模偏置。</p>
    <div className="cmfb-discoveries" role="group" aria-label="CMFB 发现实验">{discoveries.map((d, i) => <button key={d.title} disabled={busy} aria-pressed={discovery === i} onClick={() => { setBackup(v => v || { ...c }); setC(validateCmfb({ ...cmfbDefaults, ...d.patch })); setTab(1); setDiscovery(i); setError(''); }}><span>试一试 {i + 1}</span><strong>{d.title}</strong></button>)}</div>
    {discovery >= 0 && <p className="notice">{discoveries[discovery].explanation}{JSON.stringify(c) !== JSON.stringify({ ...cmfbDefaults, ...discoveries[discovery].patch }) && ' 当前参数已改变，这段说明对应所选案例的参考配置。'}案例只运行逐拍行为模型；开关级 SPICE 需另行点击运行。</p>}
    {backup && <button className="text-button" disabled={busy} onClick={() => { setC(backup); setBackup(null); setDiscovery(-1); setError(''); }}>恢复尝试案例前的 CMFB 参数</button>}
    <div className="plot-tabs" role="group" aria-label="SC-CMFB 内容">{['电路与相位', '闭环逐拍', '电荷推导', '开关级 SPICE'].map((v, i) => <button key={v} className={tab === i ? 'active' : ''} aria-pressed={tab === i} onClick={() => setTab(i)}>{v}</button>)}</div>
    {controls(fields.slice(0, 6))}<details className="cmfb-advanced"><summary>失配、寄生、时钟与开关参数</summary>{controls(fields.slice(6))}<p className="muted">Ron、fs 与死区用于开关级 SPICE。逐拍闭环假设两相充分建立，时间常数以周期为单位；这三个参数不自动改变其极点。Q 是 φ2 断开后显式注入的电荷，不是 MOS 自动产生的注入量。</p></details>
    <div className="button-row"><button disabled={busy} onClick={() => { setC({ ...cmfbDefaults }); setError(''); }}><RotateCcw size={14}/>恢复 CMFB 默认值</button><button onClick={() => download('sc-cmfb-config.json', JSON.stringify({ version: 1, config: c, scope: 'SC-CMFB 教学变体', behavior: rows }, null, 2), 'application/json')}><Download size={14}/>导出配置与逐拍数据</button></div>
    {error && <p className="error-message" role="alert">{error}</p>}
    {tab === 0 && <><div className="diagram-view-switch" role="group" aria-label="CMFB 开关相位">{['死区 · 全断开', 'φ1 · 预充', 'φ2 · 感测'].map((label, i) => <button key={label} aria-pressed={phase === i} className={phase === i ? 'active' : ''} onClick={() => setPhase(i)}>{label}</button>)}</div><CmfbSchematic phase={phase} c={c}/>
      <p className="plot-note">同名 VCMref、Vbias 与 Vfb 是相连的网络。相位按钮显示连接关系；下面是实际非重叠时序。S1–S8 在 SPICE 中为有限 Ron/Roff 的电压控制开关。</p>
      <Plot title="CMFB 非重叠两相时钟" series={[{ label: 'φ1', color: green, points: [{ x: 0, y: 0 }, { x: c.deadPct / 2, y: 0 }, { x: c.deadPct / 2, y: 1 }, { x: 50 - c.deadPct / 2, y: 1 }, { x: 50 - c.deadPct / 2, y: 0 }, { x: 100, y: 0 }] }, { label: 'φ2', color: orange, points: [{ x: 0, y: 0 }, { x: 50 + c.deadPct / 2, y: 0 }, { x: 50 + c.deadPct / 2, y: 1 }, { x: 100 - c.deadPct / 2, y: 1 }, { x: 100 - c.deadPct / 2, y: 0 }, { x: 100, y: 0 }] }]} xLabel="一周期 / %" yLabel="逻辑电平" yDomain={[-.1, 1.2]}/>
      <div className="table-scroll"><table aria-label="CMFB 两相连接"><thead><tr><th>相位</th><th>Cs 顶板</th><th>Cs 底板</th><th>Vfb 状态</th></tr></thead><tbody><tr><td>φ1</td><td>VCMref</td><td>Vbias</td><td>由 Ch+Cp 保持</td></tr><tr><td>φ2</td><td>Vout+ / Vout−</td><td>都接 Vfb</td><td>按电荷守恒更新</td></tr><tr><td>死区</td><td>浮置</td><td>与 Vfb 断开</td><td>显式 Q 注入仅作用于 Ch+Cp</td></tr></tbody></table></div>
      <p className="notice">实际 CMOS 可用互补传输门实现每个 S，NMOS 栅接 φ、PMOS 栅接反相 φ，并保证体端正确连接。这里的网表未仿真传输门阈值损失、信号相关 Ron、寄生或时钟馈通。</p></>}
    {tab === 1 && <><p>闭环行为假设：φ2 先完成电荷共享，再让一个单极点共模对象响应一拍；对象关系为 e → d−Acm·u。Vfb 上升应使输出共模下降，实际尾管或负载控制极性需单独确认。</p>
      <div className="metrics"><div><span>电荷刷新比例 α</span><strong>{p.alpha.toFixed(3)}</strong></div><div><span>局部极点最大模</span><strong>{p.radius.toFixed(3)}</strong></div><div><span>32 拍末共模误差</span><strong>{(last.e * 1000).toFixed(2)} mV</strong></div><div><span>均值线性稳态误差</span><strong>{(p.steadyError * 1000).toFixed(2)} mV</strong></div></div>
      <p className={p.radius < 1 && !clipped ? 'success-line' : 'notice'}>{p.radius < 1 ? '所选逐拍线性模型局部稳定。' : '所选逐拍线性模型局部不稳定。'}{clipped ? ' 轨迹已触及输出余量限幅，不能用其有界性证明收敛。' : ''} 这不是真实 OTA 的相位裕度或 PSS/PAC 结论。</p>
      <Plot title="CMFB 共模闭环逐拍响应" series={[{ label: 'VCMref', color: grey, dashed: true, points: [{ x: 0, y: c.cmrefV }, { x: 32, y: c.cmrefV }] }, { label: '无 CMFB', color: blue, dashed: true, points: [{ x: 0, y: c.cmrefV + c.cmStepMv / 1000 }, { x: 32, y: c.cmrefV + c.cmStepMv / 1000 }] }, { label: '有 CMFB 的 Vcm', color: green, points: rows.map(r => ({ x: r.cycle, y: r.vcm })) }, { label: 'Vfb', color: orange, points: rows.map(r => ({ x: r.cycle, y: r.fb })) }]} xLabel="周期编号" yLabel="电压 / V"/>
      <Plot title="CMFB 差模输出与共模" series={[{ label: 'Vout+', color: green, points: rows.map(r => ({ x: r.cycle, y: r.vp })) }, { label: 'Vout−', color: orange, points: rows.map(r => ({ x: r.cycle, y: r.vn })) }, { label: 'Vcm', color: blue, dashed: true, points: rows.map(r => ({ x: r.cycle, y: r.vcm })) }]} xLabel="周期编号" yLabel="输出 / V"/>
      <p className="notice">实验顺序：先 ε = Q = 0 观察有限增益残差 → ε 改为 5% 观察差模转共模纹波 → 降低 Ch 或提高 Acm 观察极点与振荡 → 增大 Ch 观察刷新变慢。差模为每 8 拍一个周期的余弦，diffMv 定义为两输出之差的峰值。</p></>}
    {tab === 2 && <div className="deep-derivation"><section><h3>从底板总电荷推到感测递推</h3><ol><li>令 u = Vfb−Vbias、e = Vcm−VCMref，Cs+ = Cs(1+ε)、Cs− = Cs(1−ε)。φ1 每只 Cs 的底板电荷为 Cs±(Vbias−VCMref)。</li><li>φ2 两底板与 Vfb 接通，保持电容原有电荷为 (Ch+Cp)u[n]；对合并后的底板节点守恒。</li><li>顶板分别改接 Vcm±vd/2。整理总电荷，得到匹配电容对差模的抵消和失配项。</li></ol><p className="deep-equation">(Ch+Cp+2Cs)u[n+1] = (Ch+Cp)u[n] + 2Cs·e[n] + Cs·ε·vd[n]</p><p className="deep-equation">α = 2Cs/(Ch+Cp+2Cs)；u[n+1] = (1−α)u[n]+α(e[n]+εvd[n]/2)</p><p>当前 α = {p.alpha.toFixed(4)}。若 u[0] = 0、e = 150 mV、ε = 0，默认电容第一次更新为 50 mV，Vfb 从 0.65 V 变为 0.70 V。</p><p className="notice">充分建立假设是这一步推导的前提。φ2 断开后再注入 Q，电压额外变化为 Q/(Ch+Cp)，不能再除以含飞跨 Cs 的总电容。</p></section>
      <section><h3>共模对象、有限 DC 增益与逐拍极点</h3><p className="deep-equation">e[n+1] = ρe[n]+(1−ρ)(d−Acm·u[n+1])；ρ = e^(−1/τcycles)</p><p>先更新感测电荷，再更新对象，因果顺序固定。ε = Q = 0 时稳态 e∞ = d/(1+Acm)，因此有限增益会留下残差；本模型没有额外积分型误差放大器。</p><p className="deep-equation">tr = ρ+1−α−(1−ρ)Acmα；det = ρ(1−α)；λ²−tr·λ+det = 0</p><p>当前极点：{p.poles.map(v => `${v.re.toFixed(4)}${v.im < 0 ? '−' : '+'}j${Math.abs(v.im).toFixed(4)}`).join('，')}。两根模都小于 1 才满足该离散线性模型的局部稳定条件。</p><p className="notice">增加 Cs/Ch 加快感测，也增加逐拍环路作用；增益过大可能振荡。真实 OTA 还有连续极点、开关时变工作点和周期纹波，需先得到周期稳态，再做共模环路 PSS/PAC 或相应采样分析。</p></section>
      <section><h3>连续时间 CMFB 与开关电容 CMFB 的取舍</h3><div className="table-scroll"><table><thead><tr><th>项目</th><th>连续时间感测</th><th>开关电容感测</th></tr></thead><tbody><tr><td>平均值提取</td><td>电阻 / 有源感测，持续工作</td><td>匹配电容电荷共享，定期刷新</td></tr><tr><td>主要代价</td><td>静态负载、噪声、输入范围</td><td>时钟、偏置纹波、采样延迟、kT/C</td></tr><tr><td>匹配误差</td><td>差模泄漏至共模检测</td><td>电容及寄生失配造成 εvd/2 项</td></tr><tr><td>验证关注</td><td>偏置、连续环路、摆幅</td><td>启动、两相建立、周期稳态、采样环路</td></tr></tbody></table></div><p>保持电容增大可减小单拍更新和注入跳变，但启动收敛更慢。死区要避免直通，同时给两个相位留下足够建立时间。Vfb 的实际控制范围还要检查尾管或负载偏置余量。</p></section>
      <p className="muted">延伸阅读：<a href={cmfbLectureUrl} target="_blank" rel="noreferrer">Schreier / Caldwell · ECE1371 Lecture 7，7-43～7-46</a>，涵盖输出共模检测、周期刷新与开关电容反馈。上述电荷方程和逐拍对象为本教程所选教学变体的独立推导。</p></div>}
    {tab === 3 && <div className="cmfb-spice"><h3><FlaskConical size={17}/>开关级传感网络交叉验证</h3><p>固定理想输出共模 VCMref+d，叠加与行为模型相同的 8 拍差模序列。运行 S1–S8、Cs±、Ch、Cp 与显式 Q 注入，验证电荷感测和有限 Ron 建立。此网表未闭合共模对象，不能据此判断整个 OTA 的共模环路稳定性。</p><p>每相可用时间 {(p.phaseTime * 1e9).toFixed(2)} ns；Roff = 10¹² Ω。用每周期 1000 与 2000 个最大步长分别运行，并在每周期末相同的保持窗口采样。</p>
      <div className="button-row"><button className="primary" disabled={busy || connection.status !== 'ready'} onClick={simulate}><Play size={15}/>{busy ? 'SC-CMFB 仿真中…' : '运行 CMFB SPICE'}</button><button onClick={() => download('sc-cmfb.cir', netlist, 'text/plain')}><Download size={14}/>下载 CMFB 网表</button><span role="status">{spiceStatusLabels[connection.status]}</span></div><SpiceConnectionNotice connection={connection}/>
      {stale && <p className="notice" role="status">参数已变化；以下是上次传感网络仿真快照。重新运行后再与当前设置比较。</p>}
      {result && <><div className="metrics"><div><span>理想电荷 / SPICE 最大差</span><strong>{result.maxChargeErrorMv.toPrecision(4)} mV</strong></div><div><span>步长减半最大差</span><strong>{result.maxRefinementMv.toPrecision(4)} mV</strong></div><div><span>最终最大步长</span><strong>{result.maxStepNs.toPrecision(4)} ns</strong></div><div><span>采样周期数</span><strong>{result.samples.length}</strong></div></div>
        <Plot title="SC-CMFB 电荷感测 SPICE 对照" series={[{ label: '充分建立电荷模型', color: orange, points: result.samples.map(r => ({ x: r.cycle, y: r.ideal })) }, { label: 'ngspice 保持窗采样', color: green, dashed: true, points: result.samples.map(r => ({ x: r.cycle, y: r.fb })) }]} xLabel="周期编号" yLabel="Vfb / V"/>
        <p className="notice">步长减半差用于观察数值敏感性；理想电荷差还包含有限 Ron、泄漏和不充分建立的物理偏差。二者不能互相替代。本次不计算瞬态噪声，kT/C 需另做噪声预算。</p>
        <p className="plot-note">{result.waveformNote}</p>
        <div className="button-row"><button onClick={() => download('sc-cmfb-spice.json', JSON.stringify(result, null, 2), 'application/json')}><Download size={14}/>完整结果 JSON</button><button onClick={() => download('sc-cmfb-samples.csv', 'cycle,ngspice_fb_V,ideal_fb_V\n' + result.samples.map(r => [r.cycle, r.fb, r.ideal].join(',')).join('\n'), 'text/csv;charset=utf-8')}><Download size={14}/>保持窗 CSV</button></div>
      </>}
      <SpiceLog key={runAt} lesson="sc-cmfb" log={result?.log ?? failureLog} at={result?.at || runAt} busy={busy} failed={runFailed} stale={stale}/><details className="netlist-preview"><summary>查看 CMFB 完整网表</summary><pre>{netlist}</pre></details>
    </div>}
    {(tab === 0 || tab === 1) && <CmfbMotion key={tab} config={c}/>}
    <p className="plot-note">CMFB 参数独立保存在本机，不改变上方采样保持或运放补偿实验。专题参考：Carusone / Johns / Martin《Analog Integrated Circuit Design》的开关电容与全差分共模反馈相关章节。</p>
  </section>;
}
