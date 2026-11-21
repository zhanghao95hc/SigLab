import { useSessionState } from '../useSessionState';
import { ExplorationDock } from './ExplorationDock';
import { LessonMotion } from './LessonMotion';
import { SarDecisionPractice } from './SarDecisionPractice';
import type { MosNumerics } from '../mosNumerics';
import type { MosStimulus } from '../mosStimulus';
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Download, Pause, Play, RotateCcw, SkipForward, X } from 'lucide-react';
import { defaults, mosModel, opampModel, sarModel } from '../models';
import type { BaseLessonId as LessonId, Params, Point } from '../models';
import { Circuit } from './Circuit';
import { Plot } from './Plot';
import type { Series } from './Plot';
import { SpicePanel } from './SpicePanel';
import { OpampSpicePanel } from './OpampSpicePanel';
import { download } from '../storage';
import { LabTasks } from './CourseSubpages';
import { sameParams } from '../explorations';
import { compensationName } from '../opamp';
import { OpampComparison } from './OpampComparison';
import { OpampMosSchematic } from './OpampMosSchematic';
import type { MosDesign } from '../mosDesign';
import type { SpiceConnection } from '../spiceConnection';
const DeepLessonLab = lazy(() => import('./DeepLessonLab').then(m => ({ default: m.DeepLessonLab })));
const green = 'var(--trace-primary)', orange = 'var(--trace-secondary)', grey = 'var(--trace-reference)';
function Metrics({ values }: { values: [string, string][] }) { return <div className="metrics">{values.map(([label, value]) => <div key={label}><span>{label}</span><strong>{value}</strong></div>)}</div>; }
function Legend({ series }: { series: Series[] }) { return <div className="legend">{series.map(s => <span key={s.label}><i style={{ borderColor: s.color, borderStyle: s.dashed ? 'dashed' : 'solid' }}/>{s.label}</span>)}</div>; }
type LabProps={lesson:LessonId;params:Params;compare:Params|null;clearCompare:()=>void;spiceConnection:SpiceConnection;design:MosDesign;numerics:MosNumerics;onNumerics:(n:MosNumerics)=>void;stimulus:MosStimulus;onStimulus:(s:MosStimulus)=>void;onDesign:(d:MosDesign)=>void;onParams:(p:Params)=>void};
export function Lab({page,...props}:LabProps&{page:string}){
  const {lesson,params,onParams,spiceConnection,...remaining}=props;
  if(page==='core')return <LabCore {...props}/>;
  if(page==='comparison'){
    const miller=opampModel({...params,mode:0}),ahuja=opampModel({...params,mode:1});
    return <OpampComparison params={params} miller={miller} ahuja={ahuja}/>;
  }
  if(page==='method')return <LabTasks lesson={lesson}/>;
  if(page==='scan')return <Suspense fallback={<p>正在加载设计扫描…</p>}><DeepLessonLab lesson={lesson} params={params} onParams={onParams}/></Suspense>;
  if(lesson==='opamp'&&(page==='spice'||page==='mos-sweep'||page==='fair-power'))return <OpampSpicePanel {...remaining} page={page} params={params} onParams={onParams} connection={spiceConnection}/>;
  return <SpicePanel lesson={lesson} params={params} connection={spiceConnection}/>;
}
function LabCore({lesson,params,compare,clearCompare,design,stimulus,numerics}:LabProps) {
  const [selected, setSelected] = useSessionState("Lab:Lab:selected", ''), [view, setView] = useSessionState("Lab:Lab:view", 'wave'), [step, setStep] = useSessionState("Lab:Lab:step", 0), [playing, setPlaying] = useSessionState("Lab:Lab:playing", false);
  const [stepWindow, setStepWindow] = useSessionState("Lab:Lab:stepWindow", 5);
  const [diagramView, setDiagramView] = useSessionState("Lab:Lab:diagramView", 'mos');
  const [manualSar, setManualSar] = useSessionState("Lab:Lab:manualSar", false);
  const [practiceRevision, setPracticeRevision] = useSessionState("Lab:Lab:practiceRevision", 0);
  const mp = lesson === 'mos' ? params : defaults.mos, op = lesson === 'opamp' ? params : defaults.opamp, sp = lesson === 'sar' ? params : defaults.sar;
  const m = useMemo(() => mosModel(mp), [mp]), o = useMemo(() => opampModel(op), [op]), s = useMemo(() => sarModel(sp), [sp]);
  const other = useMemo(() => lesson === 'opamp' ? opampModel({ ...op, mode: op.mode === 1 ? 0 : 1 }) : null, [op, lesson]);
  const miller = o.mode === 0 ? o : other!, ahuja = o.mode === 1 ? o : other!;
  const [priorParams,setPriorParams]=useSessionState<Params|null>('lab-core-prior-params',null);
  useEffect(()=>{
    if(priorParams&&sameParams(params,priorParams))return;
    if(lesson==='opamp'&&priorParams?.mode!==params.mode)setSelected('');
    if(lesson==='sar'&&priorParams){setStep(0);setPlaying(false);}
    setPriorParams(params);
  },[params,priorParams,lesson,setPriorParams,setSelected,setStep,setPlaying]);
  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => setStep(v => Math.min(8, v + 1)), 650);
    return () => clearInterval(id);
  }, [playing]);
  useEffect(() => { if (step === 8) setPlaying(false); }, [step]);
  const metrics: [string, string][] = lesson === 'mos' ? [['直流小信号增益', `${m.gain.toFixed(2)} V/V`], ['漏极电流', `${(m.id * 1e6).toFixed(1)} μA`], ['输出静态电压', `${m.vd.toFixed(3)} V`], ['单极点带宽', `${(m.bandwidth / 1e6).toFixed(2)} MHz`]] : lesson === 'opamp' ? [['相位裕度', `${o.pm.toFixed(1)}°`], ['单位增益频率', `${(o.unity / 1e3).toFixed(1)} kHz`], ['阶跃超调', `${o.overshoot.toFixed(1)} %`], ['2% 建立时间', o.settling === null ? '> 50 μs' : `${o.settling.toFixed(2)} μs`]] : [['最终输出码', step === 8 ? `${s.code} / 255` : '等待判决'], ['量化步长', '3.906 mV'], ['动态 SNDR', `${s.sndr.toFixed(2)} dB`], ['动态 ENOB', `${s.enob.toFixed(2)} bit`]];
  const views = lesson === 'mos' ? [['wave', '瞬态响应'], ['transfer', '直流传输']] : lesson === 'opamp' ? [['wave', '阶跃响应'], ['bode', '环路增益'], ['phase', '环路相位']] : [['wave', '逐位转换'], ['spectrum', '动态频谱'], ['samples', '采样波形'], ['transfer', '静态传输']];
  let series: Series[] = [], xLabel = '', yLabel = '', xDomain: [number, number] | undefined, yDomain: [number, number] | undefined, xTicks: number[] | undefined, formatX: ((v: number) => string) | undefined;
  function addCompare(points: Point[]) { series.push({ label: '已存对照', color: grey, dashed: true, points }); }
  if (lesson === 'mos') {
    if (view === 'wave') { series = [{ label: 'Vin 交流分量', color: green, points: m.input }, { label: 'Vout 交流分量', color: orange, points: m.output }]; xLabel = '时间 / μs'; yLabel = '交流分量 / mV'; if (compare) addCompare(mosModel(compare).output); }
    else { series = [{ label: 'Vout', color: orange, points: m.sweep }]; xLabel = 'VGS / V'; yLabel = 'Vout / V'; yDomain = [0, 1.8]; if (compare) addCompare(mosModel(compare).sweep); }
  } else if (lesson === 'opamp') {
    const points = (v: typeof o) => view === 'wave' ? v.step.filter(p => p.x <= stepWindow) : view === 'phase' ? v.phase : v.bode;
    series = [{ label: '普通 Miller', color: green, points: points(miller) }, { label: 'Ahuja', color: orange, points: points(ahuja) }];
    if (view === 'wave') { series.unshift({ label: '单位阶跃', color: grey, dashed: true, points: [{ x: 0, y: 1 }, { x: stepWindow, y: 1 }] }); xLabel = '时间 / μs'; yLabel = '归一化输出'; }
    else { xLabel = '频率 / Hz（对数）'; yLabel = view === 'phase' ? '相位 / °' : '环路增益 / dB'; xDomain = [0, 9]; xTicks = [0, 3, 6, 9]; formatX = v => `10${['⁰', '¹', '²', '³', '⁴', '⁵', '⁶', '⁷', '⁸', '⁹'][Math.round(v)] || ''}`; }
    if (compare) series.push({ label: `已存 ${compensationName(compare.mode)}`, color: grey, dashed: true, points: points(opampModel(compare)) });
  } else {
    if (view === 'spectrum') { series = [{ label: '输出频谱', color: green, points: s.spectrum }]; xLabel = '频率 / kHz'; yLabel = '功率 / dBFS'; yDomain = [-120, 0]; if (compare) addCompare(sarModel(compare).spectrum); }
    else if (view === 'transfer') { series = [{ label: '输出码', color: orange, points: s.transfer }]; xLabel = '输入 / V'; yLabel = '码值'; yDomain = [0, 255]; if (compare) addCompare(sarModel(compare).transfer); }
    else if (view === 'samples') { series = [{ label: '模拟输入', color: green, points: s.input }, { label: '数字重构', color: orange, points: s.output }]; xLabel = '时间 / μs'; yLabel = '电压 / V'; yDomain = [0, 1]; if (compare) addCompare(sarModel(compare).output); }
  }
  const nodes: Record<string, string> = {
    M1: `W/L = ${params.width}/1 μm；gm = ${(m.gm * 1e6).toFixed(1)} μS；工作区：${m.region}。点击原理推导查看成立条件。`, Vout: `VD = ${m.vd.toFixed(4)} V；饱和条件 VD ≥ VGS − VTH = ${Math.max(0, m.ov).toFixed(3)} V。`, RD: `RD = ${params.rd} kΩ；直流压降 ${(1.8 - m.vd).toFixed(3)} V；静态功耗 ${(m.power * 1e6).toFixed(1)} μW。`,
    第一级: 'gm₁ = 10 μS，R₁ = 10 MΩ，C₁ = 0.5 pF。两种拓扑共享同一个第一级；直流级增益为 −100。', 第二级: 'gm₂ = 100 μS，R₂ = 1 MΩ，Co = 0.5 pF，另加可调 CL。直流级增益为 −100。',
    补偿电容: o.mode === 0 ? `Cc = ${params.cc} pF，直接跨接第一级节点 v₁ 和输出。前馈产生 fz = gm₂/(2πCc) = ${(o.zeroHz / 1e6).toFixed(3)} MHz 的右半平面零点。` : `Cc = ${params.cc} pF，接在输出和缓冲低阻节点 vb 之间；位移电流由缓冲器送回 v₁，不直接从 v₁ 前馈至输出。`,
    电流缓冲器: `gmB = ${params.gmb} mS；Rin = ${(1 / params.gmb).toFixed(2)} kΩ；Cb = 0.2 pF。iB = gmB·vb 单向注入第一级。有限输入阻抗产生 LHP 零点及第三极点；不是电压跟随器。`,
    采样保持: '本次转换中保持输入不变；首版为理想采样保持，不含开关建立误差。', 比较器: `判据 Vin + Vos ≥ VDAC；当前 Vos = ${params.offset} mV。`, 'SAR 寄存器': '从 MSB 到 LSB 试探。每次比较决定保留还是清除当前位。', 电容DAC: '', '电容 DAC': '二进制权重 128:64:32:16:8:4:2:1，额外 1 单位 dummy 电容；失配为组权重的相对误差。',
  };
  return <div className="lab-column">
    <section className="panel circuit-panel"><div className="panel-title"><h2>{lesson === 'mos' ? '电路与工作点' : lesson === 'opamp' ? `${compensationName(params.mode)} · 电路与反馈` : '一次逐次逼近'}</h2><span className={`region ${lesson === 'mos' && m.region !== '饱和区' ? 'warning' : ''}`}>{lesson === 'mos' ? m.region : lesson === 'opamp' ? diagramView === 'mos' ? 'MOS 拓扑图' : 'gm-R-C 宏模型' : '行为级模型'}</span></div>
      {lesson === 'opamp' && <div className="diagram-view-switch" role="group" aria-label="电路图层级">{[['mos', 'MOS 管级电路'], ['equivalent', '小信号等效图']].map(([value, label]) => <button key={value} aria-pressed={diagramView === value} className={diagramView === value ? 'active' : ''} onClick={() => { setDiagramView(value); setSelected(''); }}>{label}</button>)}</div>}
      {lesson === 'opamp' && diagramView === 'mos' ? <OpampMosSchematic numerics={numerics} key={params.mode} params={params} design={design} stimulus={stimulus}/> : <Circuit lesson={lesson} params={params} selected={selected} onSelect={setSelected} step={step}/>}
      {selected && !(lesson === 'opamp' && diagramView === 'mos') && <div className="node-inspector"><span><strong>{selected}</strong> · {nodes[selected]}</span><button className="icon-button" aria-label="关闭节点信息" onClick={() => setSelected('')}><X size={16}/></button></div>}
      {lesson === 'sar' && <div className="sar-controls"><div className="bits" aria-label="SAR 寄存器">{Array.from({ length: 8 }, (_, i) => <span key={i} className={i < step ? 'resolved' : ''}>{i < step ? ((s.steps[step - 1].code >> (7 - i)) & 1) : '·'}<small>b{7 - i}</small></span>)}</div><div className="button-row"><button className="primary" disabled={step === 8 || playing || manualSar} onClick={() => setStep(v => Math.min(8, v + 1))}><SkipForward size={15}/>下一位</button><button disabled={step === 8 || manualSar} onClick={() => setPlaying(v => !v)}>{playing ? <Pause size={15}/> : <Play size={15}/>} {playing ? '暂停' : '自动'}</button><button className="icon-button" aria-label="重新采样" onClick={() => { setStep(0); setPlaying(false); setPracticeRevision(v => v + 1); }}><RotateCcw size={16}/></button></div></div>}
      {lesson === 'sar' && <SarDecisionPractice key={JSON.stringify(params) + ':' + manualSar + ':' + practiceRevision} steps={s.steps} step={step} effective={params.vin + params.offset / 1000} enabled={manualSar} onStep={() => setStep(v => Math.min(8, v + 1))} onReset={() => { setStep(0); setPlaying(false); setPracticeRevision(v => v + 1); }} onToggle={() => { setManualSar(v => !v); setStep(0); setPlaying(false); setPracticeRevision(v => v + 1); }}/>}
      {lesson === 'opamp' && diagramView === 'mos' && <p className="mos-metrics-note">以下指标与对比曲线由 gm-R-C 小信号模型计算。</p>}<Metrics values={metrics}/>
      {lesson !== 'opamp' && <LessonMotion lesson={lesson} params={params}/>}
    </section>
    <section className="panel chart-panel" data-main-observation tabIndex={-1}><ExplorationDock/><div className="plot-tabs" role="group" aria-label="测量视图">{views.map(([key, title]) => <button key={key} aria-pressed={view === key} className={view === key ? 'active' : ''} onClick={() => setView(key)}>{title}</button>)}</div>
      {lesson === 'opamp' && view === 'wave' && <div className="step-window" role="group" aria-label="阶跃观察窗口">{[5, 50].map(t => <button key={t} aria-pressed={stepWindow === t} onClick={() => setStepWindow(t)}>0–{t} μs</button>)}<span>指标始终测量 0～50 μs</span></div>}
      {compare && <div className="compare-label">对照曲线对应保存时的参数<button onClick={clearCompare} aria-label="移除对照"><X size={13}/></button></div>}
      {lesson === 'sar' && view === 'wave' ? <div className="table-scroll sar-table"><table><thead><tr><th>判决</th><th>试探码</th><th>DAC / V</th><th>残差 / mV</th><th>结果</th></tr></thead><tbody>{s.steps.map((r, i) => <tr key={r.bit} className={i < step ? i === step - 1 ? 'current-row' : '' : 'pending-row'}><td>位 {r.bit}</td><td className="mono">{i < step ? r.trial.toString(2).padStart(8, '0') : '········'}</td><td>{i < step ? r.dac.toFixed(4) : '待试探'}</td><td>{i < step ? (r.residual * 1000).toFixed(2) : '···'}</td><td>{i < step ? r.keep ? '保留 1' : '清除 0' : '等待'}</td></tr>)}</tbody></table><p className="plot-note">残差 = Vin + Vos − VDAC。点击“下一位”执行一次比较。</p></div> : <>
        <Legend series={series}/><Plot title={views.find(v => v[0] === view)?.[1] || ''} series={series} xLabel={xLabel} yLabel={yLabel} xDomain={xDomain} yDomain={yDomain} xTicks={xTicks} formatX={formatX}/>
        <div className="chart-footer"><span>{lesson === 'sar' ? `fs = 100 kS/s · N = 1024 · fin = ${(s.frequency / 1000).toFixed(3)} kHz · 固定种子` : lesson === 'mos' && view === 'wave' ? '100 kHz 正弦 · 各曲线减去自身直流工作点' : '曲线由当前教学模型计算'}</span><button className="text-button" onClick={() => download(`${lesson}-${view}.csv`, 'series,x,y\n' + series.flatMap(v => v.points.map(p => `${v.label},${p.x},${p.y}`)).join('\n'), 'text/csv;charset=utf-8')}><Download size={14}/>CSV</button></div>
      </>}
    </section>
  </div>;
}
