import { useSessionState } from '../useSessionState';
import { useMemo, useState } from 'react';
import type { LessonId, Params } from '../models';
import type { CmfbConfig } from '../cmfb';
import { buildCmfbMotion, buildMotionDemo, motionVariants } from '../motionModels';
import { MotionPlayer } from './MotionPlayer';
import { NumericParameter } from './NumericParameter';
import '../motion.css';

export function LessonMotion({ lesson, params }: { lesson: LessonId; params: Params }) {
  const variants = motionVariants[lesson], [variant, setVariant] = useSessionState("LessonMotion:LessonMotion:variant", variants?.[0].id), [vin, setVin] = useSessionState("LessonMotion:LessonMotion:vin", .63);
  const demo = useMemo(() => buildMotionDemo(lesson, { ...params, motionVin: vin }, variant), [lesson, params, variant, vin]);
  return <div className="lesson-motion">
    {variants && <div className="motion-variants" role="group" aria-label="过程动画内容">{variants.map(v => <button key={v.id} aria-pressed={variant === v.id} className={variant === v.id ? 'active' : ''} onClick={() => setVariant(v.id)}>{v.label}</button>)}</div>}
    {lesson === 'digital' && variant === 'controller' && <label className="motion-vin">控制演示 Vin / V <NumericParameter label="动画控制器采样输入" value={vin} min={0} max={1} step={.01} onValue={setVin}/></label>}
    <MotionPlayer key={`${lesson}:${variant}:${JSON.stringify(params)}:${vin}`} demo={demo}/>
  </div>;
}
export function CmfbMotion({ config }: { config: CmfbConfig }) {
  const demo = useMemo(() => buildCmfbMotion(config), [config]);
  return <div className="lesson-motion"><MotionPlayer key={JSON.stringify(config)} demo={demo}/></div>;
}
