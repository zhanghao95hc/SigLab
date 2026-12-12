import { ArrowRight, SlidersHorizontal } from 'lucide-react';
import { courseHref, coursePages } from '../coursePages';
import type { LessonId } from '../courseSchema';
import { lessonTechnicalGuide } from '../lessonTechnicalGuide';

export function ExperimentPreview({lesson}:{lesson:LessonId}) {
  const guide=lessonTechnicalGuide[lesson];
  const target=coursePages(lesson,'lab').find(p=>p.id===guide.lab)!;
  return <aside className="experiment-preview" aria-label="对应实验">
    <h3><SlidersHorizontal size={17}/>动手验证</h3>
    <dl>
      <dt>使用模型</dt><dd>{guide.model}</dd>
      <dt>调整</dt><dd>{guide.parameter}</dd>
      <dt>观察</dt><dd>{guide.observation}</dd>
    </dl>
    <div className="expected-example"><strong>从默认参数出发</strong><p>{guide.check}</p></div>
    <a href={courseHref(lesson,'lab',guide.lab)}>{target.title}<ArrowRight size={17}/></a>
  </aside>;
}
