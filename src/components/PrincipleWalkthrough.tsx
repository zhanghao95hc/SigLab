import { GuideCanvas } from './GuideCanvas';
import { useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Crosshair, Maximize2 } from 'lucide-react';
import type { LessonId } from '../models';
import { isExtraLesson } from '../courseSchema';
import { defaultStepFigure, principleGuides } from '../principleGuides';
import type { PrincipleGuide } from '../principleGuides';
import { buildPrincipleExample, principleSources, principleValueAt } from '../principleExamples';
import type { PrincipleFigure } from '../principleExamples';
import { cmfbDefaults } from '../cmfb';
import { defaultMosDesign } from '../mosDesign';
import { opampMosDevices } from '../opampMos';
import { Plot } from './Plot';
import { SignalLegend } from './SignalLegend';
import { Circuit } from './Circuit';
import { ExtraDiagram, diagramNote } from './ExtraDiagram';
import { MosDiagram } from './OpampMosSchematic';
import { SramSchematic, sramDevices } from './SramSchematic';
import { DigitalSchematic } from './DigitalSchematic';
import { CmfbSchematic } from './CmfbSchematic';
import { BiasGeneratorSchematic } from './BiasGeneratorSchematic';
import { biasGuideConfig } from '../biasGeneratorContent';
import '../principles.css';
import { useSessionState, useStoredSessionState } from '../useSessionState';
import { CircuitViewer } from './CircuitViewer';
import { LinkedPlots } from './LinkedPlots';
import { RetainedDetails } from './RetainedDetails';

const number = (x: number) => Math.abs(x) > 9999 || (Math.abs(x) > 0 && Math.abs(x) < .001) ? x.toExponential(3) : Number(x.toFixed(4)).toString();
const frequency = (x: number) => { const hz = 10 ** x; return hz >= 1e9 ? `${number(hz / 1e9)}G` : hz >= 1e6 ? `${number(hz / 1e6)}M` : hz >= 1e3 ? `${number(hz / 1e3)}k` : number(hz); };

function TimingPath() {
  return <div className="unit-canvas" role="region" aria-label="寄存器数据路径画布" tabIndex={0}><svg className="circuit mos-schematic principle-timing" viewBox="0 0 800 300" role="img" aria-label="发射寄存器经过组合逻辑连接捕获寄存器，两个寄存器共享时钟">
    <g className="mos-lines"><path d="M40 110h50m130 0h90m180 0h90m130 0h50M90 215h555v-65M155 215v-65"/>
      <rect x="90" y="65" width="130" height="95"/><rect x="310" y="65" width="180" height="95"/><rect x="580" y="65" width="130" height="95"/>
      <path d="m145 160 10-12 10 12m470 0 10-12 10 12"/></g>
    <g fill="var(--trace-primary)"><text x="155" y="97" textAnchor="middle">发射寄存器</text><text x="400" y="97" textAnchor="middle">组合逻辑</text><text x="645" y="97" textAnchor="middle">捕获寄存器</text><text x="107" y="133">D</text><text x="197" y="133">Q</text><text x="597" y="133">D</text><text x="687" y="133">Q</text>
      <text x="265" y="54" textAnchor="middle">clock-to-Q</text><text x="400" y="134" textAnchor="middle">tmin / tmax</text><text x="95" y="243">CLK：本沿 0 ns → 下一沿 2 ns</text><text x="525" y="243">本例 skew=0</text></g>
  </svg></div>;
}

