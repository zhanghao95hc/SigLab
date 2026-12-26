import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { lessons, roadmap } from '../content';
import type { LessonId } from '../models';
import { lessonIds } from '../courseSchema';
import { explorations } from '../explorations';
export function Dialog({ title, onClose, children, wide = false, className = '', locked = false }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean; className?: string; locked?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current, previous = document.activeElement;
    window.dispatchEvent(new CustomEvent('signal-lab:mos-window-open',{detail:'native-dialog'}));
    dialog?.showModal();
    return () => {
      dialog?.close();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);
  return <dialog ref={ref} className={`dialog ${wide ? 'wide' : ''} ${className}`} onCancel={e => {
    // Escape must not dismiss a circuit preview that hosts an open MOS inspector.
    if (locked || e.currentTarget.querySelector('.sch-mos-window')) e.preventDefault();
    else onClose();
  }} onClick={e => { if (!locked && e.target === e.currentTarget) onClose(); }} aria-label={title}><div className="dialog-inner"><div className="dialog-header"><h2>{title}</h2><button className="icon-button" aria-label="关闭弹窗" disabled={locked} onClick={onClose}><X size={20}/></button></div>{children}</div></dialog>;
}
export function CourseMap({ onClose, onNavigate, completed, explorationDone = [], onReset }: { onClose: () => void; onNavigate: (lesson: LessonId) => void; completed: LessonId[]; explorationDone?: string[]; onReset: () => void }) {
  return <Dialog wide title="课程地图" onClose={onClose}><p className="article-intro">沿着数据采集链学习：模拟前端 → 采样 → 数据转换 → 数字输出 → SRAM 缓存。</p><p className="muted">{lessonIds.length} 个单元均可学习。每单元按原理讲解 → 交互实验 → 设计挑战 → 参考阅读展开；进入章节先学习概念与工作过程，再通过预测题和指标检查记录完成。</p><div className="course-map-progress"><span>短实验探索 <strong>{explorationDone.length} / {lessonIds.reduce((sum,id)=>sum+explorations[id].length,0)}</strong></span><span>设计挑战 <strong>{completed.length} / {lessonIds.length}</strong></span></div><div className="roadmap">{roadmap.map(({ id, title, description }, i) => <div key={id}><span className="roadmap-number">{String(i + 1).padStart(2, '0')}</span><div><h3>{title}</h3><p>{description}</p><small className="roadmap-status">已探索 {explorations[id].filter(s => explorationDone.includes(s.id)).length} / 3 · {completed.includes(id) ? "挑战已完成" : "挑战待完成"}</small></div><button onClick={() => onNavigate(id)}>{completed.includes(id) ? '复习' : '进入学习'}</button></div>)}</div><p className="notice">主线使用 8 位 SAR 逐位理解转换；综合项目独立使用 12 位理想采集链检查噪声和建立预算。SRAM 单元承接数字输出与缓存预算；数字 CMOS 单元补齐逻辑门、寄存器时序和 SAR 控制。首版深度为行为级系统与关键模块 SPICE，未包含完整晶体管级 ADC、存储器宏或版图流程。</p><button onClick={onReset}>重置挑战进度与预测答案</button></Dialog>;
}
