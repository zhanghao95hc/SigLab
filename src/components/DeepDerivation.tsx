import type { LessonId } from '../models';
import { deepLessons } from '../deepContent';
export function DeepDerivation({ lesson }: { lesson: LessonId }) {
  return <div className="deep-derivation">{deepLessons[lesson].topics.map(t => <section key={t.title}><h3>{t.title}</h3><ol>{t.steps.map(s => <li key={s}>{s}</li>)}</ol><p className="deep-equation">{t.equation}</p><p><strong>验算：</strong>{t.example}</p><p className="notice"><strong>适用边界：</strong>{t.boundary}</p></section>)}</div>;
}
