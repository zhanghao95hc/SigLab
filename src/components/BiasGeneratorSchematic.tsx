import { CourseMosScope } from './CourseMosScope';
import { makeBiasGeneratorNetlist } from '../biasGeneratorNetlist';
import { useState } from 'react';
import type { BiasConfig } from '../biasGenerator';
import { biasAnalysis } from '../biasGenerator';
import { MosSymbol } from './OpampMosSchematic';
function BiasGeneratorSchematicDrawing({config,focus=''}:{config:BiasConfig;focus?:string}) {
  const a=biasAnalysis(config),s=a.spec,[picked,setPicked]=useState(''),selected=picked||focus;
  const ref={id:'MGEN',type:s.pmos?'PMOS' as const:'NMOS' as const,d:config.mode==='diode'?'gate':'dr',g:'gate',s:'sr',b:config.wrongBody?'sr':s.pmos?'VDD':'VSS',w:a.refWidth,x:300,y:230,role:'偏置支路同位复制管',detail:'Iref 和 W/L 同比例缩放；源端和体端对应主管的位置。'};
  const main={...ref,id:'MMAIN',d:'drain',s:'sm',b:s.pmos?'VDD':'VSS',w:s.width,x:740,role:s.main,detail:'这是主 OTA 对应位置的测试管，漏/源端在本实验由独立测试源钳位。'};
  const drY=s.pmos?290:170,sourceY=s.pmos?170:290;
  return <><div className="mos-canvas-scroll" tabIndex={0} role="region" aria-label="偏置产生与同位管对照电路"><svg className="mos-schematic" viewBox="0 0 1040 565" role="group" aria-label={config.kind.toUpperCase()+' 产生电路及对应主管'}>
    <title>{config.kind.toUpperCase()}：{config.mode==='diode'?'二极管复制加电平移位':'受控漏压同位复制'}</title>
    <text className="mos-stage" x="300" y="30" textAnchor="middle">产生支路：Iref={(a.refCurrent*1e6).toFixed(2)} μA，Wref=k·Wmain</text><text className="mos-stage" x="740" y="30" textAnchor="middle">对应主支路：{s.main}</text>
    <g className="mos-lines"><path d="M300 60v28m0 44v68M300 260v28m0 44v88M260 230H150v260h500V230h50M740 200v-50M740 260v55"/>
      {s.pmos&&config.kind!=='vbp'?<path d="M300 88l-10 5 20 10-20 10 20 10-10 9"/>:!s.pmos?<path d="M300 288l-10 5 20 10-20 10 20 10-10 9"/>:null}
      {config.kind==='vbp'&&<path d="M300 88v44"/>}
      {s.pmos?<><circle cx="300" cy="310" r="22"/><path d="M300 298v24l-5-8m5 8 5-8"/></>:<><circle cx="300" cy="110" r="22"/><path d="M300 98v24l-5-8m5 8 5-8"/></>}
      {config.mode==='diode'?<path d={`M260 230H220V${drY}H300`}/>:<><path d={`M300 ${drY}H440V95h65`}/><path className="mos-compensation" d="M870 95h40v395H650"/></>}
      <path d="M280 420h40m-33 6h26m-19 6h12"/>
    </g>
    {s.pmos&&config.kind!=='vbp'&&<text className="mos-small" x="340" y="113">RP={(a.resistance/1000).toFixed(3)} kΩ</text>}
    {!s.pmos&&<text className="mos-small" x="340" y="320">RN={(a.resistance/1000).toFixed(3)} kΩ</text>}
    <text x="300" y="54" textAnchor="middle" className="mos-supply">VDD={s.vdd} V</text><text className="mos-bias" x="325" y={sourceY}>Sref={s.source.toFixed(3)} V</text>
    <text className="mos-small" x="325" y={s.pmos?360:155}>Iref：外部参考电流</text><text className="mos-bias" x="420" y="480">{config.kind.toUpperCase()}≈{a.gate.toFixed(4)} V → 共用栅端</text>
    <text className="mos-small" style={{fill:'var(--trace-blue)'}} x="760" y={drY}>Dmain={a.drain.toFixed(3)} V</text><text className="mos-small" style={{fill:'var(--trace-blue)'}} x="760" y={sourceY}>Smain={a.source.toFixed(3)} V</text>
    <text className="mos-small" x="680" y="365">蓝色条件为外部漏/源测试钳位</text><text className="mos-small" x="680" y="390">并非主 OTA 的完整输出网络</text>
    <circle className="mos-junction" cx="300" cy={drY} r="4"/>
    {config.mode==='replica'&&<><rect x="505" y="60" width="365" height="65" className="mos-hit" style={{stroke:'var(--trace-blue)',fill:'var(--surface)'}}/><text x="687" y="85" textAnchor="middle">理想静态伺服：强制 Dref≈{s.drain.toFixed(3)} V</text><text x="687" y="110" textAnchor="middle" className="mos-small">EA 输出 → 同名 gate；仅验证 DC，不代表环路稳定</text><text className="mos-small" x="360" y={drY+22}>Dref≈{s.drain.toFixed(3)} V</text></>}
    {[ref,main].map(d=><MosSymbol key={d.id} device={d} selected={selected===d.id} onSelect={()=>setPicked(d.id)}/>)}
    <text className="mos-small" x="60" y="535">B：复制管 → {config.wrongBody?'源端（故意错配体端条件）':s.pmos?'VDD':'VSS'}；主管 → {s.pmos?'VDD':'VSS'}。同位指电气对应位置，不等同于版图相邻。</text>
  </svg></div>{selected&&<p className="notice">{selected==='MGEN'?`MGEN：${ref.role}，D=${ref.d}，G=gate，S=sr，B=${ref.b}；W/L=${ref.w.toFixed(3)}/1 μm。${ref.detail}`:`MMAIN：${main.role}，D=drain，G=gate，S=sm，B=${main.b}；W/L=${main.w.toFixed(3)}/1 μm。${main.detail}`}</p>}</>;
}

export function BiasGeneratorSchematic(props:Parameters<typeof BiasGeneratorSchematicDrawing>[0]){const content=<BiasGeneratorSchematicDrawing {...props}/>;try{return <CourseMosScope {...({endpoint:'/api/bias-generator' as const,payload:{config:props.config},netlist:makeBiasGeneratorNetlist(props.config)})}>{content}</CourseMosScope>;}catch{return content;}}
