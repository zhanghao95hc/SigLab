import { Lightbulb, RotateCcw, BookmarkPlus, Check, SlidersHorizontal } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import type { LessonId, Params } from '../models';
import { lessons } from '../content';
import { extraControls, integerParams } from '../courseSchema';
import type { ControlSpec } from '../courseSchema';
import { sramControls } from '../sramSchema';
import { digitalControls } from '../digitalSchema';
import '../lab-instruments.css';
const controls: Record<LessonId, ControlSpec[]> = {
  ...extraControls,
  sram: sramControls,
  digital: digitalControls,
  mos: [
    { key: 'vgs', label: '栅极偏置', symbol: 'VGS', min: .2, max: 1.2, step: .01, unit: 'V', digits: 2 },
    { key: 'rd', label: '漏极电阻', symbol: 'RD', min: 1, max: 30, step: .5, unit: 'kΩ', digits: 1 },
    { key: 'width', label: '晶体管宽度', symbol: 'W', min: 2, max: 60, step: 1, unit: 'μm', digits: 0 },
    { key: 'cl', label: '负载电容', symbol: 'CL', min: .2, max: 10, step: .1, unit: 'pF', digits: 1 },
    { key: 'amplitude', label: '输入幅度', symbol: 'Ain', min: 1, max: 100, step: 1, unit: 'mV', digits: 0 },
  ],
  opamp: [
    { key: 'cc', label: '补偿电容', symbol: 'Cc', min: .2, max: 12, step: .1, unit: 'pF', digits: 1 },
    { key: 'cl', label: '负载电容', symbol: 'CL', min: 1, max: 50, step: 1, unit: 'pF', digits: 0 },
    { key: 'gmb', label: '缓冲器跨导', symbol: 'gmB', min: .005, max: 2, step: .005, unit: 'mS', digits: 3 },
  ],
  sar: [
    { key: 'vin', label: '单次采样电压', symbol: 'Vin', min: 0, max: 1, step: .001, unit: 'V', digits: 3 },
    { key: 'offset', label: '比较器失调', symbol: 'Vos', min: -10, max: 10, step: .5, unit: 'mV', digits: 1 },
    { key: 'mismatch', label: '权重失配', symbol: 'σ', min: 0, max: 2, step: .1, unit: '%', digits: 1 },
    { key: 'noise', label: '采样噪声', symbol: 'rms', min: 0, max: 3, step: .1, unit: 'mV', digits: 1 },
    { key: 'fin', label: '相干频点', symbol: 'k', min: 1, max: 127, step: 2, unit: '', digits: 0 },
  ],
};
function NumericInput({ value, min, max, step, label, onChange, integer = false }: { value: number; min: number; max: number; step: number; label: string; onChange: (v: number) => void; integer?: boolean }) {
  const [draft, setDraft] = useState(String(value)), sent = useRef(value);
  const [message, setMessage] = useState('');
  const feedbackId = useId();
  useEffect(() => { if (value !== sent.current) { sent.current = value; setDraft(String(value)); setMessage(''); } }, [value]);
  return <><input aria-label={label} aria-describedby={message ? feedbackId : undefined} type="number" min={min} max={max} step={step} value={draft} onChange={e => { const text = e.target.value; setDraft(text); setMessage(''); const v = e.target.valueAsNumber; if (Number.isFinite(v) && v >= min && v <= max && (!integer || Number.isInteger(v))) { sent.current = v; onChange(v); } }} onBlur={() => { const empty = draft.trim() === '', v = empty ? value : Number(draft); const parsed = integer ? Math.round(v) : v; const next = Number.isFinite(parsed) ? Math.max(min, Math.min(max, parsed)) : value; if (empty || !Number.isFinite(v)) setMessage(`已保留有效值 ${next}；范围 ${min}–${max}。`); else if (v !== next) setMessage(`范围 ${min}–${max}${integer ? '，需要整数' : ''}；已调整为 ${next}。`); sent.current = next; onChange(next); setDraft(String(next)); }} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.preventDefault(); setDraft(String(value)); setMessage(''); } }}/>{message && <span id={feedbackId} className="parameter-input-feedback" role="status">{message}</span>}</>;
}
export function Controls({ lesson, params, activeAxis, setParam, onReset, onSave, saved, answer, onAnswer, showPrediction }: { lesson: LessonId; params: Params; activeAxis?: string; setParam: (key: string, value: number) => void; onReset: () => void; onSave: () => void; saved: boolean; answer: number | null; onAnswer: (value: number | null) => void; showPrediction: boolean }) {
  const l = lessons[lesson];
  return <aside className="parameter-rail">
    <section className="panel parameter-panel"><h2><SlidersHorizontal size={18} aria-hidden="true"/>参数设置</h2>
      {lesson === 'opamp' && <div className="compensation-control">
        <span id="compensation-label">补偿方式</span>
        <div role="group" aria-labelledby="compensation-label" className="compensation-switch">
          {['普通 Miller', 'Ahuja'].map((name, mode) =>
            <button key={name} className={params.mode === mode ? 'active' : ''} aria-pressed={params.mode === mode} onClick={() => setParam('mode', mode)}>
              <i aria-hidden="true" style={{backgroundColor: mode === 0 ? 'var(--trace-primary)' : 'var(--trace-secondary)'}}/>{name}
            </button>)}
        </div>
        <p className="muted">切换电路、当前指标和 SPICE 仿真对象。两条曲线始终按相同参数叠加。</p>
      </div>}
      {lesson === 'architectures' && <div className="compensation-control"><span>选择架构</span><div role="group" aria-label="ADC 架构" className="compensation-switch">{['Flash', 'SAR', 'Pipeline'].map((name, mode) => <button key={name} className={params.arch === mode ? 'active' : ''} aria-pressed={params.arch === mode} onClick={() => setParam('arch', mode)}>{name}</button>)}</div></div>}
      {controls[lesson].map((c, i, all) => <div className={`control-container ${activeAxis === c.key ? 'is-exploring' : ''}`} key={c.key}>
        {c.group && c.group !== all[i - 1]?.group && <h3 className="control-group">{c.group}</h3>}
        <div className="control">
        {activeAxis === c.key && <p className="explore-axis-hint">本次探索：试着调整这一项</p>}
        <div className="control-label"><label htmlFor={c.key}>{c.label} <span>{c.symbol}</span></label><div className="number-control"><NumericInput value={params[c.key]} min={c.min} max={c.max} step={c.step} integer={integerParams[lesson]?.includes(c.key)} label={`${c.label}数值`} onChange={v => setParam(c.key, v)}/><span>{c.unit}</span></div></div>
        <input id={c.key} aria-label={c.label} aria-valuetext={c.unit ? `${params[c.key]} ${c.unit}` : undefined} type="range"
          min={c.min} max={c.max} step={c.step} value={params[c.key]}
          style={{ '--range-progress': `${(params[c.key] - c.min) / (c.max - c.min) * 100}%` } as React.CSSProperties}
          onChange={e => setParam(c.key, Number(e.target.value))}/>
        <div className="range-limits"><span>{c.min}</span><span>{c.max} {c.unit}</span></div>
        {c.key === 'gmb' && <p className="control-help">gmB 只影响 Ahuja 宏模型，值越小，电流缓冲能力越弱。MOS 仿真的 gm 由工作点决定。</p>}
      </div></div>)}
      <div className="button-row"><button onClick={onSave}><BookmarkPlus size={16}/>{saved ? '更新对照' : '保存对照'}</button><button className="subtle" onClick={onReset}><RotateCcw size={15}/>重置</button></div>
      {showPrediction&&<div className="prediction"><h3><Lightbulb size={18}/>先预测，再验证</h3><p>{l.prediction}</p><div className="answer-options">{l.answers.map((a, i) => <button key={a} aria-pressed={answer === i} className={answer === i ? 'chosen' : ''} onClick={() => onAnswer(i)}>{answer === i && <Check size={14}/>}<span>{a}</span></button>)}</div>
        {answer !== null && <p role="status" className="prediction-result"><strong>{answer === l.correct ? '预测正确。' : '再想一想。'}</strong>{l.explanation}</p>}
        {answer !== null && <button className="text-button retry-prediction" onClick={() => onAnswer(null)}>重新预测</button>}
      </div>}
    </section>
  </aside>;
}
