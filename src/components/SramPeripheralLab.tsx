import { CourseMosResults } from './CourseMosResults';
import { useSessionState, useStoredSessionState } from '../useSessionState';
import { useState } from 'react';
import { Download, Play } from 'lucide-react';
import { makePeripheralNetlist, peripheralBounds, peripheralDefaults, peripheralAt, validatePeripheral } from '../sramPeripheral';
import type { SramBench, SramPeripheralConfig, PeripheralResult } from '../sramPeripheral';
import type { SpiceConnection } from '../spiceConnection';
import { spiceStatusLabels } from '../spiceConnection';
import { download } from '../storage';
import { Plot } from './Plot';
import type { Series } from './Plot';
import { NumericParameter } from './NumericParameter';
import { SramPeripheralSchematic } from './SramPeripheralSchematic';
import { SpiceLog } from './SpiceLog';
import { SpiceConnectionNotice } from './SpiceConnectionNotice';
import { postSimulation, SimulationRequestError } from '../simulationRequest';

const text = {
  precharge: { name: '预充 / 均衡', control: 'PREb', a: 'BL', b: 'BLB', steps: '初始 BL=0.2 VDD、BLB=0.7 VDD。PREb 在 0.2～0.22 ns 下降，1.2～1.22 ns 上升；低电平同时打开三只 PMOS。“仅均衡”关闭两只预充管，观察电荷共享而非补充电荷。', criteria: '在 1.2 ns 检查：完整预充需两根位线均达到 0.99 VDD；仅均衡需差值 ≤0.01 VDD。延迟从 PREb 下降至 50%（0.21 ns）起算。相等负载仅均衡的理想终点为 0.45 VDD，不能把它当作高电平预充；固定窗口内也可能尚未充分均衡。', limits: '未连接存储单元；位线只有显式电容。没有位线耦合、金属电阻、开关注入或漏电；PMOS 接近阈值时均衡速度会下降。' },
  write: { name: '三态写驱动', control: 'WE', a: 'BL', b: 'BLB', steps: 'WE 在 0.2～0.22 ns 升高，1.2～1.22 ns 下降，WEb 互补。D/DB 提前固定为目标值；BL/BLB 初始为相反电平。观察互补输出充放电与禁用后的保持。', criteria: '在 1.1 ns 检查目标一侧 ≥0.8 VDD、另一侧 ≤0.2 VDD；延迟从 WE 50%（0.21 ns）起算。关断后为高阻，理想电容继续保持；并不证明连接 6T 单元后能写成功。', limits: '8 MOS 实现双侧三态反相器，外部提供 D/DB、WE/WEb；不含这些反相信号的生成延迟和单元争用。禁用为高阻而非强制输出 0。' },
  sense: { name: '时钟锁存感测', control: 'SAE', a: 'SA', b: 'SAB', steps: 'SAE 低时两只 PMOS 复位输出到 VDD。输入共模固定为 0.7 VDD，在 0.8～0.82 ns 建立指定 BLin−BLBin。SAE 上升打开尾管，输入对差分放电，再生反馈扩大不平衡。', criteria: '固定截止点为 SAE 起点+0.5 ns。SA 低、SAB 高定义读出 1，反之为 0；两者未达 0.2/0.8 VDD 则未决。延迟从 SAE 50% 起算。改变输入管 VTH 差可观察错误或未决；VTH 差不是统计提取的等效失调。', limits: '九管教学锁存器，内部节点初值明确指定，只验证单次复位/评估。输入由理想电压源规定，未与 6T 位线相连，不测感测器对位线的加载或回踢；无真实噪声、工艺失配统计或 PDK。' },
};
export function SramPeripheralLab({ connection }: { connection: SpiceConnection }) {
  const [config, setConfig] = useStoredSessionState<SramPeripheralConfig>("peripheral-config", "sram-peripheral-v1", peripheralDefaults, validatePeripheral), [result, setResult] = useSessionState<PeripheralResult | null>("SramPeripheralLab:SramPeripheralLab:result", null), [busy, setBusy] = useSessionState("SramPeripheralLab:SramPeripheralLab:busy", false), [error, setError] = useSessionState("SramPeripheralLab:SramPeripheralLab:error", ''), [log, setLog] = useSessionState<string | null>("SramPeripheralLab:SramPeripheralLab:log", null), [at, setAt] = useSessionState("SramPeripheralLab:SramPeripheralLab:at", ''), [view, setView] = useSessionState("SramPeripheralLab:SramPeripheralLab:view", 0), [cursor, setCursor] = useSessionState("SramPeripheralLab:SramPeripheralLab:cursor", 1.6);
  const t = text[config.bench], stale = result !== null && JSON.stringify(result.config) !== JSON.stringify(config), ready = result !== null && !stale;
  const change = (key: keyof SramPeripheralConfig, value: number) => setConfig(c => ({ ...c, [key]: value }));
  const number = (key: keyof typeof peripheralBounds, title: string, unit: string) => <label key={key}>{title} / {unit}<NumericParameter label={'辅助' + title} value={config[key]} min={peripheralBounds[key][0]} max={peripheralBounds[key][1]} step={key === 'sae' ? .1 : 'any'} onValue={v => change(key, v)}/></label>;
  async function run() {
    setBusy(true); setError(''); setLog(null); setResult(null); setAt(new Date().toISOString());
    try {
      setResult(await postSimulation<PeripheralResult>('/api/sram-peripheral', { config }));
    } catch (e) { setLog(e instanceof SimulationRequestError ? e.log : null); setError(e instanceof Error ? e.message : '辅助电路仿真失败'); } finally { setBusy(false); }
  }
  const m = ready ? result.measurement : null, row = ready ? peripheralAt(result.waveform, cursor) : null;
  const series: Series[] = !ready ? [] : view === 2 ? [{ label: 'VDD 送出电流', color: 'var(--trace-primary)', points: result.waveform.map(r => ({ x: r[0], y: r[6] * 1e6 })) }] : view === 1 ? [
    { label: t.control + (config.bench === 'precharge' ? ' · 低有效' : ' · 高有效'), color: 'var(--trace-blue)', points: result.waveform.map(r => ({ x: r[0], y: r[3] })) },
    ...(config.bench === 'precharge' ? [] : [{ label: config.bench === 'sense' ? 'BLin' : 'D', color: 'var(--trace-primary)', points: result.waveform.map(r => ({ x: r[0], y: r[4] })) }, { label: config.bench === 'sense' ? 'BLBin' : 'DB', color: 'var(--trace-secondary)', points: result.waveform.map(r => ({ x: r[0], y: r[5] })) }]),
  ] : [{ label: t.a, color: 'var(--trace-primary)', points: result.waveform.map(r => ({ x: r[0], y: r[1] })) }, { label: t.b, color: 'var(--trace-secondary)', points: result.waveform.map(r => ({ x: r[0], y: r[2] })) }, { label: t.control, color: 'var(--trace-reference)', dashed: true, points: result.waveform.map(r => ({ x: r[0], y: r[3] })) }];
  return <section className="panel sram-peripherals" id="sram-peripherals" tabIndex={-1} aria-label="SRAM 辅助电路实验"><div className="panel-title"><h2>辅助电路 · 从控制信号到真实 MOS</h2><span className="engine-status">{spiceStatusLabels[connection.status]}</span></div><p>三组独立测试平台，参数与上方 6T 单元分开。切换电路会恢复该实验的参考配置；结果、日志和下载都对应这组配置。</p>
    <div className="plot-tabs" role="group" aria-label="辅助电路选择">{(['precharge', 'write', 'sense'] as SramBench[]).map(bench => <button key={bench} aria-pressed={config.bench === bench} className={config.bench === bench ? 'active' : ''} onClick={() => { setConfig({ ...peripheralDefaults, bench, load: bench === 'sense' ? 20 : 100 }); setView(0); }}>{text[bench].name}</button>)}</div>
    <SramPeripheralSchematic config={config}/>
    <div className="sram-aux-controls">{number('vdd', '供电电压', 'V')}{number('width', '基础宽度', 'μm')}{number('load', config.bench === 'sense' ? '感测输出电容' : '位线负载', 'fF')}
      {config.bench === 'precharge' && <label>工作方式<select aria-label="辅助预充方式" value={config.precharge} onChange={e => change('precharge', Number(e.target.value))}><option value={1}>预充 + 均衡</option><option value={0}>仅均衡 · 预充管关闭</option></select></label>}
      {config.bench === 'write' && <label>目标数据<select aria-label="辅助写入数据" value={config.data} onChange={e => change('data', Number(e.target.value))}><option value={1}>写 1 · BL 高</option><option value={0}>写 0 · BL 低</option></select></label>}
      {config.bench === 'sense' && <>{number('diff', '输入差分', 'mV')}{number('offset', '左输入管阈值增量', 'mV')}{number('sae', 'SAE 起点', 'ns')}</>}
    </div><p><strong>怎么激励：</strong>{t.steps}</p><p><strong>怎么测量：</strong>{t.criteria}</p>
    <div className="button-row"><button className="primary" disabled={busy || connection.status !== 'ready'} onClick={run}><Play size={15}/>{busy ? '正在运行辅助电路…' : '运行辅助电路 SPICE'}</button><button onClick={() => download('sram-' + config.bench + '.cir', makePeripheralNetlist(config), 'text/plain')}><Download size={15}/>下载辅助网表</button></div><SpiceConnectionNotice connection={connection}/>
    {error && <p role="alert" className="error-message">{error}</p>}{stale && <p role="status" className="notice">辅助电路参数已改变，重新运行后显示当前结果；日志保留上次条件。</p>}
    {ready && m && <div className="sram-aux-result"><p role="status" className="success-line">辅助电路运行完成 · {result.engine} · 2 / 1 ps 最大步长</p><div className="table-scroll"><table aria-label="辅助电路测量"><thead><tr><th>测量</th><th>结果</th></tr></thead><tbody>
      <tr><td>截止点 {m.deadlineNs.toFixed(2)} ns 的 {t.a} / {t.b}</td><td>{m.outputA.toFixed(4)} / {m.outputB.toFixed(4)} V</td></tr>
      {config.bench === 'sense' && <tr><td>截止前判决 / 输入符号核对</td><td>{m.bit === null ? '未决' : config.diff === 0 ? '读出 ' + m.bit + ' · 零差分偏向，未定义目标位' : m.bit === (config.diff > 0 ? 1 : 0) ? '读出 ' + m.bit + ' · 与输入符号一致' : '读出 ' + m.bit + ' · 与输入符号不一致'}</td></tr>}
      <tr><td>达到要求并保持至截止的时间</td><td>{m.delayNs === null ? '本窗口未确认' : m.delayNs.toFixed(4) + ' ns'}</td></tr><tr><td>0～3 ns 供电净能量 / 正向峰值电流</td><td>{m.energyPj.toFixed(5)} pJ / {m.peakUa.toFixed(2)} μA</td></tr><tr><td>2 / 1 ps 输出波形最大差</td><td>{result.refinementMv.toFixed(4)} mV</td></tr>
    </tbody></table></div>{result.refinementMv > 1 && <p className="notice">本次数值步长仍敏感；不要把该判决作为已收敛结果。</p>}
    <div className="plot-tabs" role="group" aria-label="辅助波形选择">{['输出响应', '激励与控制', '供电电流'].map((s, i) => <button key={s} aria-pressed={view === i} className={view === i ? 'active' : ''} onClick={() => setView(i)}>{s}</button>)}</div><div className="legend">{series.map(s => <span key={s.label}><i style={{ borderColor: s.color, borderTopStyle: s.dashed ? 'dashed' : 'solid' }}/>{s.label}</span>)}</div>
    <Plot title={'SRAM 辅助电路 ' + t.name + ' ' + ['输出响应', '激励与控制', '供电电流'][view]} series={series} xLabel="时间 / ns" yLabel={view === 2 ? '电流 / μA' : '电压 / V'} yDomain={view === 2 ? undefined : [0, config.vdd * 1.05]}/>
    <label className="sram-aux-cursor">仿真游标 {cursor.toFixed(3)} ns<input type="range" aria-label="辅助仿真波形游标" min="0" max="3" step=".001" value={cursor} onChange={e => setCursor(Number(e.target.value))}/></label>{row && <output aria-label="辅助仿真游标读数">{t.a} {row[1].toFixed(4)} V · {t.b} {row[2].toFixed(4)} V · {t.control} {row[3].toFixed(3)} V · I {(row[6] * 1e6).toFixed(2)} μA</output>}
    <div className="button-row"><button onClick={() => download('sram-' + config.bench + '.json', JSON.stringify(result, null, 2), 'application/json')}>导出辅助配置与结果</button><button onClick={() => download('sram-' + config.bench + '.csv', ['time_ns,A_V,B_V,enable_V,inputA_V,inputB_V,supply_A', ...result.waveform.map(r => r.join(','))].join('\n'), 'text/csv')}>辅助波形 CSV</button></div><p className="plot-note">指标在完整向量测量；图、游标与 CSV 使用最多约 1201 点显示副本及线性插值。步长差只比较两个输出电压，电流峰值与能量未单独做收敛判据。能量为带符号 VDD 电源积分，不含初始化能量和输入/时钟理想源供能，不是完整存储器每次访问能量。</p></div>}
    <CourseMosResults snapshot={result?.mosSnapshot} stale={stale} busy={busy} failed={Boolean(error)}/><SpiceLog key={at} lesson="sram-peripheral" log={result?.log ?? log} at={result?.at || at} busy={busy} failed={Boolean(error)} stale={stale}/><details className="netlist-preview"><summary>查看当前辅助电路网表</summary><pre>{makePeripheralNetlist(config)}</pre></details><p className="notice">{t.limits}</p>
    <details><summary>还需要哪些辅助电路？</summary><div className="table-scroll"><table><thead><tr><th>电路</th><th>实现与作用</th><th>要验证的波形</th></tr></thead><tbody><tr><td>行译码与 WL 驱动</td><td>预译码 → NAND/NOR → 缓冲链，保证 one-hot；WL 负载随列数增长</td><td>地址建立、译码毛刺、WL 上升/下降和半选</td></tr><tr><td>列复用</td><td>NMOS 通路或 CMOS 传输门共享感测器；串联电阻与结电容延迟差分</td><td>选通信号、局部/全局位线、差分衰减</td></tr><tr><td>输出锁存与缓冲</td><td>保存感测结果，隔离下一次预充；不能直接把复位的 SA 当持续有效数据</td><td>SAE、锁存脉冲、DOUT、外部负载</td></tr><tr><td>时序与副本列</td><td>控制 PREb、WL、WE、SAE，副本路径跟踪位线建立</td><td>死区、读写互斥、最坏角下使能裕量</td></tr><tr><td>读写辅助</td><td>WL 降压/升压、单元供电扰动、负位线等不同策略</td><td>选中与半选都需检查，另验可靠性电压限制</td></tr></tbody></table></div><p>以上五类在本版为原理与验证清单，没有宣称已完成管级联合仿真。</p></details>
  </section>;
}
