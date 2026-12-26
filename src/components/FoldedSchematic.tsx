import { useStoredSessionState } from '../useSessionState';
import { validateGeneratedBiasMode } from '../biasGenerator';
import { validateFoldedCmfbMode } from '../foldedMosCmfb';
import type { GeneratedBiasMode } from '../biasGenerator';
import type { FoldedCmfbMode } from '../foldedMosCmfb';
import { makeCourseReference } from '../courseReference';
import { CourseMosScope } from './CourseMosScope';
import { makeFoldedNetlist } from '../foldedNetlist';
import type { Params } from '../models';
import { foldedBias, foldedDevices } from '../folded';
import { MosSymbol } from './OpampMosSchematic';
import { DiagramDetail } from './GuideCanvas';
import { useState,useContext } from 'react';
function FoldedSchematicDrawing({params:p,selected,onSelect,cmfbMode='behavioral',biasMode='ideal'}:{params:Params;selected:string;onSelect:(id:string)=>void;cmfbMode?:FoldedCmfbMode;biasMode?:GeneratedBiasMode}) {
  const reader=useContext(DiagramDetail);
  const b=foldedBias(p),picked=foldedDevices(p).find(d=>d.id===selected);
  return <><div className="mos-canvas-scroll" tabIndex={0} role="region" aria-label="全差分折叠共源共栅 MOS 电路画布"><svg className="mos-schematic" viewBox="0 0 1100 880" role="group" aria-label="11 管全差分 folded-cascode OTA 与连续时间共模反馈">
    <title>NMOS 输入、PMOS 折叠与级联下拉；电阻平均检测及共模误差级</title><desc>左输出 outn、右输出 outp；11 个晶体管端子与网表共用。相同偏压名连接同一网络。PMOS 体接 VDD，NMOS 体接 VSS。下方 EA 为反馈接口符号，其实现由当前仿真设置选择。</desc>
    <g className="mos-lines"><path className="supply" d="M170 40H830M240 40v50M760 40v50M170 640H830M240 580v60M760 580v60M500 485v155"/>
      <path d="M240 150v95M760 150v95M240 195H420v20M760 195H580v20M420 275v60h160v-60M500 335v90M240 305v90M760 305v90M240 455v65M760 455v65M240 350H120M760 350H900"/>
      <path d="M900 350v80m-16 0h32m-32 12h32m-16 0v80m-14 0h28m-23 6h18m-13 6h8M120 350v80m-16 0h32m-32 12h32m-16 0v80m-14 0h28m-23 6h18m-13 6h8"/>
      {[['VBP',200,120],['VBPC',200,275],['VBNC',200,425],['VBN',200,550],['VBP',720,120],['VBPC',720,275],['VBNC',720,425],['VBN',720,550],['VBT',460,455]].map(([name,x,y])=><path key={String(name)+x} d={`M${Number(x)-60} ${y}h60`}/>)}
      <path d="M340 245h40M500 245h40"/>
    </g>
    {[[240,195],[760,195],[240,350],[760,350],[500,335]].map(([x,y])=><circle key={x+':'+y} className="mos-junction" cx={x} cy={y} r="3.5"/>)}
    <text x="500" y="24" textAnchor="middle" className="mos-supply">VDD={p.vdd.toFixed(2)} V · IB={p.branch} μA / 支</text>
    <text x="500" y="665" textAnchor="middle" className="mos-supply">VSS · 0 V · PMOS B→VDD，NMOS B→VSS</text>
    {[['VBP',140,110],['VBPC',140,265],['VBNC',140,415],['VBN',140,540],['VBP',660,110],['VBPC',660,265],['VBNC',660,415],['VBN',660,540],['VBT',400,445]].map(([name,x,y])=><text className="mos-bias" key={String(name)+x} x={x} y={y}>{name}</text>)}
    <text x="340" y="232" className="mos-net-label">vip</text><text x="500" y="232" className="mos-net-label">vin</text>
    <text x="255" y="185" className="mos-net-label">fxL</text><text x="775" y="185" className="mos-net-label">fxR</text>
    <text x="120" y="337" className="mos-net-label">outn / Vout−</text><text x="820" y="337" className="mos-net-label">outp / Vout+</text>
    <text x="255" y="490" className="mos-small">nsL</text><text x="775" y="490" className="mos-small">nsR</text>
    <text x="515" y="365" className="mos-small">tail · Itail={p.tail} μA</text><text x="60" y="595" className="mos-small">CL={p.cl} pF / 端</text>
    {reader?.zone==='kcl'&&<g className="guide-current" fill="#64ead4" pointerEvents="none">
     <path d="M233 168h14l-7 12z M233 213h14l-7 12z M368 188v14l12-7z"/>
     <text x="104" y="175">IB ↓ {p.branch} μA</text><text x="312" y="181">→ {p.tail/2} μA</text>
     <text x="100" y="220">IF ↓ {p.branch-p.tail/2} μA</text>
    </g>}
    {reader?.zone==='swing'&&<g stroke="#ffbd78" strokeWidth={4} fill="none"><path d="M240 305v90M760 305v90"/></g>}
    {reader?.zone==='bias'&&<path d="M215 195h50M215 485h50" stroke="#64ead4" strokeWidth={5}/>}
    {foldedDevices(p).map(d=><MosSymbol key={d.id} device={d} selected={selected===d.id} onSelect={()=>onSelect(d.id)}/>)}
    <text x="60" y="702" className="mos-stage">连续时间 CMFB：两只 Rs 检测平均值，{cmfbMode==='mos'?'五管 MOS EA':'行为 EA'} 调节共同下拉 VBN</text>
    <g className="mos-lines"><path className="cmfb-path" d="M100 750h100l10-10 16 20 16-20 16 20 10-10h300l10-10 16 20 16-20 16 20 10-10h100M420 750v28m-14 0h28m-28 10h28m-14 0v35h22M420 750v-35h315v25h35M700 790h70"/><rect x="770" y="720" width="220" height="90"/><path className="mos-compensation" d="M990 765h65v-180h-30"/></g>
    <circle cx="420" cy="750" r="4" className="mos-junction"/><text x="80" y="740">outn</text><text x="720" y="740">outp</text><text x="230" y="780" className="mos-small">Rs={p.rsense} kΩ</text><text x="560" y="780" className="mos-small">Rs={p.rsense} kΩ</text><text x="430" y="740" className="mos-bias">Vsense</text><text x="450" y="813" className="mos-small">Csense / VSS</text>
    <text x="700" y="783" className="mos-bias">VCMref</text><text x="785" y="749">+</text><text x="785" y="797">−</text><text x="880" y="752" textAnchor="middle">{cmfbMode==='mos'?'5 MOS EA 接口':'EA：Acm='+p.cmgain}</text><text x="880" y="783" textAnchor="middle" className="mos-small">基值 {b.vbn.toFixed(2)} V ＋带限误差</text><text x="1025" y="575" textAnchor="middle" className="mos-bias">VBN → 两只 MNS 栅</text>
    <text x="60" y="856" className="mos-small">本图偏压为{biasMode==='generated'?'MOS＋电阻产生':'理想源'}；EA 采用{cmfbMode==='mos'?'5 MOS 实现（见 SPICE 面板）':'行为模型'}。下方同名 outp/outn 接上方两输出，同名偏压网络相连。</text>
  </svg></div>{picked&&<p className="notice">{picked.id} · {picked.type} · D={picked.d}，G={picked.g}，S={picked.s}，B={picked.b} · W/L={picked.w.toFixed(3)}/1 μm。{picked.detail}</p>}
  <details><summary>基准复制回顾：完整三路产生电路见同位管专题</summary><FoldedBiasReference params={p}/></details></>;
}
function FoldedBiasReferenceDrawing({params:p}:{params:Params}) {
  const [selection,setSelection]=useState('');
  const b=foldedBias(p),iref=50,wn=2*iref*1e-6/(200e-6*p.ov*p.ov),wp=wn*2;
  const devices=[{id:'MRN',type:'NMOS' as const,d:'VBN0',g:'VBN0',s:'VSS',b:'VSS',w:wn,x:220,y:170,role:'NMOS 二极管复制支路',detail:''},{id:'MRP',type:'PMOS' as const,d:'VBP',g:'VBP',s:'VDD',b:'VDD',w:wp,x:570,y:170,role:'PMOS 二极管复制支路',detail:''}];
  return <><p className="unit-summary">下面是两条二极管连接复制支路，Iref=50 μA 由外部提供，L=1 μm，首轮忽略 λ 与体效应。它们说明电流如何变为 VGS/VSG，再由宽度比例复制到主电路；此回顾图只说明基准复制；主 OTA 仿真另可选三路 MOS＋电阻产生，仍不是完整自启动电流基准。</p>
  <div className="mos-canvas-scroll" role="region" tabIndex={0} aria-label="二极管复制偏置原理图"><svg className="mos-schematic" viewBox="0 0 800 350" role="img" aria-label="NMOS 与 PMOS 二极管连接的复制偏置支路">
    <g className="mos-lines"><path d="M160 35H630M220 35v28m0 44v33M220 200v105M570 35v105M570 200v18m0 44v43M180 170h-25v-45h160M570 205h-65v-35h25M570 205h110M160 305H630"/><circle cx="220" cy="85" r="22"/><circle cx="570" cy="240" r="22"/><path d="M220 72v25l-5-8m5 8 5-8M570 227v25l-5-8m5 8 5-8"/></g>
    <text x="375" y="25" textAnchor="middle">VDD={p.vdd.toFixed(2)} V</text><text x="375" y="332" textAnchor="middle">VSS · 0 V</text><text x="255" y="90" className="mos-small">Iref=50 μA</text><text x="610" y="245" className="mos-small">Iref=50 μA</text><text x="280" y="116" className="mos-bias">VBN0≈{b.vbn.toFixed(3)} V</text><text x="640" y="195" className="mos-bias">VBP≈{b.vbp.toFixed(3)} V</text>
    <circle className="mos-junction" cx="220" cy="125" r="3.5"/><circle className="mos-junction" cx="570" cy="205" r="3.5"/>
    {devices.map(d=><MosSymbol key={d.id} device={d} selected={selection===d.id} onSelect={()=>setSelection(d.id)}/>)}
  </svg></div>{selection&&<p className="notice">{selection}：D/G 短接，B 接 {selection==='MRN'?'VSS':'VDD'}；W/L={(selection==='MRN'?wn:wp).toFixed(3)}/1 μm。电流强制建立 VGS 或 VSG，本例忽略 λ。</p>}<p className="unit-summary">宽度比例：MT/MRN≈{(p.tail/iref).toFixed(2)}；MNS/MRN≈{(b.fold/iref).toFixed(2)}；MPB/MRP≈{(p.branch/iref).toFixed(2)}。VBT 可复制 VBN0，但 VBN 执行端须保留独立 CMFB 修正，不能直接把 VBT 和动态 VBN 短接。</p>
  <p className="notice">VBNC 与 VBPC 不能直接照搬两个二极管 VGS 的叠加。本例先选 ns、fx，再按共栅 VGS/VSG 求偏压；实际可用 wide-swing / replica bias 使复制管具有相近 VDS，并检查所有 PVT、支路匹配和启动路径。本回顾图只实现基准复制说明；新增同位管专题给出 VBPC/VBNC 的源端电阻移位产生电路及受控漏压对照。</p></>;
}