function GuidePlot({ figure: v, mark, stepNumber, signal, onSignal, selector }: { selector?:React.ReactNode; figure: PrincipleFigure; mark?: number; stepNumber: number;signal?:string;onSignal?:(name:string)=>void }) {
  const first = v.xDomain?.[0] ?? Math.min(...v.series.map(s => s.points[0].x)), last = v.xDomain?.[1] ?? Math.max(...v.series.map(s => s.points[s.points.length - 1].x));
  const stride = last - first > 6 ? 2 : 1, start = Math.ceil(first / stride) * stride;
  const logTicks = v.logX ? Array.from({ length: Math.max(0, Math.floor((last - start) / stride) + 1) }, (_, i) => start + i * stride) : undefined;
  return <figure className="principle-plot" data-figure={v.id}>
    <figcaption><span className="principle-kind">{v.kind}</span>{selector ?? <h4>{v.label}</h4>}</figcaption>
    {onSignal?<SignalLegend series={v.series} highlight={signal||''} onHighlight={onSignal}/>:<div className="legend">{v.series.map(s => <span key={s.label}><i style={{ borderColor: s.color, borderStyle: s.dashed ? 'dashed' : 'solid' }}/>{s.label}</span>)}</div>}
    <Plot title={v.label} highlightedLabel={signal} series={v.series} xLabel={v.x} yLabel={v.y} xDomain={v.xDomain} yDomain={v.yDomain} xTicks={logTicks} formatX={v.logX ? frequency : undefined} formatY={v.digitsY === undefined ? undefined : x=>x.toFixed(v.digitsY)} marker={mark === undefined ? undefined : { x: mark, label: `步骤 ${stepNumber}` }}/>
    {mark !== undefined && <div className="principle-readout" data-marker={mark}><strong><Crosshair size={14}/>本步标记</strong><span>{v.x}：{v.logX ? `${frequency(mark)}Hz` : number(mark)}</span>{v.series.map(s => { const value = principleValueAt(s.points, mark); return value === null ? null : <span key={s.label}><b style={{ color: s.color }}>{s.label}</b> {number(value)} <small>（{v.y}）</small></span>; })}</div>}
    <p className="plot-note">{v.note}</p>
  </figure>;
}

