import { useSessionState } from '../useSessionState';
import { useState } from 'react';
import type { SarStep } from '../models';
export function SarDecisionPractice({ steps, step, effective, onStep, onReset, enabled, onToggle }: {
  steps: SarStep[]; step: number; effective: number; onStep: () => void; onReset: () => void; enabled: boolean; onToggle: () => void;
}) {
  const [guesses, setGuesses] = useSessionState<{ bit: number; correct: boolean | null; keep: boolean; dac: number }[]>("SarDecisionPractice:SarDecisionPractice:guesses", []);
  const next = steps[step], last = guesses.at(-1);
  function answer(keep: boolean | null) {
    if (!next) return;
    setGuesses(v => [...v, { bit: next.bit, keep: next.keep, correct: keep === null ? null : keep === next.keep, dac: next.dac }]); onStep();
  }
  return <div className="sar-practice"><button aria-pressed={enabled} onClick={() => { setGuesses([]); onToggle(); }}>{enabled ? '退出手动判位' : '我来判断每一位'}</button>{enabled && <>
    <p>真实比较仍按模型执行；判断不同也会展示原因并继续。修改输入参数会重新开始。</p>
    {next ? <div className="sar-decision"><h3>试探 b{next.bit} · 码 {next.trial.toString(2).padStart(8, '0')}</h3><p>Vin + Vos = <b>{effective.toFixed(6)} V</b> · VDAC = <b>{next.dac.toFixed(6)} V</b></p><div className="button-row"><button onClick={() => answer(true)}>保留 1 · 输入 ≥ DAC</button><button onClick={() => answer(false)}>清除 0 · 输入 &lt; DAC</button><button className="text-button" onClick={() => answer(null)}>看答案并推进</button></div></div> : <p className="success-line">8 次比较完成。自行判断 {guesses.filter(g => g.correct).length} / {guesses.filter(g => g.correct !== null).length} 次一致；另查看答案 {guesses.filter(g => g.correct === null).length} 次。可回看下方逐位记录。</p>}
    {last && <p className="sar-decision-feedback" role="status"><strong>b{last.bit} · {last.correct === null ? '已展示答案' : last.correct ? '判断一致' : '这次方向相反'}</strong>：{effective.toFixed(6)} {last.keep ? '≥' : '<'} {last.dac.toFixed(6)} V，模型{last.keep ? '保留 1' : '清除 0'}。判据使用未舍入数值。</p>}
    <button className="text-button" onClick={() => { setGuesses([]); onReset(); }}>重新练习这次输入</button>
  </>}</div>;
}
