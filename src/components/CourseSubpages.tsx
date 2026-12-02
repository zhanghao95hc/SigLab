import { ArrowLeft, ArrowRight, ListTree } from 'lucide-react';
import { courseHref,courseLearningPaths,learningTierLabels } from '../coursePages';
import type { CourseLocation, CoursePage } from '../coursePages';
import type { LessonId } from '../courseSchema';
import type { SpiceQueue } from '../spiceConnection';
import { lessons } from '../content';

export function CourseSubnav({route,pages,queue,onPage}:{route:CourseLocation;pages:CoursePage[];queue?:SpiceQueue;onPage:(id:string)=>void}){
 const index=pages.findIndex(p=>p.id===route.page);
 const link=(p:CoursePage)=>courseHref(route.lesson,route.tab,p.id);
 return <nav className="course-subnav" aria-label={route.tab==='lab'?'本章实验子页':'本章原理子页'}>
  <label className="course-subpage-picker"><ListTree size={17}/><span>本章子页</span><select aria-label="选择本章子页" value={route.page} onChange={e=>onPage(e.target.value)}>
   {pages.map((p,i)=><option key={p.id} value={p.id}>{String(i+1).padStart(2,'0')} · {p.title}</option>)}
  </select></label>
  <div className="course-page-arrows">
   {index>0&&<a href={link(pages[index-1])} aria-label={'上一子页 · '+pages[index-1].title}><ArrowLeft size={16}/></a>}
   <span aria-label={'第 '+(index+1)+' 页，共 '+pages.length+' 页'}>{index+1} / {pages.length}</span>
   {index<pages.length-1&&<a href={link(pages[index+1])} aria-label={'下一子页 · '+pages[index+1].title}><ArrowRight size={16}/></a>}
  </div>
  {queue?.waiting ? <output className="lab-queue-indicator" aria-live="polite">仿真队列 · {queue.running} 运行 / {queue.waiting} 等待</output>:null}
 </nav>;
}

export function LabDirectory({route,pages}:{route:CourseLocation;pages:CoursePage[]}){
 const routePlan=courseLearningPaths[route.lesson];
 const cards=(items:CoursePage[])=> <ol>{items.map(p=><li key={p.id}><a href={courseHref(route.lesson,'lab',p.id)}>
  <strong>{p.title}</strong><span>{p.expected}</span><small>约 {p.minutes} 分钟</small><ArrowRight aria-hidden="true" size={17}/>
 </a></li>)}</ol>;
 return <section className="panel course-directory" aria-label="本章实验路线"><h3>推荐从基础路线开始</h3>
  <p>前置知识 · {routePlan.prerequisite}</p>
  <section aria-label="基础路线"><h4>基础路线</h4>{cards(routePlan.basic.map(id=>pages.find(p=>p.id===id)!))}</section>
  {(['validation','extension'] as const).map(tier=><details key={tier} className="course-route-group"><summary>{learningTierLabels[tier]} · {pages.filter(p=>p.tier===tier).length} 项</summary>
   <p>{tier==='validation'?'用真实数据检查基础路线中的预测，记录窗口、目标和误差来源。':'结合已保存的基准，继续探索参数取舍和联合采集项目。'}</p>
   {cards(pages.filter(p=>p.tier===tier))}</details>)}
 </section>;
}

export function CourseContinuation({route,pages}:{route:CourseLocation;pages:CoursePage[]}){
 const index=pages.findIndex(p=>p.id===route.page);
 const previous=pages[index-1],next=pages[index+1];
 if(route.tab==='lab'&&route.page==='overview')return null;
 const basic=courseLearningPaths[route.lesson].basic,basicIndex=basic.indexOf(route.page);
 const recommended=route.tab==='lab'&&basicIndex>=0?pages.find(p=>p.id===(basic[basicIndex+1]??courseLearningPaths[route.lesson].validation[0])):undefined;
 return <nav className="course-continuation" aria-label="相邻子页">
  {previous&&<a href={courseHref(route.lesson,route.tab,previous.id)}><ArrowLeft size={15}/><span>上一页<strong>{previous.title}</strong></span></a>}
  {(recommended??next)&&<a href={courseHref(route.lesson,route.tab,(recommended??next)!.id)}><span>{recommended?'下一步推荐':'下一页'}<strong>{(recommended??next)!.title}</strong></span><ArrowRight size={15}/></a>}
  {!next&&route.tab==='principles'&&<a href={courseHref(route.lesson,'lab')}><span>开始动手<strong>进入交互实验</strong></span><ArrowRight size={15}/></a>}
 </nav>;
}

export function LabTasks({lesson,summary}:{lesson:LessonId;summary?:string}){
 return <section className="panel experiment-guide"><h3>操作步骤</h3>
  {summary&&<p className="unit-summary">{summary}</p>}
  <ol>{lessons[lesson].tasks.map(task=><li key={task}>{task}</li>)}</ol>
  <details><summary>模型假设与适用范围</summary><p>{lessons[lesson].assumptions}</p></details>
 </section>;
}
