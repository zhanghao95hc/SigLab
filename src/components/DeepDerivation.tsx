import type { LessonId } from '../models';
import { deepLessons } from '../deepContent';
import { lessonIntroductions } from '../lessonIntroductions';
import { ExperimentPreview } from './ExperimentPreview';
import { RetainedDetails } from './RetainedDetails';
import { lazy, Suspense } from 'react';
const Formula=lazy(()=>import('./Formula'));
export function SelfTest({ lesson }: { lesson: LessonId }) {
  return <div className="reading-columns">
    <div>
      <h2>先预测，再核对</h2>
      <p>先说明你的判断和依据，再展开参考答案。</p>
      {deepLessons[lesson].questions.map(([q,a],i)=><details className="deep-question" key={q}><summary>{i+1}. {q}</summary><p>{a}</p></details>)}
      <div className="primer-example"><strong>换一个条件再想想</strong><p>{lessonIntroductions[lesson].experiment}</p></div>
    </div>
    <ExperimentPreview lesson={lesson}/>
  </div>;
}
export function DeepDerivation({ lesson }: { lesson: LessonId }) {
  return <div className="deep-derivation">{deepLessons[lesson].topics.map((topic,index)=>
    <RetainedDetails key={topic.title} className="reading-topic" stateKey={'derivation:'+topic.title} initialOpen={index===0}>
      <summary><b>{String(index+1).padStart(2,'0')}</b>{topic.title}</summary>
      {open=>open&&<div className="derivation-body">
        <div>
          <ol>{topic.steps.map(step=><li key={step}>{step}</li>)}</ol>
          <Suspense fallback={<p>正在排版推导式…</p>}>
            <div className="derivation-equations">{topic.equation.map(expression=><Formula key={expression} expression={expression}/>)}</div>
          </Suspense>
        </div>
        <div className="derivation-notes"><strong>代入验算</strong><p>{topic.example}</p><strong>适用条件</strong><p>{topic.boundary}</p></div>
      </div>}
    </RetainedDetails>
  )}</div>;
}
