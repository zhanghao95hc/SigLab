import { useSessionState } from '../useSessionState';
import { lazy, Suspense, useMemo, useState } from 'react';
import { ArrowRight, ArrowUpRight, Check, Circle, Lightbulb, Trophy } from 'lucide-react';
import type { LessonId, Params } from '../models';
import { challenge } from '../models';
import { lessons } from '../content';
import { isExtraLesson } from '../courseSchema';
import { extraChallenge } from '../extraModels';
import { cmfbLectureUrl } from '../cmfb';
import { sramChallenge } from '../sram';
import { digitalChallenge } from '../digital';
import { sameParams } from '../explorations';
import { lessonIntroductions } from '../lessonIntroductions';
import { deepLessons } from '../deepContent';
import { RetainedDetails } from './RetainedDetails';
const Formula = lazy(() => import('./Formula'));
const DeepDerivation = lazy(() => import('./DeepDerivation').then(m => ({ default: m.DeepDerivation })));
const FoldedPerformanceGuide=lazy(()=>import('./FoldedPerformanceGuide'));
const AdcArchitectureGuide = lazy(() => import('./AdcArchitectureGuide'));
const SramVariationGuide = lazy(() => import('./SramVariationGuide'));
const PrincipleWalkthrough = lazy(() => import('./PrincipleWalkthrough').then(m => ({ default: m.PrincipleWalkthrough })));
export function Theory({ lesson, page, params, onExperiment }: { lesson: LessonId; page:string; params: Params; onExperiment: (page?:string) => void }) {
  const intro=lessonIntroductions[lesson];
  return <article className="panel lesson-article theory-article">
    {page==='concepts'&&<section className="lesson-primer" aria-label="本章概念导读">
      <h3>它是什么？</h3><p>{intro.what}</p>
      <h3>为什么要学它？</h3><p>{intro.why}</p>
      <h3>它如何工作？</h3><p>{intro.process}</p>
      <div className="primer-example"><strong>用一个例子理解</strong><p>{intro.example}</p></div>
      <div className="theory-handoff"><h3>动手前想一想</h3><p>{intro.experiment}</p><button onClick={()=>onExperiment()}>进入交互实验<ArrowRight size={16}/></button></div>
    </section>}
    {page==='figures'&&<Suspense fallback={<p className="muted">正在加载电路与波形图解…</p>}><PrincipleWalkthrough lesson={lesson}/></Suspense>}
    {page==='model'&&<>
      <p className="article-intro">{lessons[lesson].goal}</p>
      {lessons[lesson].theory.map((t, i) => <RetainedDetails stateKey={"model:"+t.title} initialOpen={i===0} className="theory-model-topic" key={t.title}><summary>{String(i+1).padStart(2,'0')} · {t.title}</summary><section><h3>{t.title}</h3><p>{t.text}</p>{t.formula && <Suspense fallback={<p className="muted">正在排版公式…</p>}><Formula expression={t.formula}/></Suspense>}</section></RetainedDetails>)}
      <div className="notice"><strong>本章模型与适用条件</strong><p>{lessons[lesson].assumptions}</p></div>
    </>}
    {page==='performance-guide'&&<Suspense fallback={<p>正在加载全差分性能指标…</p>}><FoldedPerformanceGuide params={params} onExperiment={onExperiment}/></Suspense>}
    {page==='atlas'&&<Suspense fallback={<p>正在加载 ADC 架构图谱…</p>}><AdcArchitectureGuide/></Suspense>}
    {page==='variation-guide'&&<Suspense fallback={<p>正在加载 SRAM 变异原理…</p>}><SramVariationGuide/></Suspense>}
    {page==='derivation'&&<Suspense fallback={<p>正在加载分步推导…</p>}><DeepDerivation lesson={lesson}/></Suspense>}
    {page==='self-test'&&<><p>先口述原因，再展开参考解释。</p>{deepLessons[lesson].questions.map(([q,a])=><details className="deep-question" key={q}><summary>{q}</summary><p>{a}</p></details>)}
      <p className="notice">试着按「参数变化 → 方程变化 → 指标收益 → 设计代价」解释一次扫描，再到设计挑战保存记录。</p></>}
  </article>;
}
export function References({ lesson }: { lesson: LessonId }) {
  return <article className="panel lesson-article"><h2>沿着经典教材深入</h2><p className="article-intro">以下书目与原始论文用于理论依据及延伸阅读。本教程的讲解、推导组织与实验为原创编写。</p><div className="reading-list">{lessons[lesson].references.map(r => <a href={r.url} target="_blank" rel="noreferrer" key={r.title}><div><p>{r.author}</p><h3>{r.title}</h3><span>{r.chapter}</span></div><ArrowUpRight size={19}/></a>)}</div>{lesson === 'sampling' && <p>SC-CMFB 延伸：<a href={cmfbLectureUrl} target="_blank" rel="noreferrer">Schreier / Caldwell · ECE1371 Lecture 7，7-43～7-46</a>（输出共模检测、定期刷新与电容反馈）。本教程所选变体的电荷推导与验证见交互实验。</p>}<p className="muted">链接指向出版社、论文 DOI 或官方配套页面。不同语言版本的页码可能不同，请按章节标题查找。</p></article>;
}
export function Challenge({ lesson, params, predictionCorrect, onComplete, note, setNote, onSave }: { lesson: LessonId; params: Params; predictionCorrect: boolean; onComplete: () => void; note: string; setNote: (v: string) => void; onSave: () => void }) {
  const [checkedParams, setCheckedParams] = useSessionState<Params | null>("LessonText:Challenge:checkedParams", null), [hint, setHint] = useSessionState("LessonText:Challenge:hint", false);
  const [checkedPrediction, setCheckedPrediction] = useSessionState("LessonText:Challenge:checkedPrediction", false);
  const checked = checkedParams !== null, currentChecked = checkedParams !== null && sameParams(checkedParams, params) && checkedPrediction === predictionCorrect;
  const c = useMemo(() => lesson === 'digital' ? digitalChallenge(params) : lesson === 'sram' ? sramChallenge(params) : isExtraLesson(lesson) ? extraChallenge(lesson, params) : challenge(lesson, params), [lesson, params]);
  return <article className="panel lesson-article challenge-article"><h2><Trophy size={21}/>设计挑战</h2><p className="article-intro">{lessons[lesson].challenge}</p><div className="requirements">{c.checks.map(r => <div key={r.label}>{currentChecked && r.pass ? <Check size={18} className="success"/> : <Circle size={17}/>}<span>{r.label}</span><strong>{checked ? r.value : '等待检查'}</strong></div>)}</div><div className="button-row"><button className="primary" onClick={() => { setCheckedParams({ ...params }); setCheckedPrediction(predictionCorrect); if (c.pass && predictionCorrect) onComplete(); }}>检查当前设计</button><button onClick={() => setHint(v => !v)}><Lightbulb size={16}/>思路提示</button></div>
    {hint && <p className="notice">{lessons[lesson].hint}</p>}
    {checked && <p role="status" className={currentChecked && c.pass ? 'success-line' : 'notice'}>{!currentChecked ? '参数或预测答案已更新，上方显示当前估计值。请重新检查，核对这次设计。' : c.pass ? predictionCorrect ? '设计达标，已记录本单元完成。试着解释你的取舍，再保存实验记录。' : '指标已达标。请先正确回答右侧预测题，再检查设计以完成本单元。' : '还有指标未满足。调整右侧参数后，再检查当前设计。'}</p>}
    <label className="note-label" htmlFor="reasoning">我的设计解释</label><textarea id="reasoning" placeholder="记录预测、修改了哪些参数，以及为什么这样选择……" value={note} maxLength={20000} onChange={e => setNote(e.target.value)}/><button onClick={onSave}>保存参数与解释</button><p className="muted">完成状态表示通过本教学模型的挑战；你可以随时回到实验继续探索。</p></article>;
}
