import { useSessionState } from '../useSessionState';
import { ExplorationDock } from './ExplorationDock';
import { LessonMotion } from './LessonMotion';
import { lazy, Suspense, useMemo, useState } from 'react';
import { Download, Maximize2, RotateCcw, SkipForward, X } from 'lucide-react';
import type { ExtraLessonId, Params } from '../models';
import { extraModel } from '../extraModels';
import { lessons } from '../content';
import { download } from '../storage';
import { ExtraDiagram, diagramNote } from './ExtraDiagram';
import { Plot } from './Plot';
import type { Series } from './Plot';
import { CircuitViewer } from './CircuitViewer';
import { LinkedMosBudget } from './OpampAcquisitionBudget';
import { ExtraSpice } from './ExtraSpice';
import { ContinuousSamplingLab } from './ContinuousSamplingLab';
import { LabTasks } from './CourseSubpages';
import { courseHref, performancePages } from '../coursePages';
import type { PerformanceMode } from '../foldedPerformance';
import type { SpiceConnection } from '../spiceConnection';
const DeepLessonLab = lazy(() => import('./DeepLessonLab').then(m => ({ default: m.DeepLessonLab })));
const ScCmfbLab = lazy(() => import('./ScCmfbLab').then(m => ({ default: m.ScCmfbLab })));
const SamplingSpectrum = lazy(() => import('./SamplingSpectrum').then(m => ({ default: m.SamplingSpectrum })));
const FoldedPerformanceLab=lazy(()=>import('./FoldedPerformanceLab'));
const FoldedSpice = lazy(() => import('./FoldedSpice').then(m => ({ default: m.FoldedSpice })));
const BiasGeneratorLab = lazy(() => import('./BiasGeneratorLab').then(m => ({ default: m.BiasGeneratorLab })));
const BiasSystemLab = lazy(() => import('./BiasSystemLab').then(m => ({ default: m.BiasSystemLab })));
const AdcArchitectureSpectrum = lazy(() => import('./AdcArchitectureSpectrum'));

