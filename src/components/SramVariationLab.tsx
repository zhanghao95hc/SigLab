import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import type { Params } from '../models';
import { variationDefaults, sramCorners, sramTransistors, validateVariation, validateVariationSnapshot, variationMetrics } from '../sramVariation';
import type { VariationConfig, VariationResult, VariationRow, VariationSnapshot, VariationTrace } from '../sramVariation';
import type { SpiceConnection } from '../spiceConnection';
import { spiceStatusLabels } from '../spiceConnection';
import { download } from '../storage';
import { useSessionState, useStoredSessionState } from '../useSessionState';
import { readResultArchive, saveSimulationArchive } from '../resultArchive';
import type { SimulationArchive } from '../resultArchive';
import { buildId } from '../buildInfo';
import { NumericParameter } from './NumericParameter';
import { Plot } from './Plot';
import type { Series } from './Plot';
import '../advanced-lessons.css';

const colors = ['var(--trace-primary)', 'var(--trace-secondary)', 'var(--trace-blue)', 'var(--trace-violet)', 'var(--trace-reference)'];
const format = (v: number | null | undefined) => v == null ? '—' : v !== 0 && Math.abs(v) < .01 ? v.toExponential(2) : v.toFixed(3);
const byColumn = (rows: number[][], label: string, color: string, column: number, x = 0, dashed = false): Series => ({
  label, color, dashed, points: rows.map(r => ({ x: r[x], y: r[column] })),
});
const jobsUrl = '/api/sram-variation/jobs';
type JobStatus = {
  id: string; state: 'waiting'|'running'|'completed'|'failed'|'cancelled'; total: number; done: number;
  position: number; stopping: boolean; result?: VariationResult; error?: string; log?: string;
};
async function jobRequest(url: string, init?: RequestInit): Promise<JobStatus> {
  if (url === jobsUrl) window.dispatchEvent(new Event('signal-lab:simulation-request'));
  const response = await fetch(url, { cache:'no-store', ...init, signal:AbortSignal.timeout(10000) });
  const data = await response.json();
  if (!response.ok) throw Error(data.error || '无法读取 SRAM 仿真任务');
  return data;
}

