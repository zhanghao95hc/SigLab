import { CourseMosResults } from './CourseMosResults';
import { useSessionState } from '../useSessionState';
import { useMemo, useState } from 'react';
import { FlaskConical, Download, Play, LoaderCircle } from 'lucide-react';
import type { BaseLessonId as LessonId, Params } from '../models';
import { mosModel, opampModel } from '../models';
import { makeNetlist } from '../netlists';
import { Plot } from './Plot';
import { download } from '../storage';
import { spiceStatusLabels } from '../spiceConnection';
import type { SpiceConnection } from '../spiceConnection';
import { SpiceConnectionNotice } from './SpiceConnectionNotice';
import { SpiceLog } from './SpiceLog';
import { loopMetrics } from '../spiceAnalysis';
import type { SpiceResult } from '../spiceTypes';
import { postSimulation, SimulationRequestError } from '../simulationRequest';
export function SpicePanel({ lesson, params, connection }: { lesson: LessonId; params: Params; connection: SpiceConnection }) {
  const [result, setResult] = useSessionState<SpiceResult | null>("SpicePanel:SpicePanel:result", null), [busy, setBusy] = useSessionState("SpicePanel:SpicePanel:busy", false), [error, setError] = useSessionState("SpicePanel:SpicePanel:error", '');
  const [errorLog, setErrorLog] = useSessionState<string | null>("SpicePanel:SpicePanel:errorLog", null), [runAt, setRunAt] = useSessionState("SpicePanel:SpicePanel:runAt", '');
  const o = useMemo(() => lesson === 'opamp' ? opampModel(params) : null, [lesson, params]);
  const stale = result !== null && JSON.stringify(result.params) !== JSON.stringify(params);
  async function run() {
    setBusy(true); setError(''); setResult(null); setErrorLog(null); setRunAt(new Date().toISOString());
    try {
      setResult(await postSimulation<SpiceResult>('/api/spice', { id: lesson, params }));
    } catch (e) { setErrorLog(e instanceof SimulationRequestError ? e.log : null); setError(e instanceof Error ? e.message : '无法连接本地仿真服务'); } finally { setBusy(false); }
  }
  if (lesson === 'sar') return <section className="panel spice-panel"><h2><FlaskConical size={18}/>从系统到电路</h2><p>本单元运行 8 位 SAR 行为级模型。共源放大器与运放补偿均提供晶体管级 SPICE，运放也可选择宏模型；可回到这两个单元验证关键模拟模块。</p><p className="muted">首版尚未把采样开关、晶体管比较器或参考回弹连接到 SAR 系统。</p></section>;
  const m = lesson === 'mos' ? mosModel(params) : null;
  const measured = result && lesson === 'opamp' ? loopMetrics(result.ac) : null;
  return <section className="panel spice-panel">
    <div className="panel-title"><h2><FlaskConical size={18}/>SPICE 交叉验证</h2><span className="engine-status" role="status">{spiceStatusLabels[connection.status]}</span></div>
    <p>{lesson === 'mos' ? '使用相同 LEVEL 1 MOS 参数，运行工作点、AC 和瞬态。' : `运行当前${params.mode === 1 ? ' Ahuja 电流缓冲' : '普通 Miller 跨接电容'}的 gm-R-C 等效电路。独立实例测开环 AC 与单位反馈阶跃；不含晶体管偏置和大信号效应。`}</p>
    <div className="button-row"><button className="primary" onClick={run} disabled={busy || connection.status !== 'ready'}>{busy ? <LoaderCircle className="spin" size={16}/> : <Play size={15}/>} {busy ? '正在仿真…' : '运行 SPICE'}</button><button onClick={() => download(`${lesson}.cir`, makeNetlist(lesson, params), 'text/plain')}><Download size={15}/>下载网表</button></div>
    <SpiceConnectionNotice connection={connection}/>
    {error && <p role="alert" className="error-message">{error}</p>}
    {stale && <p role="status" className="notice">参数已更改。下方结果属于上次运行，请重新仿真后比较。</p>}
    {result && !stale && <div className="spice-result"><div className="success-line">运行完成 · {result.engine} · {result.model}</div>
      {m && <div className="table-scroll"><table><thead><tr><th>指标</th><th>解析模型</th><th>SPICE</th></tr></thead><tbody><tr><td>输出工作点</td><td>{m.vd.toFixed(5)} V</td><td>{result.op.vd?.toFixed(5)} V</td></tr><tr><td>漏极电流</td><td>{(m.id * 1e6).toFixed(3)} μA</td><td>{(result.op.id * 1e6).toFixed(3)} μA</td></tr><tr><td>低频增益绝对值</td><td>{Math.abs(m.gain).toFixed(4)}</td><td>{(10 ** (result.ac[0][1] / 20)).toFixed(4)}</td></tr></tbody></table></div>}
      {o && measured && <div className="table-scroll"><table aria-label="SPICE 频响交叉验证"><thead><tr><th>开环 AC 指标</th><th>浏览器模型</th><th>ngspice</th></tr></thead><tbody><tr><td>相位裕度</td><td>{o.pm.toFixed(2)}°</td><td>{measured.pm.toFixed(2)}°</td></tr><tr><td>0 dB 交越频率</td><td>{(o.unity / 1e3).toFixed(2)} kHz</td><td>{(measured.unity / 1e3).toFixed(2)} kHz</td></tr></tbody></table></div>}
      <Plot title="SPICE 与解析响应对照" series={lesson === 'mos' ? [
        { label: '解析输出', color: 'var(--trace-secondary)', points: m!.output },
        { label: 'SPICE 输出', color: 'var(--trace-primary)', dashed: true, points: result.transient.map(r => ({ x: r[0] * 1e6, y: (r[2] - result.op.vd) * 1000 })) },
      ] : [
        { label: '解析闭环', color: 'var(--trace-secondary)', points: o!.step },
        { label: 'SPICE 闭环', color: 'var(--trace-primary)', dashed: true, points: result.transient.filter(r => r[0] >= 1e-6 && r[0] <= 51e-6).map(r => ({ x: (r[0] - 1e-6) * 1e6, y: r[2] })) },
      ]} xLabel="时间 / μs" yLabel={lesson === 'mos' ? '交流分量 / mV' : '归一化输出'} />
      <div className="button-row"><button onClick={() => download(`${lesson}-spice.json`, JSON.stringify(result, null, 2), 'application/json')}><Download size={15}/>导出原始结果</button></div>
    </div>}
    <CourseMosResults snapshot={result?.mosSnapshot} stale={stale} busy={busy} failed={Boolean(error)}/><SpiceLog key={runAt} lesson={lesson} log={result?.log ?? errorLog} at={result?.at || runAt} busy={busy} failed={Boolean(error)} stale={stale}/>
  </section>;
}