export function FoldedSchematic(props:Parameters<typeof FoldedSchematicDrawing>[0]&{reference?:boolean}){const[bias]=useStoredSessionState<GeneratedBiasMode>('folded-bias-mode','folded-bias-mode-v1','generated',validateGeneratedBiasMode),[cmfb]=useStoredSessionState<FoldedCmfbMode>('folded-cmfb-mode','folded-cmfb-mode-v1','mos',validateFoldedCmfbMode);const biasMode=props.reference?'ideal':bias,cmfbMode=props.reference?'behavioral':cmfb,content=<FoldedSchematicDrawing {...props} biasMode={biasMode} cmfbMode={cmfbMode}/>;try{return <CourseMosScope endpoint="/api/folded" payload={{params:props.params,biasMode,cmfbMode}} netlist={makeFoldedNetlist(props.params,.5,biasMode,cmfbMode)}>{content}</CourseMosScope>;}catch{return content;}}

function FoldedBiasReference(props:Parameters<typeof FoldedBiasReferenceDrawing>[0]){return <CourseMosScope endpoint="/api/course-reference" payload={{kind:'folded-reference',params:props.params}} netlist={makeCourseReference('folded-reference',props.params)}><FoldedBiasReferenceDrawing {...props}/></CourseMosScope>;}