function GuideBody({ lesson, guide: g }: { lesson: LessonId; guide: PrincipleGuide }) {
  const example = useMemo(() => buildPrincipleExample(lesson, g.id), [lesson, g.id]);
  const [index, setIndex] = useStoredSessionState('guide-step:'+g.id, 'guide-step:'+lesson+':'+g.id, 0, raw=>{
    if(!Number.isInteger(raw)||Number(raw)<0||Number(raw)>=g.steps.length)throw Error('图解步骤无效');return Number(raw);
  });
  const [signal,setSignal]=useState('');
  const [manualFocus, setManualFocus] = useSessionState('guide-focus:'+g.id, ''), [enlarged,setEnlarged]=useState(false);
  // Reopening a saved step must restore its matching curve, even after a reload.
  const [figure,setFigure]=useSessionState('guide-figure:'+g.id,()=>defaultStepFigure(g, example, index));
  const [mobilePanel,setMobilePanel]=useSessionState('guide-panel:'+g.id,'circuit');
  const step = g.steps[index], focus = manualFocus || step.focus || '', p = { ...example.params, ...step.patch };
  const marks = { ...step.marks, ...example.stepMarks?.[index] };
  const choose = (i:number) => {
    setIndex(i);
    setManualFocus('');
    setFigure(defaultStepFigure(g, example, i));
  };
  const complex=['folded','opamp','sram','digital','bias','sar','architectures','delta'].includes(lesson)||g.id==='cmfb'||lesson==='comparator';
  let diagram, detail = '';
  if (lesson === 'opamp') {
    diagram = <MosDiagram mode={p.mode} params={p} design={defaultMosDesign} selected={focus} onSelect={setManualFocus}/>;
    const device = opampMosDevices(p.mode, defaultMosDesign).find(d => d.id === focus);
    if (device) detail = `${device.type}：D=${device.d}，G=${device.g}，S=${device.s}，B=${device.b}。${device.detail}`;
  } else if (lesson === 'sram') {
    const t = marks.controls ?? 0, controls = example.figures.find(v => v.id === 'controls')!, nodes = example.figures.find(v => v.id === 'nodes')!, bitlines = example.figures.find(v => v.id === 'bitlines')!;
    const wl = principleValueAt(controls.series[0].points, t) ?? 0;
    diagram = <SramSchematic params={p} selected={focus} onSelect={setManualFocus} highlight={signal} onHighlight={setSignal} wordlineHigh={wl > p.vdd / 2} nodeValues={{ q: principleValueAt(nodes.series[0].points, t)!, qb: principleValueAt(nodes.series[1].points, t)!, bl: principleValueAt(bitlines.series[0].points, t)!, blb: principleValueAt(bitlines.series[1].points, t)!, wl }}/>;
    const device = sramDevices(p).find(d => d.id === focus);
    if (device) detail = `${device.type}：D=${device.d}，G=${device.g}，S=${device.s}，B=${device.b}。${device.detail}`;
  } else if (lesson === 'digital') {
    diagram = g.id === 'timing' ? <TimingPath/> : <DigitalSchematic key={index} params={p} highlight={focus} probe={{ time: marks.gate, output: principleValueAt(example.figures[0].series[1].points, marks.gate)! }}/>;
  } else if (lesson === 'sampling' && g.id === 'cmfb') {
    diagram = <CmfbSchematic phase={step.phase ?? 0} c={cmfbDefaults}/>;
  } else if(lesson==='folded'&&g.id==='bias-generation') {
    diagram=<BiasGeneratorSchematic key={index} config={biasGuideConfig(step.phase)} focus={focus}/>;
    detail='同位管对应主支路的电流密度和端电压条件；本步按图中 Iref、源/体/漏连接检查。';
  } else if (isExtraLesson(lesson)) {
    diagram = <ExtraDiagram lesson={lesson} params={p} model={example.model!} phase={step.phase ?? 0} selectedView={g.id === 'chain' ? 'chain' : ''} tick={step.phase ?? 0} onSelect={setManualFocus} selected={focus} topology={example.topology} inspectionOnly/>;
    if (focus) detail = lesson === 'dac' && focus.startsWith('b') ? '该电容底板按本步示例码接 0 或 VREF；此原理页点击用于查看，实际翻转数字位请进入交互实验。' : diagramNote(lesson, focus);
  } else {
    diagram = <Circuit lesson={lesson} params={p} step={step.phase ?? 0} selected={focus} onSelect={setManualFocus}/>;
    if (focus) detail = lesson === 'mos' ? '漏极电流与 RD 压降共同决定 VD。时间曲线显示相对偏置的变化。' : `本步关注 ${step.where}。`;
  }
  const current=example.figures.find(v=>v.id===figure)??example.figures[0];
  const linkedSignal=lesson==='sram'?{signal,onSignal:setSignal}:{};
  const selector=example.figures.length>1
    ? <select aria-label="原理关键波形" value={current.id} onChange={e=>setFigure(e.target.value)}>
        {example.figures.map(v=><option key={v.id} value={v.id}>{v.label}</option>)}
      </select>
    : undefined;
  return <div className="principle-guide" data-guide={g.id}>
    <p className="guide-lead">{g.lead}</p>
    <div className="principle-step-detail" data-step={index+1}>
      <div className="principle-step-toolbar">
        <RetainedDetails stateKey={'guide-index:'+g.id} className="guide-step-index">
          <summary title="展开或收起步骤目录">
            <span role="status"><b>{index+1} / {g.steps.length}</b>{step.title}</span>
          </summary>
          <div className="principle-step-list" role="group" aria-label="工作过程步骤">
            {g.steps.map((s,i)=><button key={s.title} aria-pressed={i===index} onClick={()=>choose(i)}>
              <span>{String(i+1).padStart(2,'0')}</span>{s.title}
            </button>)}
          </div>
        </RetainedDetails>
        <div>
          <button aria-label="上一步讲解" disabled={!index} onClick={()=>choose(index-1)}><ArrowLeft size={16}/><span>上一步</span></button>
          <button aria-label="下一步讲解" disabled={index===g.steps.length-1} onClick={()=>choose(index+1)}><span>下一步</span><ArrowRight size={16}/></button>
        </div>
      </div>
      {!complex&&<><p>{step.action}</p><p>{step.why}</p></>}
    </div>
    <div className="guide-mobile-switch" role="group" aria-label="读图区域">
      {[['circuit','对应电路'],['waveform','关键波形']].map(([id,title])=>
        <button key={id} aria-pressed={mobilePanel===id} onClick={()=>setMobilePanel(id)}>{title}</button>
      )}
    </div>
    <div className="guide-observation" data-complex={complex} data-mobile-panel={mobilePanel}>
      <figure className="principle-circuit">
        <figcaption>
          <span><strong>观察</strong>{step.where}</span>
          <button aria-label="放大电路图" onClick={()=>setEnlarged(true)}><Maximize2 size={15}/>放大</button>
        </figcaption>
        {complex?<GuideCanvas key={g.id+index} guide={g.id} step={index}>{diagram}</GuideCanvas>:diagram}
        {detail&&<div className="principle-device-note">
          {!/^[a-z]+$/.test(focus)&&<strong>{focus} </strong>}{detail}
          {manualFocus&&<button onClick={()=>setManualFocus('')}>回到本步关注点</button>}
        </div>}
        {complex&&<div className="guide-explanation">
         <div><b>发生了什么</b>{step.action}</div>
         <div><b>为什么</b>{step.why}</div>
        </div>}
      </figure>
      <div className="guide-key-waveform">
        <p className="guide-read"><strong>读图</strong>{step.read}</p>
        <LinkedPlots>
          <GuidePlot key={current.id} figure={current} mark={marks[current.id]} stepNumber={index+1} selector={selector} {...linkedSignal}/>
        </LinkedPlots>
      </div>
    </div>
    {enlarged&&<CircuitViewer title="放大原理电路" onClose={()=>setEnlarged(false)} caption={<p>{step.where} · {step.action}</p>}>{diagram}</CircuitViewer>}
    <p className="principle-pitfall"><strong>容易混淆</strong>{g.pitfall}</p>
    <RetainedDetails className="principle-check" stateKey={'guide-check:'+g.id}>
      <summary>{g.check[0]}</summary>
      <p>{g.check[1]}</p>
    </RetainedDetails>
    <RetainedDetails stateKey={'guide-nodes:'+g.id} className="guide-support">
      <summary>电路连接与节点作用</summary>
      <p>{g.diagram}</p>
      <dl className="principle-node-legend">{g.nodes.map(([node,text])=>
        <div key={node}><dt>{node}</dt><dd>{text}</dd></div>
      )}</dl>
    </RetainedDetails>
    <RetainedDetails stateKey={'guide-data:'+g.id} className="guide-support">
      <summary>固定示例的条件与基准值{example.table&&'、逐拍数据'}</summary>
      <p className="principle-conditions">{example.conditions}</p>
      <p className="principle-scope">{example.scope}</p>
      <dl className="principle-facts">{example.facts.map(([key,value])=>
        <div key={key}><dt>{key}</dt><dd>{value}</dd></div>
      )}</dl>
      {example.table&&<div className="table-scroll"><table><thead><tr>{example.table.columns.map(c=><th key={c}>{c}</th>)}</tr></thead>
        <tbody>{example.table.rows.map((r,i)=><tr key={i}>{r.map((cell,j)=><td key={j}>{cell}</td>)}</tr>)}</tbody>
      </table></div>}
    </RetainedDetails>
    {selector&&<RetainedDetails stateKey={'guide-plots:'+g.id} className="guide-support">
      <summary>对照全部波形（相同横轴共享游标）</summary>
      {open=>open&&<LinkedPlots><div className="principle-figures">{example.figures.map(v=>
        <GuidePlot key={v.id} figure={v} mark={marks[v.id]} stepNumber={index+1} {...linkedSignal}/>
      )}</div></LinkedPlots>}
    </RetainedDetails>}
  </div>;
}