type ExtraLabProps={lesson:ExtraLessonId;params:Params;setParam:(key:string,value:number)=>void;onParams:(p:Params)=>void;compare:Params|null;clearCompare:()=>void;spiceConnection:SpiceConnection};
export function ExtraLab({page,...props}:ExtraLabProps&{page:string}){
  const {lesson,params,onParams,spiceConnection}=props;
  if(page==='core')return <ExtraCore {...props}/>;
  const performanceMode=(Object.keys(performancePages) as PerformanceMode[]).find(mode=>performancePages[mode]===page);
  let experiment;
  if(page==='scan')experiment=<DeepLessonLab lesson={lesson} params={params} onParams={onParams}/>;
  else if(page==='method')experiment=<LabTasks lesson={lesson}/>;
  else if(page==='shaping')experiment=<AdcArchitectureSpectrum/>;
  else if(page==='spectrum')experiment=<SamplingSpectrum params={params}/>;
  else if(page==='continuous')experiment=<ContinuousSamplingLab params={params} connection={spiceConnection} onParams={onParams}/>;
  else if(page==='sc-cmfb')experiment=<ScCmfbLab connection={spiceConnection}/>;
  else if(page==='bias-generator')experiment=<BiasGeneratorLab connection={spiceConnection}/>;
  else if(page==='startup')experiment=<BiasSystemLab connection={spiceConnection}/>;
  else if(performanceMode||page==='offset-mc')experiment=<FoldedPerformanceLab params={params} connection={spiceConnection} mode={performanceMode??'offset'} monte={page==='offset-mc'}/>;
  else if(page==='spice')experiment=lesson==='folded'?<FoldedSpice params={params} connection={spiceConnection}/>:
    (lesson==='intro'||lesson==='sampling')?<ExtraSpice lesson={lesson} params={params} connection={spiceConnection}/>:null;
  else if(['codes','architecture-table','bias-budget','budget'].includes(page))experiment=<ExtraData lesson={lesson} params={params}/>;
  return <div className="lab-column"><Suspense fallback={<p className="panel">正在加载本页实验…</p>}>{experiment}</Suspense></div>;
}
function ExtraData({lesson,params}:{lesson:ExtraLessonId;params:Params}){
 const model=useMemo(()=>extraModel(lesson,params),[lesson,params]),table=model.table;
 if(!table)return null;
 return <div className="lab-column"><section className="panel unit-table-panel"><h3>{lesson==='delta'?'12 位采集链 · 输入参考预算':lesson==='architectures'?'同一约束下的三种架构':lesson==='folded'?'偏置与余量设计表':'关键进位码检查'}</h3>
  <div className="table-scroll"><table aria-label={lesson==='delta'?'采集链误差预算':'模型数值明细'}><thead><tr>{table.columns.map(c=><th key={c}>{c}</th>)}</tr></thead><tbody>{table.rows.map((row,i)=><tr key={i}>{row.map((cell,j)=><td key={j}>{cell}</td>)}</tr>)}</tbody></table></div>
 </section>{lesson==='delta'&&<LinkedMosBudget/>}</div>;
}
function ExtraCore({lesson,params,setParam,compare,clearCompare}:ExtraLabProps) {
  const model = useMemo(() => extraModel(lesson, params), [lesson, params]);
  const reference = useMemo(() => compare ? extraModel(lesson, compare) : null, [lesson, compare]);
  const [viewId, setView] = useSessionState("ExtraLab:ExtraLab:viewId", model.views[0].id), [selected, setSelected] = useSessionState("ExtraLab:ExtraLab:selected", ''), [phase, setPhase] = useSessionState("ExtraLab:ExtraLab:phase", 0), [tick, setTick] = useSessionState("ExtraLab:ExtraLab:tick", 0), [expanded, setExpanded] = useState(false);
  const view = model.views.find(v => v.id === viewId) || model.views[0];
  const series: Series[] = [...view.series];
  const prior = reference?.views.find(v => v.id === view.id)?.series.filter(v => !v.dashed).at(-1);
  if (prior) series.push({ ...prior, label: '已存对照 · ' + prior.label, dashed: true, color: 'var(--trace-reference)' });
  const selectNode = (id: string) => { setSelected(id); if (lesson === 'dac' && /^b[0-7]$/.test(id)) setParam('code', params.code ^ (1 << Number(id[1]))); };
  const diagram = <ExtraDiagram lesson={lesson} params={params} model={model} phase={phase} selectedView={view.id} tick={tick} onSelect={selectNode} selected={selected}/>;
  const actions = <>
    {lesson==='folded'&&<div className="button-row"><a href={courseHref(lesson,'lab','performance-ac')}>性能测试</a><a href={courseHref(lesson,'lab','bias-generator')}>同位管偏置实验</a></div>}
    {lesson==='architectures'&&<a href={courseHref(lesson,'lab','shaping')}>比较 SAR、ΔΣ 与 NS-SAR 频谱</a>}
    {lesson === 'sampling' && <div role="group" aria-label="采样电路模式" className="diagram-view-switch">{['采样保持', 'φ1 采入电荷', 'φ2 转移电荷'].map((label, i) => <button key={label} className={phase === i ? 'active' : ''} aria-pressed={phase === i} onClick={() => { setPhase(i); setSelected(''); }}>{label}</button>)}</div>}
    {lesson === 'architectures' && params.arch === 2 && <div className="pipeline-controls"><button onClick={() => setTick(v => v + 1)}><SkipForward size={15}/>推进一拍</button><button onClick={() => setTick(0)}><RotateCcw size={15}/>复位流水线</button><span>每级同时推进，编号从样本 0 开始</span></div>}
    {lesson === 'dac' && <div className="dac-bits" role="group" aria-label="DAC 数字位">{Array.from({ length: 8 }, (_, i) => { const bit = 7 - i, active = Boolean(params.code & (1 << bit)); return <button key={bit} aria-label={'翻转 b' + bit} aria-pressed={active} className={active ? 'active' : ''} onClick={() => selectNode('b' + bit)}><small>b{bit}</small>{active ? '1' : '0'}</button>; })}</div>}
  </>;
  const inspector = selected && <div className="node-inspector"><span><strong>{selected}</strong> · {diagramNote(lesson, selected)}</span><button className="icon-button" aria-label="关闭节点信息" onClick={() => setSelected('')}><X size={16}/></button></div>;
  return <div className="lab-column">
    <section className="panel circuit-panel extra-circuit"><div className="panel-title"><h2>{lesson === 'delta' && view.id.startsWith('chain') ? '12 位采集链 · 综合预算' : lessons[lesson].title + ' · 实验'}</h2><span className="region">{lesson === 'device' || lesson === 'bias' || lesson === 'folded' ? 'MOS 拓扑 / 解析模型' : '行为 / 解析模型'}</span></div>
      <div className="unit-toolbar"><span>点击器件查看说明 · 画布可横向滚动</span><button className="text-button" onClick={() => setExpanded(true)}><Maximize2 size={14}/>放大电路</button></div>
      {actions}{diagram}{inspector}
      <div className="metrics">{model.metrics.map(([label, value]) => <div key={label}><span>{label}</span><strong>{value}</strong></div>)}</div>
      {lesson !== 'folded' && <LessonMotion lesson={lesson} params={params}/>}
    </section>
    <section className="panel chart-panel" data-main-observation tabIndex={-1}><ExplorationDock/><div className="plot-tabs" role="group" aria-label="测量视图">{model.views.map(v => <button key={v.id} data-observation-view={v.id} aria-pressed={view.id === v.id} className={view.id === v.id ? 'active' : ''} onClick={() => { setView(v.id); setSelected(''); }}>{v.label}</button>)}</div>
      {compare && <div className="compare-label">灰色虚线对应保存时的同一测量视图<button onClick={clearCompare} aria-label="移除对照"><X size={13}/></button></div>}
      <div className="legend">{series.map(s => <span key={s.label}><i style={{ borderColor: s.color, borderStyle: s.dashed ? 'dashed' : 'solid' }}/>{s.label}</span>)}</div>
      <Plot key={view.id} title={view.label} series={series} xLabel={view.x} yLabel={view.y} xDomain={view.xDomain} yDomain={view.yDomain} formatX={view.logX ? v => '10^' + v.toFixed(1) : undefined} formatY={view.digitsY === undefined ? undefined : v => v.toFixed(view.digitsY)}/>
      <div className="chart-footer"><span>{view.note}</span><button className="text-button" onClick={() => download(lesson + '-' + view.id + '.csv', 'series,x,y\n' + series.flatMap(s => s.points.map(p => s.label + ',' + p.x + ',' + p.y)).join('\n'), 'text/csv;charset=utf-8')}><Download size={14}/>CSV</button></div>
      {view.logX && <p className="plot-note">CSV 的 x 列为 log₁₀(横轴数值)，刻度以 10 的幂显示。</p>}
      {lesson === 'delta' && view.id === 'ntf' && <p className="notice">白量化误差近似：未整形带内功率 {(10 * Math.log10(model.values.white / .5)).toFixed(2)} dBFS，整形后 {(10 * Math.log10(model.values.shaped / .5)).toFixed(2)} dBFS。上方“带内改善”是两者之差。OSR 加倍时，一阶整形噪声约降 9 dB；未整形噪声也降约 3 dB，所以相对优势约增 6 dB。此处 dBFS 以 ±1 V 满幅正弦的 0.5 V² 为参考。</p>}
      {model.warnings.map(w => <p className="notice" key={w}>{w}</p>)}
    </section>
    {expanded && <CircuitViewer title={lessons[lesson].title + ' · 电路画布'} onClose={() => setExpanded(false)} controls={actions} caption={<>{inspector}<p className="unit-summary">{model.summary}</p></>}>{diagram}</CircuitViewer>}
  </div>;
}
