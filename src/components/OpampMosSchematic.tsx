
import { useSessionState } from '../useSessionState';
import type { MosNumerics } from '../mosNumerics';
import type { MosStimulus } from '../mosStimulus';
import { createPortal } from 'react-dom';
import { DiagramDetail } from './GuideCanvas';
import { useId, useState, useContext } from 'react';
import { Download, Maximize2 } from 'lucide-react';
import type { MosDesign } from '../mosDesign';
import type { Params } from '../models';
import { compensationName } from '../opamp';
import { makeOpampMosNetlist, nodeLabel, opampMosDevices } from '../opampMos';
import type { MosDevice } from '../opampMos';
import { download } from '../storage';
import { CircuitViewer } from './CircuitViewer';
import { CourseMosScope,useCourseMosContext } from './CourseMosScope';
import { formatMosValue as fmt,mosPerformance,mosDimensions } from '../schematicMos';
import { defaultMosStimulus } from '../mosStimulus';
import { defaultMosNumerics } from '../mosNumerics';

export function MosSymbol({ device: m, selected, onSelect }: { device: MosDevice; selected: boolean; onSelect: () => void }) {
  const scope=useCourseMosContext(),native=scope?.devices.get((scope.aliases[m.id]||m.id).toLowerCase()),label=native?.path||m.id;
  const dim=mosDimensions(native?.device||{id:m.id,kind:m.type,x:0,y:0,rotation:0,values:{w:`${m.w}u`,l:`${m.l??1}u`,nf:'1',m:'1'}});
  const reader=useContext(DiagramDetail);
  const op=reader&&selected&&reader.level===3?scope?.points?.find(row=>row.path===label):undefined;
  const select=()=>{onSelect();scope?.inspect(m.id);};
  const focused=selected||(native!==undefined&&scope?.active===native.path);
  const dimensionLeft=m.gateRight||m.id==='M6',dimensionX=m.x+(dimensionLeft?-28:28);
  const p = m.type === 'PMOS', dx = m.gateRight ? -28 : 28;
  return <g className={`mos-device ${focused ? 'selected' : ''} ${m.id === 'M8' ? 'buffer-device' : ''}`} data-related={reader?.related.includes(m.id)} data-course-mos={label} role="button" tabIndex={0} aria-label={`查看 ${label} ${m.type} ${m.role}`} aria-pressed={focused} onClick={select} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(); } }}>
    {reader?.target&&selected&&reader.level>=2&&createPortal(<div>
      <strong>{label} · {m.role}</strong> {dim&&<> W/L={+((dim.w*1e6).toPrecision(4))}/{+((dim.l*1e6).toPrecision(4))} µm · nf={dim.nf} · m={dim.m}</>}
      {reader.level===3&&(op?<div>DC · ID {fmt(op.values.id,'A')} · gm {fmt(op.values.gm,'S')} · gds {fmt(op.values.gds,'S')} · 饱和余量 {fmt(mosPerformance(op).margin,'V')} · {mosPerformance(op).region}</div>:<div>{native?'暂无匹配的直流工作点，点击器件可运行仿真。':'此图只提供拓扑示意。'}</div>)}
     </div>,reader.target)}
    <rect className="mos-hit" x={m.x - 46} y={m.y - 36} width="110" height="73" rx="7"/>
    <g transform={`translate(${m.x} ${m.y}) scale(${m.gateRight ? -1 : 1} 1)`} className="mos-lines">
      <path d="M0-30v10h-5m0 40h5v10M-5-20v12m0 4v8m0 4v12M-18-22v44"/>
      {p ? <><path d="M-40 0h11m8 0h3"/><circle cx="-25" cy="0" r="4"/></> : <path d="M-40 0h22"/>}
    </g>
    <text className="mos-pin" x={m.x + 9} y={m.y - 22}>{p ? 'S' : 'D'}</text><text className="mos-pin" x={m.x + 9} y={m.y + 31}>{p ? 'D' : 'S'}</text>
    <text className="mos-pin" x={m.x + (m.gateRight ? 30 : -34)} y={m.y - 7}>G</text>
    <text className="mos-name" x={m.x + dx} y={m.y - 2} textAnchor={m.gateRight ? 'end' : 'start'}>{label}</text><text className="mos-type" x={m.x + dx} y={m.y + 15} textAnchor={m.gateRight ? 'end' : 'start'}>{m.type}</text>
    <text className="course-mos-dim" x={dimensionX} y={m.y+30} textAnchor={dimensionLeft?'end':'start'}>{dim?`W/L=${Number((dim.w*1e6).toPrecision(4))}/${Number((dim.l*1e6).toPrecision(4))} µm`:'示意 · 尺寸未定'}</text><text className="course-mos-dim" x={dimensionX} y={m.y+43} textAnchor={dimensionLeft?'end':'start'}>{dim?`nf=${dim.nf}  m=${dim.m}`:''}</text>
  </g>;
}
function MosDiagramDrawing({ mode, params, selected, onSelect, design }: { mode: number; params: Params; selected: string; onSelect: (id: string) => void; design: MosDesign }) {
  const id = useId(), ahuja = mode === 1;
  return <div className="mos-canvas-scroll" role="region" aria-label={`${compensationName(mode)} 管级电路画布`} tabIndex={0}>
    <svg className="mos-schematic" viewBox="0 0 1000 660" role="group" aria-label={`${compensationName(mode)} MOS 管级原理图，${ahuja ? '10' : '7'} 个晶体管`}>
      <title>{compensationName(mode)} CMOS 两级运算放大器</title><desc>PMOS 差分对 M1/M2，NMOS 镜像负载 M3/M4，尾电流 M5，共源输出 M6，电流负载 M7。{ahuja ? 'M8 为共栅缓冲，M9/M10 为缓冲支路偏置。Cc 接 Vout 与 M8 源端 vb。' : 'Cc 直接跨接 v₁ 与 Vout。'}所有 PMOS 体端接 VDD，NMOS 体端接 VSS。交叉线有跨线桥时不相连。</desc>
      <defs><marker id={id} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0 10 5 0 10" fill="var(--trace-secondary)"/></marker></defs>
      <text className="mos-stage" x="265" y="34" textAnchor="middle">差分输入与镜像负载</text>{ahuja && <text className="mos-stage" x="590" y="34" textAnchor="middle">共栅电流缓冲</text>}<text className="mos-stage" x="860" y="34" textAnchor="middle">共源第二级</text>
      <g className="mos-lines supply"><path d="M45 65H955M45 610H955M270 65v55M860 65v55M170 515v95M370 515v95M860 495v115"/>{ahuja && <path d="M590 65v55M590 515v95"/>}</g>
      <text className="mos-supply" x="45" y="90">VDD = 3.3 V</text><text className="mos-supply" x="45" y="636">VSS = 0 V</text>
      <g className="mos-lines"><path d="M270 180v35H170v20m100-20h100v20M170 295v160M370 295v160M130 485H100v-65h200v65h30M195 150h35M780 150h40M65 265h65M410 265h60M860 180v255M860 300h100M940 300v175m-13 0h26m-26 10h26m-13 0v125"/>
        {ahuja ? <path d="M370 350H495V225H760V465h60M590 180v75M590 315v140M510 150h40M510 285h40M510 485h40"/> : <path d="M370 350H650V465h170"/>}
      </g>
      <g className="mos-junction"><circle cx="270" cy="215" r="3.5"/><circle cx="170" cy="420" r="3.5"/><circle cx="370" cy="350" r="3.5"/><circle cx="860" cy="300" r="3.5"/>{ahuja ? <><circle cx="590" cy="225" r="3.5"/><circle cx="590" cy="400" r="3.5"/></> : <circle cx="650" cy="400" r="3.5"/>}</g>
      <g className="mos-compensation"><path d={ahuja ? 'M590 400H710m10 0h30q10-20 20 0h150V300h-60' : 'M650 400h60m10 0h200V300h-60'}/><path d="M710 384v32m10-32v32"/></g>
      {ahuja && <path className="mos-current" d="M610 372v-35" markerEnd={`url(#${id})`}/>}
      {opampMosDevices(mode, design).map(m => <MosSymbol key={m.id} device={m} selected={selected === m.id} onSelect={() => onSelect(m.id)}/>)}
      <text className="mos-net-label" x="52" y="248">Vin−</text><text className="mos-net-label" x="428" y="248">Vin+</text><text className="mos-net-label" x="952" y="286" textAnchor="end">Vout</text>
      <text className="mos-net-label" x="382" y="339">v₁</text><text className="mos-small" x="113" y="399">nmir</text><text className="mos-small" x="283" y="205">tail</text>
      <text className="mos-bias" x="195" y="138">VBP</text><text className="mos-bias" x="780" y="138">VBP</text>
      {ahuja && <><text className="mos-bias" x="510" y="138">VBP</text><text className="mos-bias" x="510" y="273">VBC</text><text className="mos-bias" x="510" y="473">VBN</text><text className="mos-net-label" x="603" y="392">vb</text><text className="mos-small accent" x="618" y="355">iC</text><text className="mos-small" x="602" y="219">v₁</text></>}
      <text className="mos-cap-label" x="715" y="370" textAnchor="middle">Cc = {params.cc} pF</text><text className="mos-small accent" x="715" y="440" textAnchor="middle">{ahuja ? 'vb ↔ Vout' : 'v₁ ↔ Vout'}</text><text className="mos-small" x="940" y="514" textAnchor="end">CL = {params.cl} pF</text>
    </svg>
  </div>;
}
function DeviceDetails({ mode, selected, design }: { mode: number; selected: string; design: MosDesign }) {
  const devices = opampMosDevices(mode, design), m = devices.find(d => d.id === selected);
  return <><div className="mos-explanation" aria-live="polite">{m ? <><strong>{m.id} · {m.type} · {m.role}</strong><p>{m.detail}</p><p className="mos-terminals">D：{nodeLabel(m.d)} · G：{nodeLabel(m.g)} · S：{nodeLabel(m.s)} · B：{nodeLabel(m.b)}</p></> : <><strong>{mode === 1 ? 'Cc 接 M8 源端，M8 漏端接 v₁' : 'Cc 直接连接 v₁ 与 Vout'}</strong><p>点击任意 MOS 查看作用和 D/G/S/B 端子。琥珀色线是补偿支路；实心圆点表示连接，跨线桥表示不连接。</p></>}</div>
    <details className="mos-terminal-table"><summary>核对全部 MOS 端子与参考尺寸</summary><div className="table-scroll"><table aria-label="MOS 端子连接"><thead><tr><th>MOS</th><th>类型</th><th>D</th><th>G</th><th>S</th><th>B</th><th>W/L · μm/μm</th></tr></thead><tbody>{devices.map(m => <tr key={m.id} className={m.id === selected ? 'selected-row' : ''}><td>{m.id}</td><td>{m.type}</td><td>{nodeLabel(m.d)}</td><td>{nodeLabel(m.g)}</td><td>{nodeLabel(m.s)}</td><td>{nodeLabel(m.b)}</td><td>{m.w}/{m.l}</td></tr>)}</tbody></table></div></details>
  </>;
}
export function OpampMosSchematic({ params, design, stimulus, numerics }: { params: Params; design: MosDesign; stimulus: MosStimulus; numerics: MosNumerics }) {
  const [selected, setSelected] = useSessionState("OpampMosSchematic:OpampMosSchematic:selected", ''), [expanded, setExpanded] = useState(false), [previewMode, setPreviewMode] = useSessionState("OpampMosSchematic:OpampMosSchematic:previewMode", params.mode), [previewSelected, setPreviewSelected] = useSessionState("OpampMosSchematic:OpampMosSchematic:previewSelected", '');
  return <div className="mos-schematic-content">
    <div className="mos-toolbar"><span>D/G/S 标注 · 体端见下表 · 窄屏可横向滚动</span><button onClick={() => { setPreviewMode(params.mode); setPreviewSelected(''); setExpanded(true); }}><Maximize2 size={14}/>放大 / 对照管级图</button></div>
    <MosDiagram mode={params.mode} params={params} selected={selected} onSelect={setSelected} design={design} stimulus={stimulus} numerics={numerics}/><DeviceDetails mode={params.mode} selected={selected} design={design}/>
    <p className="plot-note">当前偏置：VBP={design.vbp} V · VBN={design.vbn} V · VBC={design.vbc} V · L={design.length} μm。尺寸与下方 MOS 设计工作台同步。</p><div className="mos-model-map"><strong>与小信号图对应</strong><p>M1～M5 → 第一级；v₁ 是 M2/M4 漏端；M6/M7 → 第二级。{params.mode === 1 ? 'M8 → 电流缓冲，vb 是其低阻源端；M9/M10 提供缓冲支路偏置。vb 为交流近似地，直流不必为 0 V。' : 'Cc 跨接 M6 的栅端 v₁ 与漏端 Vout。'}R₁、R₂ 与 C₁、Co 来自器件输出电阻和节点寄生，不是额外绘制的实体电阻或电容。</p><p>PMOS 体端统一接 VDD，NMOS 体端接 VSS；VBP、VBN、VBC 是外部偏置端，本图不展开偏置发生器。单位反馈外接 Vin− = Vout，Vin+ 接信号。</p></div>
    <details className="mos-reference-netlist"><summary>查看 / 下载对应 MOS 教学网表</summary><p>3.3 V、可调偏置与 W/L、LEVEL 1 教学参数，含示意门寄生。与图中 MOS 逐管对应，可在下方“MOS 管级 SPICE”直接运行工作点、环路/闭环 AC 和阶跃。Cc/CL 同步；gmB 滑块只影响宏模型，M8 的真实 gm 由管级工作点计算。</p><button onClick={() => download(`opamp-${params.mode === 1 ? 'ahuja' : 'miller'}-mos.cir`, makeOpampMosNetlist(params, numerics.maxStepNs, design, stimulus), 'text/plain;charset=utf-8')}><Download size={14}/>下载 MOS 网表</button><pre>{makeOpampMosNetlist(params, numerics.maxStepNs, design, stimulus)}</pre></details>
    {expanded && <CircuitViewer title="MOS 管级图预览" onClose={() => setExpanded(false)} controls={<><div className="mos-preview-controls" role="group" aria-label="管级图预览方式">{[0, 1].map(mode => <button key={mode} className={previewMode === mode ? 'primary' : ''} aria-pressed={previewMode === mode} onClick={() => { setPreviewMode(mode); setPreviewSelected(''); }}>{compensationName(mode)} 管级</button>)}</div><h3 className="mos-preview-title">{compensationName(previewMode)} · {previewMode === 1 ? 'M1～M10，Cc：Vout ↔ vb' : 'M1～M7，Cc：Vout ↔ v₁'}</h3></>} caption={<><DeviceDetails mode={previewMode} selected={previewSelected} design={design}/><p className="muted">PMOS 体端 → VDD，NMOS 体端 → VSS；VBP / VBN / VBC 为偏置输入。预览不修改实验参数。</p></>}><MosDiagram mode={previewMode} params={params} selected={previewSelected} onSelect={setPreviewSelected} design={design} stimulus={stimulus} numerics={numerics}/></CircuitViewer>}
  </div>;
}

export function MosDiagram(props:Parameters<typeof MosDiagramDrawing>[0]&{stimulus?:MosStimulus;numerics?:MosNumerics}){const content=<MosDiagramDrawing {...props}/>;try{return <CourseMosScope {...({endpoint:'/api/spice' as const,payload:{id:'opamp',circuit:'opamp-mos',params:{...props.params,mode:props.mode},design:props.design,stimulus:props.stimulus??defaultMosStimulus,numerics:props.numerics??defaultMosNumerics},netlist:makeOpampMosNetlist({...props.params,mode:props.mode},(props.numerics??defaultMosNumerics).maxStepNs,props.design,props.stimulus??defaultMosStimulus)})}>{content}</CourseMosScope>;}catch{return content;}}