const topicLabels:Record<string,string>={
  'bias-design':'11 管拓扑与偏置','bias-generation':'偏置产生与同位管','cmfb-design':'共模反馈',
  bias:'直流工作点',signal:'反相响应',miller:'普通 Miller',ahuja:'Ahuja',
  hold:'采样保持',charge:'电荷转移',cmfb:'开关电容共模反馈',
  regenerate:'比较器再生',reference:'参考源恢复',loop:'ΔΣ 反馈',chain:'综合采集链',
  read:'6T 读取',write:'6T 写入',gate:'CMOS 门',timing:'寄存器时序',
};

export function PrincipleWalkthrough({ lesson }: { lesson: LessonId }) {
  const guides = principleGuides[lesson];
  const [topic,setTopic]=useStoredSessionState('guide-topic','guide-topic:'+lesson,guides[0].id,raw=>{if(typeof raw!=='string'||!guides.some(g=>g.id===raw))throw Error('图解主题无效');return raw;});
  const g=guides.find(g=>g.id===topic)??guides[0];
  return <section className="principle-walkthrough" aria-label="电路与波形分步图解">
    <div className="guide-heading">
      {guides.length>1
        ? <div className="principle-topic-list" role="group" aria-label="本章图解主题">{guides.map(guide=>
            <button key={guide.id} aria-pressed={g.id===guide.id} title={guide.title} onClick={()=>setTopic(guide.id)}>
              {topicLabels[guide.id]??guide.title}
            </button>
          )}</div>
        : <h2 className="principle-guide-title">{g.title}</h2>}
      <small>固定示例，独立于实验参数</small>
    </div>
    <GuideBody key={lesson+g.id} lesson={lesson} guide={g}/>
    <RetainedDetails stateKey="guide-sources" className="guide-support">
      <summary>参考资料</summary>
      <p className="principle-sources">{principleSources[lesson].map(([label,url])=>
        <a key={url} href={url} target="_blank" rel="noreferrer">{label}</a>
      )}<span>电路解读与固定数值示例由本教程编写。延伸教材见“参考阅读”。</span></p>
    </RetainedDetails>
  </section>;
}
