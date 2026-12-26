import { lazy, Suspense } from 'react';
import { ArrowUpRight } from 'lucide-react';
import type { LessonId, Params } from '../models';
import { lessons } from '../content';
import { cmfbLectureUrl } from '../cmfb';
import { RetainedDetails } from './RetainedDetails';
import { lessonIntroductions } from '../lessonIntroductions';
import { lessonTechnicalGuide } from '../lessonTechnicalGuide';
import { ExperimentPreview } from './ExperimentPreview';
const ModelReader = lazy(() => import('./ModelReader'));
const DeepDerivation = lazy(() => import('./DeepDerivation').then(m => ({ default: m.DeepDerivation })));
const SelfTest = lazy(() => import('./DeepDerivation').then(m => ({ default: m.SelfTest })));
const FoldedPerformanceGuide=lazy(()=>import('./FoldedPerformanceGuide'));
const AdcArchitectureGuide = lazy(() => import('./AdcArchitectureGuide'));
const SramVariationGuide = lazy(() => import('./SramVariationGuide'));
const PrincipleWalkthrough = lazy(() => import('./PrincipleWalkthrough').then(m => ({ default: m.PrincipleWalkthrough })));
export function Theory({ lesson, page, params, onExperiment }: { lesson: LessonId; page:string; params: Params; onExperiment: (page?:string) => void }) {
  const intro=lessonIntroductions[lesson];
  const guide=lessonTechnicalGuide[lesson];
  return <article className={'panel lesson-article theory-article topic-'+page}>
    {page==='concepts'&&<div className="reading-columns">
      <section className="lesson-primer" aria-label="本章概念导读">
        <h2>{guide.question}</h2>
        <p>{intro.what}</p><p>{intro.process}</p>
        <p className="primer-answer">{guide.reason}</p>
        <h3>设计取舍</h3><p>{intro.why}</p>
        <RetainedDetails className="primer-example" stateKey="intro-example"><summary>看一个例子</summary><p>{intro.example}</p></RetainedDetails>
      </section>
      <ExperimentPreview lesson={lesson}/>
    </div>}
    {page==='figures'&&<Suspense fallback={<p className="muted">正在加载电路与波形图解…</p>}><PrincipleWalkthrough lesson={lesson}/></Suspense>}
    {page==='model'&&<Suspense fallback={<p role="status">正在排版公式…</p>}><ModelReader lesson={lesson}/></Suspense>}
    {page==='performance-guide'&&<Suspense fallback={<p>正在加载全差分性能指标…</p>}><FoldedPerformanceGuide params={params} onExperiment={onExperiment}/></Suspense>}
    {page==='atlas'&&<Suspense fallback={<p>正在加载 ADC 架构图谱…</p>}><AdcArchitectureGuide/></Suspense>}
    {page==='variation-guide'&&<Suspense fallback={<p>正在加载 SRAM 变异原理…</p>}><SramVariationGuide/></Suspense>}
    {page==='derivation'&&<Suspense fallback={<p>正在加载分步推导…</p>}><DeepDerivation lesson={lesson}/></Suspense>}
    {page==='self-test'&&<Suspense fallback={<p>正在加载自测题…</p>}><SelfTest lesson={lesson}/></Suspense>}
  </article>;
}
export function References({ lesson }: { lesson: LessonId }) {
  return <article className="panel lesson-article"><h2>沿着经典教材深入</h2><p className="article-intro">以下书目与原始论文用于理论依据及延伸阅读。本教程的讲解、推导组织与实验为原创编写。</p><div className="reading-list">{lessons[lesson].references.map(r => <a href={r.url} target="_blank" rel="noreferrer" key={r.title}><div><p>{r.author}</p><h3>{r.title}</h3><span>{r.chapter}</span></div><ArrowUpRight size={19}/></a>)}</div>{lesson === 'sampling' && <p>SC-CMFB 延伸：<a href={cmfbLectureUrl} target="_blank" rel="noreferrer">Schreier / Caldwell · ECE1371 Lecture 7，7-43～7-46</a>（输出共模检测、定期刷新与电容反馈）。本教程所选变体的电荷推导与验证见交互实验。</p>}<p className="muted">链接指向出版社、论文 DOI 或官方配套页面。不同语言版本的页码可能不同，请按章节标题查找。</p></article>;
}
