import type { LessonId } from '../models';
import { deepLessons } from '../deepContent';
export function SelfTest({ lesson }: { lesson: LessonId }) {
  return <>
    <p>先口述原因，再展开参考解释。</p>
    {deepLessons[lesson].questions.map(([q,a])=><details className="deep-question" key={q}><summary>{q}</summary><p>{a}</p></details>)}
    <p className="notice">试着按「参数变化 → 方程变化 → 指标收益 → 设计代价」解释一次扫描，再到设计挑战保存记录。</p>
  </>;
}
export function DeepDerivation({ lesson }: { lesson: LessonId }) {
  return <div className="deep-derivation">{deepLessons[lesson].topics.map(t => <section key={t.title}><h3>{t.title}</h3><ol>{t.steps.map(s => <li key={s}>{s}</li>)}</ol><p className="deep-equation">{t.equation}</p><p><strong>验算：</strong>{t.example}</p><p className="notice"><strong>适用边界：</strong>{t.boundary}</p></section>)}</div>;
}