function Detail({ trace, row, params }: { trace: VariationTrace; row: VariationRow; params: Params }) {
  const [kind, setKind] = useState('read');
  const [initial, setInitial] = useState(0);
  const c = 3 + (initial + (kind === 'write' ? 2 : 0)) * 4;
  const butterfly = kind === 'hold' || kind === 'rsnm';
  const offset = kind === 'hold' ? 1 : 3;
  let series: Series[];
  if (butterfly) {
    series = [
      byColumn(trace.vtc, 'Q = FQ(QB)', colors[0], offset),
      byColumn([...trace.vtc].reverse(), 'QB = FQB(Q) · 换轴', colors[1], 0, offset + 1, true),
    ];
  } else if (kind === 'trip') {
    const sweep = [...trace.writeSweep].reverse(), column = 1 + initial * 2;
    series = [byColumn(sweep, 'Q', colors[0], column), byColumn(sweep, 'QB', colors[1], column + 1)];
  } else if (kind === 'read') {
    series = [
      { label: '正确极性的位线差分', color: colors[0], points: trace.transient.map(r => ({ x: r[0], y: (initial ? 1 : -1) * (r[c + 2] - r[c + 3]) * 1000 })) },
      { label: '原低节点', color: colors[1], points: trace.transient.map(r => ({ x: r[0], y: r[c + initial] * 1000 })) },
      { label: '读门限', color: colors[2], dashed: true, points: [{ x: 0, y: params.sense }, { x: trace.transient.at(-1)![0], y: params.sense }] },
    ];
  } else {
    series = [byColumn(trace.transient, 'Q', colors[0], c), byColumn(trace.transient, 'QB', colors[1], c + 1), byColumn(trace.transient, 'WL', colors[2], 1, 0, true)];
  }
  const cases = [['read', '动态读'], ['write', '动态写'], ['hold', '保持蝴蝶图'], ['rsnm', '读蝴蝶图'], ['trip', '写翻转 DC']];
  return <div className="variation-trace">
    <h3>{row.name} · {row.corner} · {row.vdd.toFixed(2)} V · {row.tempC} °C</h3>
    <div className="plot-tabs" role="group" aria-label="SRAM 样本波形类型">{cases.map(([id, label]) => <button type="button" key={id} className={kind === id ? 'active' : ''} aria-pressed={kind === id} onClick={() => setKind(id)}>{label}</button>)}</div>
    {!butterfly && <div className="plot-tabs" role="group" aria-label="SRAM 样本初始位">{[0, 1].map(v => <button key={v} className={initial === v ? 'active' : ''} aria-pressed={initial === v} onClick={() => setInitial(v)}>初始 Q={v}</button>)}</div>}
    <div className="legend">{series.map(s => <span key={s.label}><i style={{ borderColor: s.color }}/>{s.label}</span>)}</div>
    <Plot title={'SRAM ' + cases.find(([id]) => id === kind)![1]} series={series} square={butterfly}
      xLabel={butterfly ? 'QB / V' : kind === 'trip' ? '写低侧位线 / V' : '时间 / ns'}
      yLabel={butterfly ? 'Q / V' : kind === 'read' ? '电压 / mV' : '电压 / V'}
      xDomain={butterfly ? [0, row.vdd] : undefined} yDomain={butterfly ? [0, row.vdd] : undefined}
      marker={kind === 'read' || kind === 'write' ? { x: 1.01, label: 'WL 50%' } : undefined}/>
    <details><summary>逐管注入值、SPICE 网表与日志</summary>
      <div className="table-scroll"><table aria-label="SRAM 逐管失配"><thead><tr><th>MOS</th><th>Δ|Vt| / mV</th><th>β 倍率</th></tr></thead>
        <tbody>{sramTransistors.map(id => <tr key={id}><td>{id}</td><td>{format(row.shifts[id].vtMv)}</td><td>{format(row.shifts[id].betaScale)}</td></tr>)}</tbody></table></div>
      <button type="button" onClick={() => download('sram-variation.cir', trace.netlist, 'text/plain')}><Download size={14}/>下载本样本网表</button>
      <pre className="spice-log">{trace.netlist}</pre><pre className="spice-log">{trace.log}</pre>
    </details>
  </div>;
}

