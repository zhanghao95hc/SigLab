import { useMemo, useState } from 'react';
import type { OutputSpec, WorkbenchRun } from '../workbenchExperiment';
import { measureLabels } from '../workbenchExperiment';
import { measureSweepPoint, sweepMetricLabels } from '../workbenchSweep';
import { formatMosValue as fmt } from '../schematicMos';
import { timingSummary } from './WorkbenchTimingEditor';

type Props = { runs: WorkbenchRun[]; onOpen: (run: WorkbenchRun) => void };

function savedColumn(run: WorkbenchRun) {
 const outputs = run.setup?.outputs ?? [];
 const measured = run.result && outputs.length ? measureSweepPoint(run.result, outputs) : [];
 const entries = outputs.map((spec, i) => {
  const key = JSON.stringify([run.setup!.designKey, spec.id, spec.kind, spec.positive, spec.negative, spec.reference, spec.display, spec.measure]);
  return [key, { spec, metric: measured[i] }] as const;
 });
 return { run, cells: new Map(entries), passed: measured.filter(m => m.status === 'pass').length };
}

function Conditions({ spec }: { spec: OutputSpec }) {
 const w = spec.window, t = spec.target;
 return <>
  {w && <small>{timingSummary(spec)}</small>}
  {w && w.mode !== 'range' && <small>触发阈值 {w.trigger.threshold} V，搜索起点 {w.searchFrom} s，窗口偏移 {w.start} / {w.stop} s
   {w.mode === 'cycle' && '，终点 ' + (w.end === 'opposite' ? '相反边沿' : w.end === 'next' ? '下一个同向边沿' :
    w.endTrigger?.node + (w.endTrigger?.direction === 'rising' ? ' ↑ ' : ' ↓ ') + w.endTrigger?.threshold + ' V')}</small>}
  {t && <small>参考 {t.value} {spec.kind === 'current' ? 'A' : 'V'}{t.band && '，允许误差 ±' + t.band}{t.hold && '，保持 ' + t.hold + ' s'}</small>}
 </>;
}

export function WorkbenchSpecs({ runs, onOpen }: Props) {
 const [issuesOnly, setIssuesOnly] = useState(false);
 const columns = useMemo(() => runs.map(savedColumn), [runs]);
 const names = new Map<string, OutputSpec>();
 for (const { cells } of columns) for (const [key, { spec }] of cells) if (!names.has(key)) names.set(key, spec);
 const rows = [...names].filter(([key]) => !issuesOnly || columns.some(c => {
  const cell = c.cells.get(key);
  return cell && (!cell.metric || cell.metric.status === 'fail' || cell.metric.status === 'unavailable');
 }));
 if (!columns.length) return <p>运行一次含输出指标的分析后，可在此比较每次运行的数值和目标。</p>;
 return <section className="wb-spec-sheet" aria-label="历史规格对照">
  <label className="wb-inline-check"><input type="checkbox" checked={issuesOnly} onChange={e => setIssuesOnly(e.target.checked)}/>仅看超限或不可用指标</label>
  <div className="wb-spec-scroll"><table><caption>最近运行的规格对照 · 按各次启动时的目标判定</caption>
   <thead><tr><th scope="col">测量项</th>{columns.map(({run, cells, passed}) => <th key={run.id} scope="col">
    <strong>{run.result?.snapshot.title ?? run.setup?.name ?? run.label}</strong>
    <small>{run.label} · {new Date(run.at).toLocaleString('zh-CN')}</small>
    {run.setup && <small>{run.setup.name}</small>}
    <small>{run.state === 'failed' ? '求解失败' : cells.size ? passed + ' 项通过 / ' + cells.size + ' 项测量' : '无已保存的输出规格'}</small>
    <button onClick={() => onOpen(run)}>{run.result ? '查看快照' : '查看错误日志'}</button>
   </th>)}</tr></thead>
   <tbody>{rows.map(([key, spec]) => <tr key={key}><th scope="row">{spec.label}<small>{measureLabels[spec.measure]}</small></th>
    {columns.map(({run, cells}) => {
     const cell = cells.get(key);
     if (!cell) return <td key={run.id} aria-label="本次未配置此项">—</td>;
     const { metric: m, spec: saved } = cell;
     if (!m) return <td key={run.id} data-spec-status="unavailable">求解失败</td>;
     return <td key={run.id} data-spec-status={m.status}><strong>{fmt(m.value, m.unit)}</strong> {sweepMetricLabels[m.status]}
      <details><summary>测量条件</summary><small>{m.label} · {m.expression} · {measureLabels[m.measure]}</small>
       <small>目标 {m.lower || '不限'} ～ {m.upper || '不限'} {m.unit}</small>
       <Conditions spec={saved}/>{m.message && <small>{m.message}</small>}
      </details>
     </td>;
    })}
   </tr>)}</tbody>
  </table></div>
  {!rows.length && <p>{issuesOnly ? '没有超限或不可用的测量项。' : '这些历史记录没有保存输出规格。'}</p>}
 </section>;
}
