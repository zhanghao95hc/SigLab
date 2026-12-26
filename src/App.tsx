import { courseTransaction,mergeSetting,storedNotes } from './courseWrites';
import { useCourseNotebook } from './useCourseNotebook';
import { defaultMosNumerics, validateMosNumerics } from './mosNumerics';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, BookOpen, Bookmark, Check, ChevronsLeft, ChevronsRight, Flag, FlaskConical, Menu, Microchip, NotebookPen, PanelLeftClose, Trophy, Waves } from 'lucide-react';
import signalMark from './assets/signal.svg';
import { LessonSignal } from './components/LessonSignal';
import { spiceStatusLabels } from './spiceConnection';
import { defaults, validateParams } from './models';
import type { LessonId, Params } from './models';
import { lessons } from './content';
import { Controls } from './components/Controls';
import { CourseContinuation, CourseSubnav, LabDirectory } from './components/CourseSubpages';
import { isExtraLesson, lessonIds } from './courseSchema';
import { References, Theory } from './components/LessonText';
import { CourseMap } from './components/Dialogs';
import { readStored, validateCourseParams, writeStored } from './storage';
import type { Experiment } from './storage';
import { defaultMosStimulus, validateMosStimulus } from './mosStimulus';
import { defaultMosDesign, validateMosDesign } from './mosDesign';
import { useSpiceConnection } from './useSpiceConnection';
import { explorationParams, explorations, findingNote, validateExplorationProgress, validateExplorationSessions } from './explorations';
import type { Exploration, Trend } from './explorations';
import { ExplorationContext } from './components/ExplorationDock';
import { LessonBoundary } from './components/LessonBoundary';
import { SessionScope } from './useSessionState';
import { stopRestoringReadingPosition, useReadingPosition } from './useReadingPosition';
import { courseHref, coursePages, courseTabs as tabs, readCourseLocation,learningTierLabels } from './coursePages';
import type { CourseTab } from './coursePages';
import './course-pages.css';
import './course-reading.css';
import './course-shell.css';
import { lessonTechnicalGuide } from './lessonTechnicalGuide';
import { courseVersion } from './buildInfo';
import { captureCourseExperimentSnapshot,restoreCourseExperimentSnapshot } from './courseExperimentSnapshot';
const ids = lessonIds;
const tabIcons = {principles:BookOpen, lab:FlaskConical, challenge:Trophy, references:Bookmark};
const ExplorePanel = lazy(() => import('./components/ExplorePanel').then(m => ({ default: m.ExplorePanel })));
const Lab=lazy(()=>import('./components/Lab').then(m=>({default:m.Lab})));
const ExtraLab=lazy(()=>import('./components/ExtraLab').then(m=>({default:m.ExtraLab})));
const SramLab = lazy(() => import('./components/SramLab').then(m => ({ default: m.SramLab })));
const DigitalLab = lazy(() => import('./components/DigitalLab').then(m => ({ default: m.DigitalLab })));
const AcquisitionProject = lazy(() => import('./components/AcquisitionProject').then(m => ({ default: m.AcquisitionProject })));
const Records = lazy(()=>import('./components/Records'));
const Challenge = lazy(()=>import('./components/CourseChallenge'));
const CourseMeasurements = lazy(() => import('./components/CourseMeasurements'));
function initialParams() {
  return readStored('params', defaults, validateCourseParams);
}
export default function CourseApp() {
  const navigationRef = useRef<HTMLElement>(null);
  const [collapsed, setCollapsed] = useState(() => readStored('sidebar-collapsed', false, value => value===true));
  const observation = useRef<{lesson:LessonId;page:string;spec:Exploration}|null>(null);
  const [route,setRoute] = useState(() => readCourseLocation(location.hash)), [allParams, setAllParams] = useState(initialParams);
  const {lesson,tab,page}=route, pages=coursePages(lesson,tab), currentPage=pages.find(p=>p.id===page)!;
  const reading=tab==='principles'&&page!=='concepts';
  const pageHeading=useRef<HTMLHeadingElement>(null), firstPage=useRef(true);
  const [legacyOpamp] = useState(() => readStored<number>('opamp-model-version', 1) !== 2);
  const [answers, setAnswers] = useState<Record<string, number | null>>(() => readStored('answers', {}, v => { if (!v || typeof v !== 'object') return {}; return Object.fromEntries(Object.entries(v).filter(([k, n]) => ids.includes(k as LessonId) && (k !== 'opamp' || !legacyOpamp) && Number.isInteger(n) && Number(n) >= 0 && Number(n) < 3)); }));
  const [completed, setCompleted] = useState<LessonId[]>(() => readStored('completed', [], v => Array.isArray(v) ? [...new Set(v.filter(id => ids.includes(id) && (id !== 'opamp' || !legacyOpamp)))] : []));
  const [compares, setCompares] = useState<Partial<Record<LessonId, Params>>>(() => {
    const sessions = readStored('exploration-sessions-v1', {}, validateExplorationSessions);
    return Object.fromEntries(ids.filter(id => sessions[id]).map(id => [id, explorationParams(id, explorations[id].find(s => s.id === sessions[id]!.id)!, 'a')]));
  }), [dialog, setDialog] = useState<'records' | 'map' | null>(null), [mobileNav, setMobileNav] = useState(false), [toast, setToast] = useState('');
  const notebook=useCourseNotebook(setToast);
  const {records,notes,updateNote}=notebook;
  const [mosDesign, setMosDesign] = useState(() => readStored('mos-design-v1', defaultMosDesign, validateMosDesign));
  const [mosStimulus, setMosStimulus] = useState(() => readStored('mos-stimulus-v1', defaultMosStimulus, validateMosStimulus));
  const [mosNumerics, setMosNumerics] = useState(() => readStored('mos-numerics-v1', defaultMosNumerics, validateMosNumerics));
  const spiceConnection = useSpiceConnection();
  const [explorationProgress, setExplorationProgress] = useState(() => readStored('explorations-v1', { version: 1 as const, done: [] as string[] }, validateExplorationProgress));
  const [explorationSessions, setExplorationSessions] = useState(() => readStored('exploration-sessions-v1', {}, validateExplorationSessions));
  const params = allParams[lesson], content = lessons[lesson];
  useReadingPosition(lesson,tab,page);
  const explorationSession = explorationSessions[lesson];
  const explorationAxis = explorations[lesson].find(s => s.id === explorationSession?.id)?.axis;
  const activeExploration = explorations[lesson].find(s => s.id === explorationSession?.id);
  useEffect(() => { const fn = () => setRoute(readCourseLocation(location.hash)); window.addEventListener('hashchange',fn); return () => window.removeEventListener('hashchange',fn); }, []);
  useEffect(() => {
    const nav = navigationRef.current?.querySelector('nav');
    const active = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !active || !nav.clientHeight) return;
    // Scroll only the sidebar. The lesson body has its own saved reading position.
    const bounds=nav.getBoundingClientRect(), row=active.getBoundingClientRect();
    if (row.bottom>bounds.bottom) nav.scrollTop+=row.bottom-bounds.bottom;
    else if (row.top<bounds.top) nav.scrollTop-=bounds.top-row.top;
  }, [lesson, mobileNav]);
  useEffect(() => {
    if(firstPage.current){firstPage.current=false;return;}
    pageHeading.current?.focus({preventScroll:true});
  },[lesson,tab,page]);
  useEffect(()=>{
    const pending=observation.current, root=document.getElementById('lesson-content');
    if(!pending||!root||pending.lesson!==lesson||pending.page!==page||tab!=='lab')return;
    const finish=()=>{
      const el=pending.spec.target?document.getElementById(pending.spec.target):root.querySelector<HTMLElement>('[data-main-observation]');
      if(!el)return false;
      observation.current=null;
      Array.from(el.querySelectorAll<HTMLButtonElement>('.plot-tabs button')).find(b=>b.textContent===pending.spec.view||b.dataset.observationView===pending.spec.view)?.click();
      stopRestoringReadingPosition();
      el.scrollIntoView({block:'start',behavior:'instant'});
      el.focus({preventScroll:true});
      return true;
    };
    if(finish())return;
    const observer=new MutationObserver(()=>{if(finish())observer.disconnect();});
    observer.observe(root,{childList:true,subtree:true});
    return()=>observer.disconnect();
  },[lesson,tab,page]);
  useEffect(() => { if (!toast) return; const id = setTimeout(() => setToast(''), 4500); return () => clearTimeout(id); }, [toast]);
  useEffect(()=>{const archive=()=>setToast('当前仿真结果仍可使用，但无法存入历史存档，请导出结果备份。'),settings=()=>setToast('当前参数仍可使用，但浏览器无法保存设置，请导出当前实验备份。');window.addEventListener('signal-lab:archive-unavailable',archive);window.addEventListener('signal-lab:setting-unavailable',settings);return()=>{window.removeEventListener('signal-lab:archive-unavailable',archive);window.removeEventListener('signal-lab:setting-unavailable',settings);};},[]);
  useEffect(() => {
    if (!mobileNav) return;
    const previous = document.activeElement, previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    navigationRef.current?.querySelector<HTMLElement>('[aria-current="page"]')?.focus();
    function keyboard(e: KeyboardEvent) {
      if (e.key === 'Escape') { e.preventDefault(); setMobileNav(false); return; }
      if (e.key !== 'Tab') return;
      const items = Array.from(navigationRef.current?.querySelectorAll<HTMLElement>('a[href],button:not([disabled])') || []).filter(el => el.getClientRects().length);
      if (!items.length) return;
      if (e.shiftKey && document.activeElement === items[0]) { e.preventDefault(); items.at(-1)?.focus(); }
      else if (!e.shiftKey && document.activeElement === items.at(-1)) { e.preventDefault(); items[0].focus(); }
    }
    const media = matchMedia('(max-width:680px)'), resize = () => { if (!media.matches) setMobileNav(false); };
    document.addEventListener('keydown', keyboard); media.addEventListener('change', resize);
    return () => { document.body.style.overflow = previousOverflow; document.removeEventListener('keydown', keyboard); media.removeEventListener('change', resize); if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true }); };
  }, [mobileNav]);
  // Never write a validated fallback back to storage simply because the course mounted.
  const settings = useMemo(() => ({
    params: allParams, answers, completed,
    'mos-design-v1': mosDesign, 'mos-stimulus-v1': mosStimulus, 'mos-numerics-v1': mosNumerics,
    'explorations-v1': explorationProgress, 'exploration-sessions-v1': explorationSessions,
  }), [allParams, answers, completed, mosDesign, mosStimulus, mosNumerics, explorationProgress, explorationSessions]);
  const previousSettings = useRef<typeof settings | null>(null);
  const migrateOpamp = useRef(legacyOpamp);
  useEffect(() => {
    const previous = previousSettings.current;
    let ok = true;
    for (const key of Object.keys(settings) as (keyof typeof settings)[]) {
      if (!previous || settings[key] === previous[key]) continue;
      if (migrateOpamp.current && (key === 'answers' || key === 'completed')) continue;
      void courseTransaction(()=>{
        const raw=localStorage.getItem('signal-lab:'+key);
        const latest=raw===null?previous[key]:JSON.parse(raw);
        if(!writeStored(key,mergeSetting(key,previous[key],settings[key],latest)))throw Error();
      }).catch(()=>setToast('浏览器存储不可用。当前操作仍有效，请导出实验记录备份。'));
    }
    // Only promote the version after both records have dropped the old op-amp progress.
    if (migrateOpamp.current && (!previous || settings.answers !== previous.answers || settings.completed !== previous.completed)) {
      if (writeStored('answers', settings.answers) && writeStored('completed', settings.completed) && writeStored('opamp-model-version', 2)) migrateOpamp.current = false;
      else ok = false;
    }
    previousSettings.current = settings;
    if (!ok) setToast('浏览器存储不可用。当前操作仍有效，请导出实验记录备份。');
  }, [settings]);
  function navigate(id: LessonId, targetTab: CourseTab = 'principles', targetPage?:string) {
    const href=courseHref(id,targetTab,targetPage);
    if(location.hash!==href)location.hash=href;
    setDialog(null);setMobileNav(false);
  }
  function focusTab(next: CourseTab) {
    if(next!==tab)navigate(lesson,next);
    document.getElementById(`tab-${next}`)?.focus({preventScroll:true});
  }
  function observe(spec:Exploration){
    const target=spec.target==='digital-timing'?'timing':'core';
    observation.current={lesson,page:target,spec};
    navigate(lesson,'lab',target);
  }
  const applyParams=(p:Params)=>setAllParams(v=>({...v,[lesson]:validateParams(lesson,p)}));
  const clearCompare=()=>setCompares(v=>({...v,[lesson]:undefined}));
  function updateParam(key: string, value: number) { setAllParams(v => ({ ...v, [lesson]: validateParams(lesson, { ...v[lesson], [key]: value }) })); }
  function saveRecord() {
    try {
      const snapshot=captureCourseExperimentSnapshot(route,{design:mosDesign,stimulus:mosStimulus,numerics:mosNumerics},localStorage);
      const r: Experiment = { id: crypto.randomUUID(), lesson, params: { ...params }, note: notes[lesson] || '', at: new Date().toISOString(), modelVersion: lesson === 'opamp' ? 2 : 1,snapshot };
      setCompares(v => ({ ...v, [lesson]: { ...params } })); notebook.edit({add:[r]},'已保存完整实验，可恢复当前子页、参数、管级配置和测量条件。');
    }catch(error){setToast('实验未保存：'+(error as Error).message);}
  }
  async function loadRecord(record:Experiment){
    if(!notebook.canRestore()){setToast('请先等待保存完成或处理未保存的记录和笔记。');return;}
    if(record.snapshot){
      try{
        const href=await courseTransaction(()=>{
          const current=storedNotes(localStorage)[record.lesson]??'';
          if(current!==(notes[record.lesson]??'')&&current!==record.note)throw Error('另一页修改了本章笔记，请先核对最新版本。');
          return restoreCourseExperimentSnapshot(record.snapshot!,record.params,record.note,localStorage);
        });
        location.hash=href;location.reload();
      }
      catch(error){setToast('实验未恢复：'+(error as Error).message);}
      return;
    }
    setAllParams(v=>({...v,[record.lesson]:record.params}));updateNote(record.lesson,record.note);
    navigate(record.lesson,'lab','core');setToast('已载入旧记录中的参数与笔记。');
  }
  function startExploration(spec: Exploration) {
    setExplorationSessions(v => ({ ...v, [lesson]: { id: spec.id, original: v[lesson]?.original || { ...params }, originalCompare: v[lesson] ? v[lesson]!.originalCompare : compares[lesson] || null } }));
    const a = explorationParams(lesson, spec, 'a');
    setAllParams(v => ({ ...v, [lesson]: a })); setCompares(v => ({ ...v, [lesson]: a }));
  }
  function restoreExploration() {
    if (!explorationSession) return;
    setAllParams(v => ({ ...v, [lesson]: explorationSession.original }));
    setCompares(v => ({ ...v, [lesson]: explorationSession.originalCompare || undefined }));
    setExplorationSessions(v => { const next = { ...v }; delete next[lesson]; return next; });
  }
  function saveFinding(spec: Exploration, prediction: Trend | null) {
    const r: Experiment = { id: crypto.randomUUID(), lesson, params: { ...params }, note: findingNote(lesson, spec, prediction, params, notes[lesson] || ''), at: new Date().toISOString(), modelVersion: lesson === 'opamp' ? 2 : 1 };
    notebook.edit({add:[r]},'已保存这次发现与 A/B 参数，实验参考 A 保留。');
  }
  const close = () => setDialog(null);
  const guide = lessonTechnicalGuide[lesson];
  const SidebarToggle=collapsed?ChevronsRight:ChevronsLeft;
  const engineStatus=spiceConnection.status;
  const engineLabel=engineStatus==='ready'?'ngspice 已连接':spiceStatusLabels[engineStatus];
  return <SessionScope scope={lesson}><div className={'app-shell'+(collapsed?' sidebar-collapsed':'')}>
    {mobileNav && <div className="navigation-scrim" aria-hidden="true" onClick={() => setMobileNav(false)}/>}
    <aside id="course-navigation" ref={navigationRef} className={`sidebar ${mobileNav ? 'mobile-open' : ''}`}>
      <a className="brand" href="#intro" onClick={() => navigate('intro')}><img src={signalMark} width="52" height="34" alt=""/><strong>Signal Lab</strong></a>
      <button className="mobile-nav-close icon-button" aria-label="收起导航" onClick={() => setMobileNav(false)}><PanelLeftClose size={20}/></button>
      <div className="chapter-label" aria-hidden="true">课程单元</div>
      <nav aria-label="课程单元">
        {ids.map(id => <button key={id} className={'nav-item'+(lesson===id?' active':'')} aria-current={lesson===id?'page':undefined} onClick={()=>navigate(id)}>
          <span className="nav-number">{String(lessons[id].number).padStart(2,'0')}</span>
          <span>{lessons[id].title}</span>
          {completed.includes(id)&&<Check size={15} aria-label="已完成"/>}
        </button>)}
      </nav>
      <div className="sidebar-bottom">
        <button className="nav-item" onClick={()=>{setDialog('map');setMobileNav(false);}}><BookOpen size={19}/>课程地图</button>
        <a className="nav-item" href="#workbench"><Microchip size={20}/>电路工作台<ArrowRight size={18}/></a>
        <div className="learning-progress"><Flag size={18}/><span>挑战进度</span><strong>{completed.length} / {ids.length}</strong></div>
        <progress className="course-progress" aria-label="课程完成进度" value={completed.length} max={ids.length}/>
        <button className="nav-item" onClick={()=>{setDialog('records');setMobileNav(false);}}><NotebookPen size={19}/>我的笔记</button>
      </div>
    </aside>
    <div className="main-shell">
      <header className="topbar">
        <div className="breadcrumb">
          <button className="mobile-menu icon-button" aria-label="打开课程导航" aria-expanded={mobileNav} aria-controls="course-navigation" onClick={()=>setMobileNav(true)}><Menu size={21}/></button>
          <button className="desktop-menu" aria-label={collapsed?'展开课程导航':'收起课程导航'} title={collapsed?'展开课程导航':'收起课程导航'}
            aria-expanded={!collapsed} aria-controls="course-navigation" onClick={()=>{setCollapsed(!collapsed);writeStored('sidebar-collapsed',!collapsed);}}>
            <SidebarToggle size={18}/>
          </button>
          <span>{content.group}</span><span className="slash">/</span><span>单元 {String(content.number).padStart(2,'0')}</span>
        </div>
        <div className="course-actions">
          <span className="engine-light" data-engine={engineStatus} title={engineLabel} role="status"><span>{engineLabel}</span></span>
          <button onClick={()=>{setDialog('records');setMobileNav(false);}}><NotebookPen size={16}/>实验记录{records.length>0&&<span className="record-count">{records.length}</span>}</button>
        </div>
      </header>
      <main className="course-main">
        <div className={'lesson-heading'+(reading?' compact study-heading':tab==='lab'&&page!=='overview'?' compact':'')}>
          <div><h1>{content.title}</h1>{!reading&&<p>{content.subtitle}</p>}</div>
          <LessonSignal lesson={lesson}/>
        </div>
        <div className="lesson-tabs" role="tablist" aria-label="学习内容">{tabs.map(({ id, title }, i) => { const Icon=tabIcons[id];return <button role="tab" id={`tab-${id}`} key={id} aria-selected={tab === id} aria-controls="lesson-content" tabIndex={tab === id ? 0 : -1} onKeyDown={e => {
          let next: CourseTab | undefined;
          if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') next = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length].id;
          if (e.key === 'Home') next = tabs[0].id;
          if (e.key === 'End') next = tabs[tabs.length - 1].id;
          if (next) { e.preventDefault(); focusTab(next); }
        }} className={tab === id ? 'active' : ''} onClick={() => focusTab(id)}><Icon size={18} aria-hidden="true"/>{title}</button>;})}</div>
        {pages.length>1&&<CourseSubnav route={route} pages={pages} queue={tab==='lab'?spiceConnection.queue:undefined} onPage={id=>navigate(lesson,tab,id)}/>}
        <div id="lesson-content" role="tabpanel" aria-labelledby={'tab-'+tab} tabIndex={0} data-course-page={page}>
          <h2 className="course-sr-heading" ref={pageHeading} tabIndex={-1}>{currentPage.title}</h2>
          {tab==='lab'&&page!=='overview'&&<header className="experiment-heading">
            <div><strong>{currentPage.tier&&learningTierLabels[currentPage.tier]} · 约 {currentPage.minutes} 分钟</strong>
              <p>{guide.lab===page?guide.question:currentPage.description}</p>
            </div>
            <button onClick={saveRecord}>保存当前完整实验</button>
            {guide.lab===page&&<details className="lab-check"><summary>{guide.model} · 核对示例</summary>
              <p>从本章默认参数开始。{guide.check} <a href={courseHref(lesson,'principles','model')}>回看公式与模型</a></p>
            </details>}
          </header>}
          <ExplorationContext.Provider value={activeExploration&&tab==='lab'?{
            title:activeExploration.title,a:explorationParams(lesson,activeExploration,'a'),b:explorationParams(lesson,activeExploration,'b'),
            current:params,onParams:applyParams,onBack:()=>navigate(lesson,'lab','explore'),
          }:null}>
          <div className={'workspace'+(tab==='principles'||tab==='references'?' reading-workspace':'')+(!currentPage.controls?' course-single-column':'')}>
            <div className="primary-column">
              <LessonBoundary key={lesson+'-'+tab+'-'+page}>
              {tab==='principles'&&<Theory lesson={lesson} page={page} params={params} onExperiment={id=>navigate(lesson,'lab',id)}/>}
              {tab==='lab'&&(page==='overview'?<LabDirectory route={route} pages={pages}/>:
                page==='explore'?<Suspense fallback={<p>正在加载探索实验…</p>}><ExplorePanel lesson={lesson} params={params} session={explorationSession} done={explorationProgress.done}
                  onStart={startExploration} onParams={applyParams} onRestore={restoreExploration} onObserve={observe}
                  onDone={id=>setExplorationProgress(v=>v.done.includes(id)?v:{version:1,done:[...v.done,id]})} onChallenge={()=>focusTab('challenge')} onSaveFinding={saveFinding}/></Suspense>:
                page==='acquisition'?<Suspense fallback={<p>正在加载联合项目…</p>}><AcquisitionProject lesson={lesson}/></Suspense>:
                page==='measurements'?<Suspense fallback={<p>正在加载课程测量…</p>}><CourseMeasurements lesson={lesson} params={params} connection={spiceConnection}/></Suspense>:
                lesson==='digital'?<Suspense fallback={<p>正在加载数字 CMOS 实验…</p>}><DigitalLab page={page} params={params} setParam={updateParam} onParams={applyParams} compare={compares[lesson]||null} clearCompare={clearCompare} connection={spiceConnection}/></Suspense>:
                lesson==='sram'?<Suspense fallback={<p>正在加载 SRAM 实验…</p>}><SramLab page={page} params={params} setParam={updateParam} onParams={applyParams} compare={compares[lesson]||null} clearCompare={clearCompare} connection={spiceConnection}/></Suspense>:
                isExtraLesson(lesson)?<Suspense fallback={<p>正在加载本章实验…</p>}><ExtraLab page={page} lesson={lesson} params={params} setParam={updateParam} onParams={applyParams} compare={compares[lesson]||null} clearCompare={clearCompare} spiceConnection={spiceConnection}/></Suspense>:
                <Suspense fallback={<p>正在加载本章实验…</p>}><Lab page={page} lesson={lesson} params={params} design={mosDesign} onDesign={setMosDesign} stimulus={mosStimulus} onStimulus={setMosStimulus} numerics={mosNumerics} onNumerics={setMosNumerics} onParams={applyParams} compare={compares[lesson]||null} clearCompare={clearCompare} spiceConnection={spiceConnection}/></Suspense>)}
              {tab==='challenge'&&<Suspense fallback={<p role="status">正在加载设计挑战…</p>}><Challenge lesson={lesson} params={params} predictionCorrect={answers[lesson]===content.correct} onComplete={()=>setCompleted(v=>v.includes(lesson)?v:[...v,lesson])} note={notes[lesson]||''} setNote={value=>updateNote(lesson,value)} refreshNotes={notebook.refreshNotes} onSave={saveRecord}/></Suspense>}
              {tab==='references'&&<References lesson={lesson}/>}
              </LessonBoundary>
              {pages.length>1&&<CourseContinuation route={route} pages={pages}/>}
            </div>
            {currentPage.controls&&<Controls key={lesson} lesson={lesson} params={params} activeAxis={tab==='lab'&&page==='core'?explorationAxis:undefined} showPrediction={tab==='challenge'||page==='core'}
              setParam={updateParam} onReset={()=>{setAllParams(v=>({...v,[lesson]:{...defaults[lesson]}}));setToast('已恢复默认参数。');}}
              onSave={saveRecord} saved={Boolean(compares[lesson])} answer={answers[lesson]??null} onAnswer={value=>setAnswers(v=>({...v,[lesson]:value}))}/>}
          </div>
          </ExplorationContext.Provider>
        </div>
        <footer className="model-footer"><Waves size={14}/>教学模型 · {content.model}<span>v{courseVersion} · 结果用于理解模型与设计取舍</span></footer>
      </main>
    </div>
    {dialog === 'map' && <CourseMap onClose={close} onNavigate={id => navigate(id)} explorationDone={explorationProgress.done} completed={completed} onReset={() => { setCompleted([]); setAnswers({}); setToast('挑战进度与预测答案已重置；探索记录保留。'); }}/ >}
    {dialog === 'records' && <Suspense fallback={<p className="toast" role="status">正在打开实验记录…</p>}>
      <Records notebook={notebook} lesson={lesson} allParams={allParams} message={toast} onClose={close} onSave={saveRecord} onLoad={loadRecord}
        onCompare={(id,p)=>{setCompares(v=>({...v,[id]:p}));navigate(id,'lab','core');setToast('已设置对照曲线。');}}/>
    </Suspense>}
    {notebook.blocked&&!dialog?<div className="toast" role="alert">{toast||'存在未保存的笔记或实验'} <button onClick={()=>setDialog('records')}>查看与处理</button></div>:toast && <div className="toast" role="status"><Check size={17}/>{toast}</div>}
  </div></SessionScope>;
}