export default function SramVariationLab({ params, connection }: { params: Params; connection: SpiceConnection }) {
  const [config, setConfig] = useStoredSessionState('sram-variation-config','sram-variation-config-v1',variationDefaults,validateVariation);
  const [saved, setSaved] = useSessionState<{ entry: SimulationArchive; snapshot: VariationSnapshot } | null>('sram-variation-result-v2', null);
  const [loaded, setLoaded] = useSessionState('sram-variation-loaded', false);
  const [saveStatus, setSaveStatus] = useSessionState('sram-variation-save-status', '');
  const result = saved?.snapshot.batch, detail = saved?.snapshot.detail;
  const [selected, setSelected] = useSessionState('sram-variation-selected', 0);
  const [metricKey, setMetricKey] = useSessionState('sram-variation-metric','readSnmMv');
  const [plotTemp, setPlotTemp] = useSessionState('sram-variation-plot-temperature',27);
  const [busy, setBusy] = useSessionState('sram-variation-busy', '');
  const [job, setJob] = useSessionState<JobStatus | null>('sram-variation-job', null);
  const [cancelBusy, setCancelBusy] = useSessionState('sram-variation-cancel-busy', false);
  const [failure, setFailure] = useSessionState<{ error: string; log?: string } | null>('sram-variation-failure', null);
  useEffect(() => {
    if (loaded) return;
    let current = true;
    void readResultArchive().then(rows => {
      const entry = rows.find(r => r.endpoint === '/api/sram-variation');
      if (!current || !entry) return;
      const snapshot = validateVariationSnapshot(entry.result);
      setSaved({ entry, snapshot });
      setSelected(snapshot.detail?.index ?? 0);
      setSaveStatus('已从本机恢复批次与所选波形。');
    }).catch(() => { if (current) setSaveStatus('无法恢复 SRAM 仿真存档。'); })
      .finally(() => { if (current) setLoaded(true); });
    return () => { current = false; };
  }, [loaded, setLoaded, setSaved, setSelected, setSaveStatus]);
  const metric = variationMetrics.find(m => m.key === metricKey) ?? variationMetrics[1];
  const edit = <K extends keyof VariationConfig>(key: K, value: VariationConfig[K]) => setConfig(c => ({ ...c, [key]: value }));
  const rows = result?.rows ?? [];
  const solved = rows.filter((r, i) => r.metrics && (result?.config.mode !== 'mc' || i > 0));
  const numerical = solved.flatMap(r => typeof r.metrics?.[metric.key] === 'number' ? [r.metrics[metric.key]!] : []);
  const mean = numerical.reduce((sum, v) => sum + v, 0) / (numerical.length || 1);
  const sigma = numerical.length > 1 ? Math.sqrt(numerical.reduce((sum, v) => sum + (v - mean) ** 2, 0) / (numerical.length - 1)) : null;
  const ordered = solved.filter(r => r.metrics![metric.key] !== null).sort((a, b) =>
    (a.metrics![metric.key]! - b.metrics![metric.key]!) * (metric.worst === 'min' ? 1 : -1));
  const worst = solved.find(r => r.metrics![metric.key] === null) ?? ordered[0];
  const counts = (['holdPassed', 'readPassed', 'writePassed'] as const).map(k => solved.filter(r => !r.metrics![k]).length);
  const stale = !!result && (Object.keys(config).some(key => config[key as keyof VariationConfig] !== result.config[key as keyof VariationConfig])
    || saved.snapshot.buildId !== buildId || ['vdd', 'pd', 'pg', 'pu', 'cbl', 'pulse', 'sense'].some(key => params[key] !== result.params[key]));
  async function persist(snapshot: VariationSnapshot, previous?: SimulationArchive) {
    const entry = { id:previous?.id ?? crypto.randomUUID(), endpoint:'/api/sram-variation', at:previous?.at ?? new Date().toISOString(),
      payload:{ params:snapshot.batch.params, config:snapshot.batch.config }, result:snapshot };
    setSaved({ entry, snapshot });
    setSaveStatus('正在保存批次与波形…');
    try { await saveSimulationArchive(entry); setSaveStatus('批次与波形已保存到本机，可随项目备份迁移。'); }
    catch { setSaveStatus('批次仍可查看，但未写入存档。可重试保存或导出批次 JSON。'); }
  }
  async function run(index?: number) {
    setBusy(index === undefined ? '正在求解批次…' : '正在复现所选样本…');
    setFailure(null);
    setJob(null);
    try {
      const current = index === undefined ? { params, config: validateVariation(config) } : result!;
      let status = await jobRequest(jobsUrl, { method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({params:current.params,config:current.config,index}) });
      setJob(status);
      while (status.state === 'waiting' || status.state === 'running') {
        await new Promise(resolve => setTimeout(resolve, 500));
        status = await jobRequest(jobsUrl+'/'+status.id);
        setJob(status);
      }
      if (status.state === 'failed') { setFailure({error:status.error || 'SRAM 仿真失败',log:status.log}); return; }
      if (!status.result?.rows.length) return;
      const { trace, ...batch } = status.result;
      if (index === undefined) {
        setSelected(0);
        await persist({batch,detail:trace?{index:0,trace}:null,buildId});
      } else if (saved && trace) {
        setSelected(index);
        // Replays from an older build are allowed for inspection, but leave its archived trace intact.
        if (saved.snapshot.buildId === buildId) await persist({...saved.snapshot,detail:{index,trace}},saved.entry);
        else setSaveStatus('历史批次来自其他构建，请用当前版本重新运行整批后保存新的波形。');
      }
    } catch (err) { setFailure({ error: err instanceof Error ? err.message : 'SRAM 仿真失败' }); }
    finally { setBusy(''); }
  }
  async function cancel() {
    if (!job || cancelBusy) return;
    setCancelBusy(true);
    try {
      const status = await jobRequest(jobsUrl+'/'+job.id+'/cancel',{method:'POST'});
      setJob(current => current?.id === status.id && (current.state === 'waiting' || current.state === 'running') ? status : current);
    } catch (err) { setFailure({error:err instanceof Error ? err.message : '取消请求失败'}); }
    finally { setCancelBusy(false); }
  }
  function exportRows() {
    const columns = ['case', 'corner_NP', 'VDD_V', 'temp_C', ...variationMetrics.map(m => m.key), 'hold_pass', 'read_pass', 'write_pass',
      ...sramTransistors.flatMap(id => [id + '_dVt_mV', id + '_beta_scale']), 'solver_error'];
    const body = rows.map(r => [r.name, r.corner, r.vdd, r.tempC, ...variationMetrics.map(m => r.metrics?.[m.key]),
      r.metrics?.holdPassed, r.metrics?.readPassed, r.metrics?.writePassed, ...sramTransistors.flatMap(id => [r.shifts[id].vtMv, r.shifts[id].betaScale]), r.error]);
    const cell = (v: unknown) => '"' + String(v ?? '').replaceAll('"', '""') + '"';
    download('sram-' + result!.config.mode + '.csv', [columns, ...body].map(r => r.map(cell).join(',')).join('\n'), 'text/csv;charset=utf-8');
  }
  let series: Series[] = [];
  let histogramTicks: number[] | undefined;
  if (result?.config.mode === 'pvt') {
    series = sramCorners.map((corner, i) => ({ label: corner, color: colors[i], points: solved
      .filter(r => r.corner === corner && r.tempC === plotTemp && r.metrics![metric.key] !== null)
      .map(r => ({ x: r.vdd, y: r.metrics![metric.key]! })).sort((a, b) => a.x - b.x) }));
  } else if (numerical.length) {
    const low = Math.min(...numerical), high = Math.max(...numerical);
    const binWidth = high === low ? Math.max(Math.abs(low) * .02, .001) : (high - low) / 10;
    const count = Array<number>(high === low ? 1 : 10).fill(0);
    for (const value of numerical) count[Math.min(count.length - 1, Math.floor((value - low) / binWidth))]++;
    const maxCount = Math.max(...count), tickStep = Math.max(1, Math.ceil(maxCount / 4));
    histogramTicks = Array.from({ length: Math.ceil(maxCount / tickStep) + 1 }, (_, i) => i * tickStep);
    const steps = count.flatMap((y, i) => {
      const x = low + i * binWidth;
      return [{ x, y }, { x: x + binWidth, y }];
    });
    series = [{ label: 'MC 样本数', color: colors[0], points: [{ x: low, y: 0 }, ...steps, { x: low + count.length * binWidth, y: 0 }] }];
  }
  return <section id="sram-variation" tabIndex={-1} className="panel unit-table-panel advanced-lesson" aria-label="SRAM PVT 与失配仿真">
    <header><span className="region">NGSPICE · 6T VARIATION</span><h2>SRAM PVT 与失配仿真</h2><p>沿用本章的六管尺寸、VDD、位线电容、字线脉宽和感测门限。每个样本分别测两个存储方向。</p></header>
    <div className="plot-tabs" role="group" aria-label="SRAM 变异模式">{([['pvt', 'PVT 角落扫描'], ['mc', '局部失配 Monte Carlo']] as const).map(([mode, title]) =>
      <button key={mode} aria-pressed={config.mode === mode} className={config.mode === mode ? 'active' : ''} onClick={() => edit('mode', mode)} disabled={!!busy}>{title}</button>)}</div>
    {config.mode === 'pvt' ? <p>TT / FF / SS / FS / SF × VDD 的 90% / 100% / 110% × −40 / 27 / 125 °C，共 45 点。</p> :
      <fieldset disabled={!!busy} className="advanced-fields">
        <label>固定工艺角<select value={config.corner} onChange={e => edit('corner', e.target.value as VariationConfig['corner'])}>{sramCorners.map(c => <option key={c}>{c}</option>)}</select></label>
        {([['tempC', '温度 / °C', -40, 125], ['count', '随机样本数', 8, 64], ['seed', '随机种子', 1, 2147483647],
          ['sigmaVt', '单管 σVt / mV', 0, 90], ['sigmaBeta', '单管 β 相对 σ / %', 0, 25]] as const).map(([key, label, min, max]) =>
          <label key={key}>{label}<NumericParameter label={label} min={min} max={max} integer={key==='count'||key==='seed'} value={config[key]} onValue={v=>edit(key,v)}/></label>)}
      </fieldset>}
    <div className="button-row"><button className="primary" type="button" onClick={() => void run()} disabled={!loaded || !!busy || connection.status !== 'ready'}>{busy || (config.mode === 'pvt' ? '运行 SRAM PVT 扫描' : '运行 SRAM 失配统计')}</button>
      <span className="muted">{spiceStatusLabels[connection.status]}</span>
      {connection.status !== 'ready' && <button onClick={connection.reconnect} disabled={connection.checking}>重新检查引擎</button>}</div>
    {job && <div className="variation-job"><p role="status">{job.state === 'waiting' ? `等待引擎 · 队列第 ${job.position} 位` : job.stopping ? '已请求停止，当前样本求解结束后保留已完成结果。' : ({running:'正在求解',completed:'求解结束',failed:'求解失败',cancelled:'已停止'} as const)[job.state]} · {job.done}/{job.total} 点</p>
      <progress aria-label="SRAM 仿真进度" value={job.done} max={job.total}/>
      {(job.state === 'waiting' || job.state === 'running') && <button disabled={job.stopping||cancelBusy} onClick={()=>void cancel()}>停止 SRAM 任务</button>}</div>}
    {saveStatus && <p role="status" className="plot-note">{saveStatus}</p>}
    {failure && <div role="alert"><p className="notice">{failure.error}</p>{failure.log && <details><summary>查看失败日志</summary><pre className="spice-log">{failure.log}</pre></details>}</div>}
    {result && <>
      <p role="status" className={stale ? 'notice' : 'plot-note'}>{stale ? '当前条件或构建与此批次不同，以下保留原运行条件。' : ''}{result.cancelled ? `已停止 · 尝试 ${rows.length}/${result.planned} 点。 ` : ''}{result.config.mode === 'mc' ? `${result.config.corner} · ${result.params.vdd.toFixed(2)} V · ${result.config.tempC} °C · seed=${result.config.seed} · σVt=${result.config.sigmaVt} mV · σβ=${result.config.sigmaBeta}%` : '45 点 PVT 扫描'}。成功求解 {solved.length} 个{result.config.mode === 'mc' ? '随机样本（基线另列）' : '角落'}，数值求解失败 {rows.filter(r => r.error).length} 个。</p>
      <div className="metrics"><div><span>保持失效</span><strong>{counts[0]} / {solved.length}</strong></div><div><span>读失效</span><strong>{counts[1]} / {solved.length}</strong></div><div><span>动态写失效</span><strong>{counts[2]} / {solved.length}</strong></div></div>
      <div className="advanced-fields">
        <label>观察指标<select value={metricKey} onChange={e => setMetricKey(e.target.value)}>{variationMetrics.map(m => <option key={m.key} value={m.key}>{m.label}</option>)}</select></label>
        {result.config.mode === 'pvt' && <label>图中温度切片<select value={plotTemp} onChange={e => setPlotTemp(+e.target.value)}>{[-40, 27, 125].map(v => <option key={v} value={v}>{v} °C</option>)}</select></label>}
        <label>查看样本<select value={selected} onChange={e => setSelected(+e.target.value)}>{rows.map((r, i) => <option key={r.name} value={i}>{r.name}{r.error ? ' · 求解失败' : ''}</option>)}</select></label>
      </div>
      <p className="plot-note">{metric.method} {result.config.mode === 'mc' && numerical.length > 0 ? `均值 ${format(mean)}，样本 σ ${format(sigma)} ${metric.unit}，有效读数 ${numerical.length}/${solved.length}。` : ''}</p>
      {result.config.mode === 'pvt' && <div className="legend">{series.map(s => <span key={s.label}><i style={{ borderColor: s.color }}/>{s.label}</span>)}</div>}
      <Plot title={metric.label + (result.config.mode === 'pvt' ? ' PVT 切片' : ' 失配分布')} series={series}
        xLabel={result.config.mode === 'pvt' ? 'VDD / V' : metric.label + ' / ' + metric.unit}
        yLabel={result.config.mode === 'pvt' ? metric.label + ' / ' + metric.unit : '样本数'}
        yTicks={histogramTicks} yDomain={histogramTicks && [0, histogramTicks.at(-1)!]}
        formatY={histogramTicks ? v => String(v) : undefined}/>
      <div className="button-row">
        <button disabled={!!busy || !worst || (detail?.index !== rows.indexOf(worst) && (connection.status !== 'ready' || saved.snapshot.buildId !== buildId))} onClick={() => { const i = rows.indexOf(worst!); setSelected(i); if(detail?.index!==i)void run(i); }}>查看最差样本</button>
        <button disabled={!!busy || connection.status !== 'ready' || saved.snapshot.buildId !== buildId} onClick={() => void run(selected)}>复现所选波形</button>
        <button onClick={exportRows}><Download size={14}/>导出批次 CSV</button>
        <button onClick={()=>download('sram-variation-batch.json',JSON.stringify(saved.snapshot,null,2),'application/json')}>导出批次 JSON</button>
        {worst && <span className="muted">本批最差 · {worst.name} · {format(worst.metrics?.[metric.key])} {worst.metrics?.[metric.key] == null ? '（未达到或状态无效）' : metric.unit}</span>}
      </div>
      <div className="table-scroll variation-results-table" tabIndex={0} role="region" aria-label="SRAM 批次结果滚动区"><table aria-label="SRAM 批次测量结果">
        <thead><tr><th>条件</th><th>工艺角</th><th>VDD / V</th><th>T / °C</th>{variationMetrics.map(m => <th key={m.key}>{m.label} / {m.unit}</th>)}<th>保持 / 读 / 写</th></tr></thead>
        <tbody>{rows.map((r, i) => <tr key={r.name} className={i === selected ? 'is-selected' : ''}><td><button aria-pressed={i === selected} onClick={() => setSelected(i)}>{r.name}</button></td>
          <td>{r.corner}</td><td>{r.vdd.toFixed(2)}</td><td>{r.tempC}</td>{variationMetrics.map(m => <td key={m.key}>{format(r.metrics?.[m.key])}</td>)}
          <td>{r.error ?? [r.metrics!.holdPassed, r.metrics!.readPassed, r.metrics!.writePassed].map(v => v ? '通过' : '失效').join(' / ')}</td></tr>)}</tbody>
      </table></div>
      {detail?.index === selected && <Detail key={detail.index} trace={detail.trace} row={rows[selected]} params={result.params}/>}
    </>}
    <details><summary>工艺角、失配注入与适用范围</summary><p>工艺角使同类型 MOS 的 |Vt| 和 KP 一起变化。F 对应 |Vt| −45 mV、KP ×1.22，S 对应 |Vt| +45 mV、KP ×0.78。温度由 ngspice .TEMP 处理，VDD 同时施加到单元和测试激励。</p>
      <p>MC 逐管独立抽取阈值高斯与 β 对数正态偏差，σ 随面积缩放，模型阈值幅值下限为 0.12 V。待机采用带温度和阈值的教学亚阈值支路并读取末尾 100 ps，静态裕量及读写瞬态采用 LEVEL=1 核心。动态时间从 WL 50% 计时。工艺签核需使用 PDK 的相关模型与真实外围。</p></details>
  </section>;
}
