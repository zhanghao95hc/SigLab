import { useSessionState } from '../useSessionState';
import { useMemo, useState } from 'react';
import { Download, FlaskConical, LoaderCircle, Play } from 'lucide-react';
import type { Params } from '../models';
import { makeNetlist } from '../netlists';
import { sampleParameters } from '../extraModels';
import { Plot } from './Plot';
import type { SpiceResult } from '../spiceTypes';
import { download } from '../storage';
import { spiceStatusLabels } from '../spiceConnection';
import type { SpiceConnection } from '../spiceConnection';
import { SpiceConnectionNotice } from './SpiceConnectionNotice';
import { SpiceLog } from './SpiceLog';
import { postSimulation, SimulationRequestError } from '../simulationRequest';

export function ExtraSpice({ lesson, params, connection }: { lesson: 'intro' | 'sampling'; params: Params; connection: SpiceConnection }) {
  const [result, setResult] = useSessionState<SpiceResult | null>("ExtraSpice:ExtraSpice:result", null), [busy, setBusy] = useSessionState("ExtraSpice:ExtraSpice:busy", false), [error, setError] = useSessionState("ExtraSpice:ExtraSpice:error", '');
  const [errorLog, setErrorLog] = useSessionState<string | null>("ExtraSpice:ExtraSpice:errorLog", null), [runAt, setRunAt] = useSessionState("ExtraSpice:ExtraSpice:runAt", '');
  const netlist = useMemo(() => makeNetlist(lesson, params), [lesson, params]);
  const stale = result !== null && JSON.stringify(result.params) !== JSON.stringify(params);
  const tau = lesson === 'intro' ? params.r * params.c * .001 : sampleParameters(params).tau;
  const acq = lesson === 'sampling' ? sampleParameters(params).acq : Infinity, amplitude = lesson === 'intro' ? params.amplitude : 1;
  // 1 ns delay plus half the input / ideal clock rise (1 ps).
  const start = .0010005;
  const ideal = (seconds: number) => amplitude * -Math.expm1(-Math.min(Math.max(0, seconds * 1e6 - start), acq) / tau);
  const maxError = result && !stale ? Math.max(...result.transient.map(r => Math.abs(r[2] - ideal(r[0])))) : 0;
  async function run() {
    setBusy(true); setError(''); setResult(null); setErrorLog(null); setRunAt(new Date().toISOString());
    try {
      setResult(await postSimulation<SpiceResult>('/api/spice', { id: lesson, params }));
    } catch (e) { setErrorLog(e instanceof SimulationRequestError ? e.log : null); setError(e instanceof Error ? e.message : '无法连接本地仿真服务'); } finally { setBusy(false); }
  }
  return <section className="panel spice-panel"><div className="panel-title"><h2><FlaskConical size={18}/>SPICE 交叉验证</h2><span className="engine-status" role="status">{spiceStatusLabels[connection.status]}</span></div>
    <p>{lesson === 'intro' ? '对同一无源 RC 电路运行 AC 与阶跃。网表的 1 ns 延迟和 1 ps 上升沿会计入下方对照。' : '用电压控制理想开关、Ron 与真实储能电容验证第一次满幅采集及随后的保持。AC 另用开关闭合时的 RC 副本，未用开关断开的 AC 工作点代表采集带宽。'}</p>
    <div className="button-row"><button className="primary" onClick={run} disabled={busy || connection.status !== 'ready'}>{busy ? <LoaderCircle size={16} className="spin"/> : <Play size={15}/>} {busy ? '正在仿真…' : '运行 SPICE'}</button><button onClick={() => download(lesson + '.cir', netlist, 'text/plain')}><Download size={15}/>下载网表</button></div>
    <SpiceConnectionNotice connection={connection}/>
    {error && <p role="alert" className="error-message">{error}</p>}
    {stale && <p role="status" className="notice">参数已更改。下方结果属于上次运行，请重新仿真后比较。</p>}
    {result && !stale && <div className="spice-result"><p className="success-line">运行完成 · {result.engine} · 解析 / SPICE 最大电压差 {(maxError * 1000).toFixed(4)} mV</p>
      <Plot title="RC 解析与 SPICE 对照" series={[{ label: '解析 RC', color: 'var(--trace-secondary)', points: result.transient.map(r => ({ x: r[0] * 1e6, y: ideal(r[0]) })) }, { label: 'ngspice', color: 'var(--trace-primary)', dashed: true, points: result.transient.map(r => ({ x: r[0] * 1e6, y: r[2] })) }]} xLabel="时间 / μs" yLabel="输出 / V"/>
      <p className="plot-note">τ = {tau.toFixed(4)} μs。{lesson === 'sampling' ? '此处只验证确定性 RC 建立；kT/C 由上方解析模型计算。' : '本电路线性，AC 结果不随阶跃幅度变化。'}</p>
      <div className="button-row"><button onClick={() => download(lesson + '-spice.json', JSON.stringify(result, null, 2), 'application/json')}><Download size={15}/>导出原始结果</button></div>
    </div>}
    <SpiceLog key={runAt} lesson={lesson} log={result?.log ?? errorLog} at={result?.at || runAt} busy={busy} failed={Boolean(error)} stale={stale}/>
    <details className="netlist-preview"><summary>查看完整网表</summary><pre>{netlist}</pre></details>
  </section>;
}
