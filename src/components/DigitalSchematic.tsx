import { CourseMosScope } from './CourseMosScope';
import { makeDigitalNetlist } from '../digitalNetlist';
import { useState } from 'react';
import type { Params } from '../models';
import { digitalDevices } from '../digitalNetlist';
import { gateNames,logicValue } from '../digital';
import { MosSymbol } from './OpampMosSchematic';
function DigitalSchematicDrawing({params:p,highlight='',probe}:{params:Params;highlight?:string;probe?:{time:number;output:number}}) {
  const [manualSelection,setSelected]=useState(''),selected=manualSelection||highlight,devices=digitalDevices(p),picked=devices.find(d=>d.id===selected);
  return <><div className="mos-canvas-scroll digital-canvas" role="region" aria-label="数字 CMOS 电路画布" tabIndex={0}>
    <svg className="mos-schematic" viewBox="0 0 800 620" role="group" aria-label={gateNames[p.gate]+' MOS 原理图'}>
      <title>{gateNames[p.gate]}</title><desc>器件端子与下载网表相同；PMOS 体接 VDD，NMOS 体接 VSS。同名 A/B 网络相连。橙色表示当前静态输入下导通的 MOS。</desc>
      <g className="mos-lines supply"><path d="M100 60H700M100 570H700"/></g>
      <g className="mos-lines">
        {p.gate===0?<path d="M330 60v100m0 60v180m0 60v110M330 310h310"/>:p.gate===1?<path d="M240 60v100m270-100v100M240 220v70h270v-70M380 290v60m0 60v60m0 60v40M380 310h260"/>:<path d="M380 60v60m0 60v60m0 60v70H240v60m140-60h130v60M240 490v80m270-80v80M380 350h260"/>}
        <path d={`M640 ${p.gate===2?350:310}v125m-13 0h26m-26 10h26m-13 0v85`}/>
        {devices.map(d=><path key={d.id} d={`M${d.x-100} ${d.y}h60`}/>)}
      </g>
      <text x="100" y="45" className="mos-supply">VDD · {p.vdd.toFixed(2)} V</text><text x="100" y="600" className="mos-supply">VSS · 0 V</text>
      {devices.map(d=><g key={d.id} className={((d.g==='a'?p.a:p.b)===(d.type==='NMOS'?1:0))?'digital-on':''}><MosSymbol device={d} selected={selected===d.id} onSelect={()=>setSelected(d.id)}/><text x={d.x-105} y={d.y-10} textAnchor="end" className="mos-node">{d.g.toUpperCase()} · {d.g==='a'?p.a:p.b}</text></g>)}
      <text x="555" y={p.gate===2?334:294} className="mos-node">Y · {probe ? probe.output.toFixed(3)+' V' : logicValue(p.gate,p.a,p.b)}</text><text x="660" y="490" className="mos-node">CL</text>
      {p.gate!==0&&<text x="395" y={p.gate===1?450:215} className="mos-node">x</text>}
    </svg></div><p className="plot-note">{probe ? `本步 t=${probe.time.toFixed(3)} ns；A 与导通状态按理想输入跳变选取，Y 电压来自下方 RC 曲线。器件导通不表示输出已建立。` : '图中输入用于静态真值表。下方 RC 与 SPICE 均把 B 固定在非控制值、对 A 施加脉冲；这里的静态 A/B 不控制动态测试激励。'}</p>
    {picked&&<div className="notice" role="status">{picked.id} · {picked.type} · D={picked.d}，G={picked.g}，S={picked.s}，B={picked.b}；W/L={picked.w.toFixed(2)}/1 μm。{picked.role}</div>}
    <p className="plot-note">橙色通路对应当前静态 A/B；SPICE 使用独立脉冲激励，器件浮窗明确显示 TRAN 末点时刻与实际端电压。</p><details><summary>全部 MOS 端子与尺寸</summary><div className="table-scroll"><table><thead><tr>{['MOS','类型','D','G','S','B','W/L · μm'].map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{devices.map(d=><tr key={d.id}><td>{d.id}</td><td>{d.type}</td><td>{d.d}</td><td>{d.g}</td><td>{d.s}</td><td>{d.b}</td><td>{d.w.toFixed(2)} / 1</td></tr>)}</tbody></table></div></details>
  </>;
}

export function DigitalSchematic(props:Parameters<typeof DigitalSchematicDrawing>[0]){const content=<DigitalSchematicDrawing {...props}/>;try{return <CourseMosScope {...({endpoint:'/api/digital' as const,payload:{params:props.params},netlist:makeDigitalNetlist(props.params)})}>{content}</CourseMosScope>;}catch{return content;}}
