import { ArrowRight, SlidersHorizontal } from 'lucide-react';
import { courseHref, coursePages } from '../coursePages';
import type { LessonId } from '../courseSchema';
import { lessonTechnicalGuide } from '../lessonTechnicalGuide';

export function ExperimentPreview({lesson,example=false}:{lesson:LessonId;example?:boolean}) {
  const guide=lessonTechnicalGuide[lesson];
  const target=coursePages(lesson,'lab').find(p=>p.id===guide.lab)!;
  return <aside className="experiment-preview" aria-label="对应实验">
    <h3><SlidersHorizontal size={17}/>{example?'代入一组参数':'动手验证'}</h3>
    {example?<p>{guide.check}</p>:<dl>
      <dt>使用模型</dt><dd>{guide.model}</dd>
      <dt>调整</dt><dd>{guide.parameter}</dd>
      <dt>观察</dt><dd>{guide.observation}</dd>
    </dl>}
    <a href={courseHref(lesson,'lab',guide.lab)}>{example?'去实验验证':target.title}<ArrowRight size={17}/></a>
  </aside>;
}
