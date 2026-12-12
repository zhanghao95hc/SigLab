import { ArrowLeft, ArrowRight, Clock3, ListTree, Route } from 'lucide-react';
import scope from '../assets/route-scope.webp';
import chip from '../assets/route-chip.webp';
import board from '../assets/route-board.webp';
import { courseHref,courseLearningPaths,learningTierLabels } from '../coursePages';
import type { CourseLocation, CoursePage } from '../coursePages';
import type { LessonId } from '../courseSchema';
import type { SpiceQueue } from '../spiceConnection';
import { lessons } from '../content';
import { lessonTechnicalGuide } from '../lessonTechnicalGuide';

const tiers = ['basic','validation','extension'] as const;
const instruments={basic:scope,validation:chip,extension:board};
const pageNumber = (index:number)=>String(index+1).padStart(2,'0');

export function CourseSubnav({route,pages,queue,onPage}:{route:CourseLocation;pages:CoursePage[];queue?:SpiceQueue;onPage:(id:string)=>void}){
 const index=pages.findIndex(p=>p.id===route.page);
 const link=(p:CoursePage)=>courseHref(route.lesson,route.tab,p.id);
 if(route.tab==='principles'){
  const current=pages[index];
  return <nav className="course-subnav principles-nav" aria-label="本章原理子页">
   <div className="principle-links">
    {pages.filter(p=>!p.optional).map((p,i)=><a key={p.id} href={link(p)} aria-label={p.title} aria-current={current===p?'page':undefined}>
     <b>{pageNumber(i)}</b><span className="long-name">{p.title}</span><span className="short-name">{p.shortTitle}</span>
    </a>)}
   </div>
   <select className="optional-picker" aria-label="进阶选读" value={current.optional?current.id:''} onChange={e=>onPage(e.target.value)}>
    <option disabled value="">选读</option>
    {pages.filter(p=>p.optional).map(p=><option key={p.id} value={p.id}>{p.title}</option>)}
   </select>
  </nav>;
 }
 const option=(p:CoursePage)=><option key={p.id} value={p.id}>{pageNumber(pages.indexOf(p))} · {p.title}</option>;
 const overview=route.page==='overview';
 return <nav className={'course-subnav lab-nav'+(overview?' route-index':'')} aria-label="本章实验子页">
  {overview&&<h2><Route size={22}/>实验路线</h2>}
  {!overview&&<a className="course-directory-back" href={courseHref(route.lesson,'lab')}><ListTree size={17}/>实验路线</a>}
  <label className="course-subpage-picker"><select aria-label="选择本章子页" value={route.page} onChange={e=>onPage(e.target.value)}>
   {overview?<option value="overview">跳转到实验…</option>:option(pages[0])}
   {tiers.map(tier=><optgroup key={tier} label={learningTierLabels[tier]}>{pages.filter(p=>p.tier===tier).map(option)}</optgroup>)}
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
 const guide=lessonTechnicalGuide[route.lesson];
 const cards=(items:CoursePage[])=> <ol>{items.map(p=><li key={p.id}><a href={courseHref(route.lesson,'lab',p.id)}
   title={guide.lab===p.id?guide.model:undefined}>
  <b aria-hidden="true">{pageNumber(pages.indexOf(p))}</b>
  <strong>{p.title}</strong><span>{p.expected}</span><small><Clock3 size={15} aria-hidden="true"/>约 {p.minutes} 分钟</small><ArrowRight aria-hidden="true" size={18}/>
 </a></li>)}</ol>;
 return <section className="course-directory" aria-label="本章实验路线">
  {tiers.map(tier=>{
   const items=pages.filter(p=>p.tier===tier);
   return <section key={tier} data-tier={tier} aria-label={learningTierLabels[tier]}>
    <div className="route-intro">
     <img src={instruments[tier]} alt="" width="240" height="112"/>
     <h3>{learningTierLabels[tier]}</h3>
     <p>{tier==='basic'?'先熟悉'+routePlan.prerequisite+'。':tier==='validation'?'核对模型、测量窗口和验收条件。':'选做进阶实验，比较不同的设计取舍。'}</p>
    </div>
    {cards(items)}
   </section>;
  })}
 </section>;
}

export function CourseContinuation({route,pages}:{route:CourseLocation;pages:CoursePage[]}){
 const index=pages.findIndex(p=>p.id===route.page);
 if(route.tab==='lab'&&route.page==='overview')return null;
 const optional=pages[index].optional;
 const previous=optional?pages.find(p=>p.id==='model'):pages[index-1];
 const next=optional?pages.find(p=>p.id==='self-test'):pages[index+1]?.optional?undefined:pages[index+1];
 return <nav className="course-continuation" aria-label="相邻子页">
  {previous&&<a href={courseHref(route.lesson,route.tab,previous.id)}><ArrowLeft size={15}/><span>{optional?'返回主线':'上一页'}<strong>{previous.title}</strong></span></a>}
  {next&&<a href={courseHref(route.lesson,route.tab,next.id)}><span>{next.tier&&next.tier!==pages[index].tier?learningTierLabels[next.tier]:'下一页'}<strong>{next.title}</strong></span><ArrowRight size={15}/></a>}
  {!next&&route.tab==='principles'&&<a href={courseHref(route.lesson,'lab')}><span>开始动手<strong>进入交互实验</strong></span><ArrowRight size={15}/></a>}
  {!next&&route.tab==='lab'&&<a href={courseHref(route.lesson,'challenge')}><span>检查学习成果<strong>进入设计挑战</strong></span><ArrowRight size={15}/></a>}
 </nav>;
}

export function LabTasks({lesson,summary}:{lesson:LessonId;summary?:string}){
 return <section className="panel experiment-guide"><h3>操作步骤</h3>
  {summary&&<p className="unit-summary">{summary}</p>}
  <ol>{lessons[lesson].tasks.map(task=><li key={task}>{task}</li>)}</ol>
  <details><summary>模型假设与适用范围</summary><p>{lessons[lesson].assumptions}</p></details>
 </section>;
}
