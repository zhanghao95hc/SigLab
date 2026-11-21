import { CourseMosResults } from './CourseMosResults';
import { useSessionState } from '../useSessionState';
import { useState } from 'react';
import { Download, FlaskConical, LoaderCircle, Play } from 'lucide-react';
import type { Params, Point } from '../models';
import type { SpiceConnection } from '../spiceConnection';
import { spiceStatusLabels } from '../spiceConnection';
import type { SramSpiceResult } from '../sram';
import { makeSramNetlist } from '../sramNetlist';
import { download } from '../storage';
import { Plot } from './Plot';
import type { Series } from './Plot';
import { SpiceLog } from './SpiceLog';
import { SpiceConnectionNotice } from './SpiceConnectionNotice';
import { postSimulation, SimulationRequestError } from '../simulationRequest';

export function SramSpice({ params, connection, browserRows, browserVtc }: { params: Params; connection: SpiceConnection; browserRows: number[][]; browserVtc: { hold: Point[]; read: Point[] } }) {
  const [result, setResult] = useSessionState<SramSpiceResult | null>("SramSpice:SramSpice:result", null), [busy, setBusy] = useSessionState("SramSpice:SramSpice:busy", false), [error, setError] = useSessionState("SramSpice:SramSpice:error", ''), [errorLog, setErrorLog] = useSessionState<string | null>("SramSpice:SramSpice:errorLog", null), [at, setAt] = useSessionState("SramSpice:SramSpice:at", ''), [view, setView] = useSessionState("SramSpice:SramSpice:view", 0);
  const stale = result !== null && JSON.stringify(result.params) !== JSON.stringify(params), ready = result !== null && !stale;
  async function run() {
    setBusy(true); setError(''); setErrorLog(null); setResult(null); setAt(new Date().toISOString());
    try {
      setResult(await postSimulation<SramSpiceResult>('/api/sram', { params }));
    } catch (err) { setErrorLog(err instanceof SimulationRequestError ? err.log : null); setError(err instanceof Error ? err.message : '无法连接本地仿真服务'); } finally { setBusy(false); }
  }
  const lines: Series[] = ready ? view === 0 ? [
    { label: 'MOS Q', color: 'var(--trace-primary)', points: result.waveform.map(r => ({ x: r[0], y: r[1] })) },
    { label: 'MOS QB', color: 'var(--trace-secondary)', points: result.waveform.map(r => ({ x: r[0], y: r[2] })) },
    { label: '浏览器 Q · 理想外围', color: 'var(--trace-reference)', dashed: true, points: browserRows.map(r => ({ x: r[0], y: r[1] })) },
    { label: 'MOS WL', color: 'var(--trace-blue)', dashed: true, points: result.waveform.map(r => ({ x: r[0], y: r[5] })) },
  ] : view === 1 ? [
    { label: 'MOS BL', color: 'var(--trace-primary)', points: result.waveform.map(r => ({ x: r[0], y: r[3] })) },
    { label: 'MOS BLB', color: 'var(--trace-secondary)', points: result.waveform.map(r => ({ x: r[0], y: r[4] })) },
  ] : view === 2 ? [
    { label: 'MOS 保持 VTC', color: 'var(--trace-primary)', points: result.vtc.map(r => ({ x: r[0], y: r[1] })) },
    { label: 'MOS 读偏置 VTC', color: 'var(--trace-secondary)', points: result.vtc.map(r => ({ x: r[0], y: r[2] })) },
    { label: '浏览器保持 VTC', color: 'var(--trace-reference)', dashed: true, points: browserVtc.hold },
    { label: '浏览器读偏置 VTC', color: 'var(--trace-blue)', dashed: true, points: browserVtc.read },
  ] : view === 3 ? ['WL', 'PRE · 高有效', 'WE', '写目标 D', '写目标 DB'].map((label, i) => ({ label, color: ['var(--trace-primary)', 'var(--trace-secondary)', 'var(--trace-blue)', 'var(--trace-violet)', 'var(--trace-reference)'][i], dashed: i >= 3, points: result.controls.map(r => ({ x: r[0], y: r[i + 1] })) })) : view === 4 ? [
    { label: 'BL − BLB', color: 'var(--trace-primary)', points: result.waveform.map(r => ({ x: r[0], y: (r[3] - r[4]) * 1000 })) },
    ...[1, -1].map(sign => ({ label: (sign > 0 ? '+' : '−') + 'ΔVsense', color: 'var(--trace-reference)', dashed: true, points: [{ x: 0, y: sign * params.sense }, { x: result.waveform.at(-1)![0], y: sign * params.sense }] })),
  ] : [
    { label: 'VDD 送出电流', color: 'var(--trace-primary)', points: result.currents.map(r => ({ x: r[0], y: r[1] * 1e6 })) },
  ] : [];
  const m = ready ? result.measurement : null;
  return <section className="panel spice-panel sram-spice" id="sram-spice" tabIndex={-1} aria-label="SRAM MOS SPICE 实验"><div className="panel-title"><h2><FlaskConical size={18}/>6T SRAM · MOS SPICE</h2><span className="engine-status" role="status">{spiceStatusLabels[connection.status]}</span></div>
    <p>运行当前{['保持', '读', '写'][params.mode]}条件：6 个核心 MOS、节点与位线电容，外围预充/均衡/写驱动采用 50 Ω 理想开关。另有独立反相器副本进行保持与读 VTC 扫描。</p>
    <div className="button-row"><button className="primary" disabled={busy || connection.status !== 'ready'} onClick={run}>{busy ? <LoaderCircle className="spin" size={15}/> : <Play size={15}/>} {busy ? '正在运行 SRAM…' : '运行 SRAM SPICE'}</button><button onClick={() => download('sram-6t.cir', makeSramNetlist(params), 'text/plain')}><Download size={15}/>下载 SRAM 网表</button></div>
    <SpiceConnectionNotice connection={connection}/>
    {error && <p className="error-message" role="alert">{error}</p>}
    {stale && <p className="notice" role="status">参数或操作模式已改变。日志对应上次运行，重新仿真后才显示当前对照。</p>}
    {ready && m && <><p className="success-line" role="status">运行完成 · {result.engine} · 2 / 1 ps 最大步长</p>
      <div className="table-scroll"><table aria-label="SRAM SPICE 测量"><thead><tr><th>本次测量</th><th>结果</th></tr></thead><tbody>
        <tr><td>最终存储值 Q</td><td>{m.finalBit ?? '未恢复有效电平'}</td></tr>
        {params.mode === 1 && <><tr><td>读低节点峰值</td><td>{(m.lowRise * 1000).toFixed(2)} mV</td></tr><tr><td>达到规定读差分门限</td><td>{m.readDelay === null ? '本窗口未达到' : m.readDelay.toFixed(4) + ' ns'}</td></tr><tr><td>读后保持</td><td>{m.retained ? '通过' : '失败'}</td></tr></>}
        {params.mode === 2 && <tr><td>写入 / 翻转时间</td><td>{m.writeSucceeded ? params.initial === params.data ? '成功 · 保持原值' : m.writeDelay === null ? '成功 · 有效窗口内未确认翻转点' : '成功 · ' + m.writeDelay.toFixed(4) + ' ns' : '失败'}</td></tr>}
        <tr><td>步长减半：四节点最大波形差</td><td>{result.refinementMv.toFixed(4)} mV</td></tr>
      </tbody></table></div>
      <p className={result.refinementMv > 1 ? 'notice' : 'plot-note'}>{result.refinementMv > 1 ? '本次数值步长仍敏感，请保留此误差判断。' : '本次步长减半差异小于 1 mV。'}数值一致性不等于工艺准确性；浏览器理想钳位与 SPICE 有限开关电阻会产生物理差异。</p>
      <div className="plot-tabs" role="group" aria-label="SRAM SPICE 波形">{['存储节点', '读写位线', 'VTC 交叉验证', '控制时序', '读位线差分', '单元供电电流'].map((v, i) => <button key={v} className={view === i ? 'active' : ''} aria-pressed={view === i} onClick={() => setView(i)}>{v}</button>)}</div>
      <div className="legend">{lines.map(s => <span key={s.label}><i style={{ borderColor: s.color, borderTopStyle: s.dashed ? 'dashed' : 'solid' }}/>{s.label}</span>)}</div>
      <Plot title={view === 2 ? 'SRAM MOS SPICE 静态传输特性' : 'SRAM MOS SPICE ' + ['瞬态', '位线', '', '控制时序', '读位线差分', '单元供电电流'][view]} series={lines} xLabel={view === 2 ? '输入电压 / V' : '时间 / ns'} yLabel={view === 5 ? '电流 / μA' : view === 4 ? '差分 / mV' : '电压 / V'} xDomain={view === 2 ? [0, params.vdd] : undefined} yDomain={view < 4 ? [0, params.vdd * 1.05] : undefined}/>
      <p className="plot-note">{view === 2 ? '301 点独立 DC 扫描：保持副本 WL=0；读偏置副本 WL=BL=VDD。虚线为相同器件参数的浏览器平方律解；这些曲线用于静态模型核对，没有自动提取 SNM。' : view === 5 ? '正值表示 VDD 电源送出电流。此电源还连接独立 VTC 副本；其 DC 输入在瞬态为 0，不产生理想稳态通路。写驱动由独立理想源供能，未全部计入，因此本视图不能计算整个 SRAM 的访问功耗；模型也没有真实漏电。' : view === 3 ? 'PRE 为高有效理想开关控制；辅助 PMOS 预充实验用 PREb 低有效。数据在 WE 打开前已固定，WE 覆盖 WL 窗口；这里未包含实际控制生成与传播延迟。' : '测量使用完整向量；图与导出结果波形为至多约 1201 点的显示副本。感测门限只表示规定的位线差分，未模拟真实感测放大器。'}</p>
      <button onClick={() => download('sram-spice.json', JSON.stringify(result, null, 2), 'application/json')}>导出 SRAM 结果与 VTC</button>
    </>}
    <CourseMosResults snapshot={result?.mosSnapshot} stale={stale} busy={busy} failed={Boolean(error)}/><SpiceLog key={at} lesson="sram" log={result?.log ?? errorLog} at={result?.at || at} busy={busy} failed={Boolean(error)} stale={stale}/>
    <details className="netlist-preview"><summary>查看当前 SRAM 网表</summary><pre>{makeSramNetlist(params)}</pre></details>
  </section>;
}
