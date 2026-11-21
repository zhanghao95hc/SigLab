import { useSessionState } from '../useSessionState';
import { Download, Play } from 'lucide-react';
import type { LessonId, Params } from '../models';
import { ranges } from '../models';
import { integerParams, lessonIds } from '../courseSchema';
import { deepLessons } from '../deepContent';
import { runDesignScan, scanCsv, scanMetrics } from '../deepAnalysis';
import type { DesignScan } from '../deepAnalysis';
import { download } from '../storage';
import { NumericParameter } from './NumericParameter';
import { Plot } from './Plot';
import type { Series } from './Plot';
export function DeepLessonLab({ lesson, params, onParams }: { lesson: LessonId; params: Params; onParams: (p: Params) => void }) {
  const content = deepLessons[lesson], [axis, setAxis] = useSessionState("DeepLessonLab:DeepLessonLab:axis", content.axes[0][0]);
  const [low, setLow] = useSessionState("DeepLessonLab:DeepLessonLab:low", ranges[lesson][axis][0]), [high, setHigh] = useSessionState("DeepLessonLab:DeepLessonLab:high", ranges[lesson][axis][1]);
  const [scan, setScan] = useSessionState<DesignScan | null>("DeepLessonLab:DeepLessonLab:scan", null), [metric, setMetric] = useSessionState("DeepLessonLab:DeepLessonLab:metric", 0), [error, setError] = useSessionState("DeepLessonLab:DeepLessonLab:error", ''), [status, setStatus] = useSessionState("DeepLessonLab:DeepLessonLab:status", '');
  const bounds = ranges[lesson][axis], integer = (integerParams[lesson] || []).includes(axis), axisSpec = content.axes.find(a => a[0] === axis)!;
  const stale = scan !== null && (JSON.stringify(params) !== JSON.stringify(scan.params) || axis !== scan.axis || low !== scan.low || high !== scan.high);
  const metrics = scanMetrics[lesson], meta = metrics[metric];
  // Separate finite segments so undefined values cannot be joined into an invented curve.
  const segments: Series[] = [];
  for (const row of scan?.rows || []) {
    const y = row.metrics[metric];
    if (y === null) { if (segments.at(-1)?.points.length) segments.push({ label: '扫描分段 ' + segments.length, color: 'var(--trace-primary)', points: [] }); }
    else { if (!segments.length) segments.push({ label: meta.label, color: 'var(--trace-primary)', points: [] }); segments.at(-1)!.points.push({ x: row.x, y }); }
  }
  const number = (x: number | null) => x === null ? '未定义 / 未确认' : Math.abs(x) > 0 && Math.abs(x) < .0001 ? x.toExponential(3) : Number(x.toPrecision(6)).toString();
  return <section className="panel deep-lab" aria-label="本课深化实验"><div className="panel-title"><h2>扫描变量与读数</h2><span className="region">{lessonIds.indexOf(lesson) + 1} / {lessonIds.length}</span></div><p className="unit-summary">{content.scope}</p>
    <p>{content.experiment}</p><div className="deep-controls"><label>扫描变量<select aria-label="扫描变量" value={axis} onChange={e => { const key = e.target.value; setAxis(key); setLow(ranges[lesson][key][0]); setHigh(ranges[lesson][key][1]); setError(''); }}>{content.axes.map(([key, title, unit]) => <option key={key} value={key}>{title}{unit ? ' / ' + unit : ''}</option>)}</select></label>
      <label>起点<NumericParameter label="扫描起点" value={low} min={bounds[0]} max={bounds[1]} step={integer ? 1 : 'any'} onValue={setLow}/></label><label>终点<NumericParameter label="扫描终点" value={high} min={bounds[0]} max={bounds[1]} step={integer ? 1 : 'any'} onValue={setHigh}/></label>
      <button className="primary" onClick={() => { try { setScan(runDesignScan(lesson, params, axis, low, high)); setError(''); setStatus('扫描完成；未扫描变量保持当前值。'); } catch (e) { setError((e as Error).message); } }}><Play size={15}/>计算扫描</button></div>
      <p className="muted">最多 7 点；离散轴取整并去重。一次只改变一个变量，其余参数固定。未定义或未确认的值不填零。</p>
      {error && <p className="error-message" role="alert">{error}</p>}{status && <p role="status">{status}</p>}
      {scan && <><p className={stale ? 'notice' : 'success-line'} role="status">{stale ? '当前设置与扫描快照不同。下方仍展示原快照，重新计算后再比较。' : '结果对应当前参数快照。'} · {new Date(scan.at).toLocaleTimeString('zh-CN')}</p>
        <label className="deep-metric">绘图指标<select aria-label="扫描绘图指标" value={metric} onChange={e => setMetric(Number(e.target.value))}>{metrics.map((m, i) => <option key={m.label} value={i}>{m.label} {m.unit}</option>)}</select></label>
        <Plot title="单变量设计扫描" series={segments.filter(s => s.points.length)} xLabel={content.axes.find(a => a[0] === scan.axis)!.slice(1).filter(Boolean).join(' / ')} yLabel={meta.label + (meta.unit ? ' / ' + meta.unit : '')} xDomain={[scan.low, scan.high]}/>
        {scan.axis === 'seed' && <p className="plot-note">种子是离散失配样本的编号；连线仅帮助辨认各点，不代表连续物理趋势或统计置信区间。</p>}
        <div className="table-scroll"><table aria-label="设计扫描结果"><thead><tr><th>{content.axes.find(a => a[0] === scan.axis)![1]}</th>{metrics.map(m => <th key={m.label}>{m.label}{m.unit && <small> / {m.unit}</small>}</th>)}<th>诊断与操作</th></tr></thead><tbody>{scan.rows.map(row => <tr key={row.x}><td>{number(row.x)}</td>{row.metrics.map((v, i) => <td key={i}>{number(v)}</td>)}<td><small>{row.diagnostic}</small><button onClick={() => { onParams({ ...row.params }); setStatus('已载入完整扫描点；右侧参数和主实验同步更新。'); }}>载入此点 {number(row.x)}</button></td></tr>)}</tbody></table></div>
        <div className="button-row"><button onClick={() => download(lesson + '-design-scan.csv', scanCsv(scan), 'text/csv;charset=utf-8')}><Download size={14}/>扫描 CSV</button><button onClick={() => download(lesson + '-design-scan.json', JSON.stringify(scan, null, 2), 'application/json')}><Download size={14}/>配置与结果 JSON</button></div>
      </>}{!scan && <p className="plot-note">选择 {axisSpec[1]} 范围后计算。结果只来自本课明确标注的模型，不能作为工艺签核。</p>}
  </section>;
}
