import type { LessonId } from '../models';
import { deepLessons } from '../deepContent';
import { lessonIntroductions } from '../lessonIntroductions';
import { modelFocus } from '../modelFocus';
import { ExperimentPreview } from './ExperimentPreview';
import { RetainedDetails } from './RetainedDetails';
import { lazy, Suspense } from 'react';
const Formula=lazy(()=>import('./Formula'));
export function SelfTest({ lesson }: { lesson: LessonId }) {
  return <div className="reading-columns">
    <div>
      <h2>{modelFocus[lesson].predict}</h2>
      <details className="check-prediction"><summary>核对答案</summary><p>{modelFocus[lesson].answer}</p></details>
      <h3>再想一步</h3>
      {deepLessons[lesson].questions.map(([q,a],i)=><details className="deep-question" key={q}><summary>{i+1}. {q}</summary><p>{a}</p></details>)}
      <div className="primer-example"><strong>实验思考</strong><p>{lessonIntroductions[lesson].experiment}</p></div>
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
