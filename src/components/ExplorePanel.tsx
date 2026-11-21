import { useSessionState } from '../useSessionState';
import { useId, useMemo, useState } from 'react';
import { ArrowRight, Check, FlaskConical, RotateCcw } from 'lucide-react';
import type { LessonId, Params } from '../models';
import { scanMetrics, scanValues } from '../deepAnalysis';
import { explorationParams, explorations, sameParams } from '../explorations';
import type { Exploration, ExplorationSession, Trend } from '../explorations';

const trendNames: Record<Trend, string> = { up: '增大', down: '减小', same: '基本不变', undefined: '窗口内未测得' };
export function metricText(v: number | null): string {
  if (v === null) return '未定义/未确认';
  if (v === 0 || Math.abs(v) < 1e-12) return '0';
  if (Math.abs(v) < .001 || Math.abs(v) >= 1e5) return v.toExponential(2);
  return Number(v.toPrecision(4)).toString();
}
export function ExplorePanel({ lesson, params, session, done, onStart, onParams, onRestore, onDone, onChallenge, onSaveFinding, onObserve }: {
  lesson: LessonId; params: Params; session?: ExplorationSession; done: string[];
  onStart: (spec: Exploration) => void; onParams: (params: Params) => void; onRestore: () => void;
  onDone: (id: string) => void; onChallenge: () => void;
  onSaveFinding: (spec: Exploration, prediction: Trend | null) => void;
  onObserve: (spec:Exploration) => void;
}) {
  const specs = explorations[lesson];
  const [selected, setSelected] = useSessionState("ExplorePanel:ExplorePanel:selected", session?.id || specs.find(s => !done.includes(s.id))?.id || specs[0].id);
  const spec = specs.find(s => s.id === selected) || specs[0];
  const [prediction, setPrediction] = useSessionState<Trend | null>("ExplorePanel:ExplorePanel:prediction", null), [revealed, setRevealed] = useSessionState("ExplorePanel:ExplorePanel:revealed", false), [message, setMessage] = useSessionState("ExplorePanel:ExplorePanel:message", '');
  const [saved, setSaved] = useSessionState("ExplorePanel:ExplorePanel:saved", false);
  const active = session?.id === spec.id;
  const a = useMemo(() => explorationParams(lesson, spec, 'a'), [lesson, spec]);
  const b = useMemo(() => explorationParams(lesson, spec, 'b'), [lesson, spec]);
  const reference = useMemo(() => active ? scanValues(lesson, a) : null, [active, lesson, a]);
  const current = useMemo(() => active ? scanValues(lesson, params) : null, [active, lesson, params]);
  const isA = sameParams(params, a), isB = sameParams(params, b);
  const labelId = useId(), count = specs.filter(s => done.includes(s.id)).length;
  const choices: Trend[] = spec.trend === 'undefined' ? ['down', 'up', 'undefined'] : ['up', 'down', 'same'];
  function choose(id: string) { setSelected(id); setPrediction(null); setRevealed(false); setSaved(false); setMessage(''); }
  return <section className="panel explore-panel" tabIndex={-1} aria-labelledby={labelId}>
    <div className="explore-heading"><div><span className="explore-kicker"><FlaskConical size={14}/>动手发现</span><h2 id={labelId}>选一个问题，马上试一试</h2></div><span className="explore-count">已探索 {count} / {specs.length}<small>独立于设计挑战进度</small></span></div>
    <div className="explore-choices" role="group" aria-label="短实验选择">{specs.map((s, i) => <button key={s.id} aria-pressed={spec.id === s.id} className={spec.id === s.id ? 'selected' : ''} onClick={() => choose(s.id)}><span>{done.includes(s.id) ? <Check size={16}/> : String(i + 1).padStart(2, '0')}</span><strong>{s.title}</strong>{done.includes(s.id) && <small>已探索</small>}</button>)}</div>
    <div className="explore-body"><div className="explore-prompt"><h3>{spec.question}</h3><p>{spec.observe}</p><div className="explore-condition"><span>A · {spec.axisLabel} <b>{spec.a} {spec.unit}</b></span><ArrowRight size={15}/><span>B · <b>{spec.b} {spec.unit}</b></span><small>其他参数固定在本实验参考条件；开始前的参数与对照可恢复。</small></div>
      {!active ? <button className="primary" onClick={() => { onStart(spec); setRevealed(false); setPrediction(null); setSaved(false); setMessage('已载入 A 条件。可先预测，再试 B 条件。'); }}>开始这个实验<ArrowRight size={15}/></button> : <>
        <div className="explore-prediction" role="group" aria-label="实验预测"><span>预测 {scanMetrics[lesson][spec.metric].label} 会…<small>可跳过</small></span>{choices.map(t => <button key={t} aria-pressed={prediction === t} onClick={() => setPrediction(t)}>{trendNames[t]}</button>)}</div>
        <div className="explore-actions"><button aria-pressed={isA} onClick={() => { onParams(a); setMessage('已切换到 A 参考条件。'); }}>A 参考条件</button><button className="primary" aria-pressed={isB} onClick={() => { onParams(b); setMessage('已切换到 B 试验条件。看读数差异，再查看解释。'); }}>试试 B 条件<ArrowRight size={15}/></button><button className="text-button" onClick={()=>onObserve(spec)}>观察波形 ↗</button></div>
      </>}
    </div>{active && reference && current && <div className="explore-readings"><div className="explore-reading-header"><strong>实时读数</strong><span>{isA ? '当前 A' : isB ? '当前 B' : '手动调整中'}</span></div><table><caption className="sr-only">A 参考与当前参数的行为模型读数</caption><thead><tr><th scope="col">指标</th><th scope="col">A</th><th scope="col">当前</th><th scope="col">变化</th></tr></thead><tbody>{scanMetrics[lesson].map((m, i) => { const av = reference.metrics[i], cv = current.metrics[i], delta = av === null || cv === null ? null : cv - av; return <tr key={m.label} className={i === spec.metric ? 'explore-target' : ''}><th scope="row">{m.label}<small>{m.unit}</small></th><td>{metricText(av)}</td><td>{metricText(cv)}</td><td>{delta === null ? '—' : (delta > 1e-12 ? '+' : '') + metricText(delta)}</td></tr>; })}</tbody></table><p className="explore-diagnostic">{current.diagnostic}</p><small className="explore-scope">即时读数来自本章行为模型；SPICE 结果需单独运行。</small></div>}</div>
    {active && <div className="explore-review"><button disabled={!isB} onClick={() => { setRevealed(true); onDone(spec.id); setMessage('已记录本次探索。预测与解释如下；可以继续调整或尝试下一项。'); }}>看结果与解释</button>{!isB && <span>切换到 B 条件后可核对。手动改动其他参数时，B 按钮会恢复本实验固定条件。</span>}
      {revealed && <div className="explore-result"><strong>{prediction === null ? '观察结论' : prediction === spec.trend ? '预测与结果一致' : '发现了一个值得记住的差异'} · {scanMetrics[lesson][spec.metric].label}{trendNames[spec.trend]}</strong><p>{spec.explanation}</p>{!isB && <small>这段解释对应 B 条件；当前参数已改变。</small>}<div className="explore-actions"><button disabled={!isB || saved} onClick={() => { onSaveFinding(spec, prediction); setSaved(true); }}>{saved ? '发现已保存' : '保存这次发现'}</button><button onClick={() => choose(specs[(specs.indexOf(spec) + 1) % specs.length].id)}>下一项探索<ArrowRight size={14}/></button><button className="text-button" onClick={onChallenge}>去设计挑战 ↗</button></div></div>}
    </div>}
    {session && <div className="explore-restore"><button className="text-button" onClick={() => { onRestore(); setRevealed(false); setMessage('已恢复开始探索前的参数与对照，探索记录保留。'); }}><RotateCcw size={14}/>恢复探索前的参数与对照</button><span>可在结果解释处保存这次发现，也可到电路与波形页保存参数。</span></div>}
    <p className="sr-only" role="status">{message}</p>
  </section>;
}
