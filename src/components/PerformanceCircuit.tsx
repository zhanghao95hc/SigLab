import { useMemo, useState } from 'react';
import { Maximize2 } from 'lucide-react';
import { pins } from '../schematic';
import type { Device, Schematic } from '../schematic';
import { pinPositions, routePath, wireRoute } from '../schematicGeometry';
import { DeviceSymbol, MosAnnotation } from './SchematicDeviceSymbol';
import { Dialog } from './Dialogs';
import { MosOperatingPointWindow } from './MosOperatingPointWindow';
import type { MosWindowResult } from './MosOperatingPointWindow';

const isMos=(d:Device)=>d.kind==='NMOS'||d.kind==='PMOS';
export function fixtureDeviceValue(d:Device){
 const v=d.values,unit=d.kind==='I'?'A':'V',num=(x:string)=>Number.isFinite(Number(x))?String(Number(Number(x).toPrecision(7))):x;
 if(d.kind==='R'||d.kind==='C'||d.kind==='L')return num(v.value)+' '+({R:'Ω',C:'F',L:'H'}[d.kind]);
 if(d.kind==='S')return 'Ron='+v.ron+' Ω · VT='+v.vt+' V';
 if(d.kind==='V'||d.kind==='I'){
  if(v.wave==='PULSE')return 'PULSE '+num(v.low)+' → '+num(v.high)+' '+unit;
  if(v.wave==='SIN')return 'SIN '+num(v.dc)+' '+unit+' · A='+v.amplitude+' · '+v.frequency+' Hz';
  return 'DC '+num(v.dc)+' '+unit+' · AC '+v.ac;
 }
 return '';
}
export function PerformanceCircuit({graph,point,focus=[],inline=false}:{graph:Schematic;point?:MosWindowResult;focus?:string[];inline?:boolean}){
 const [expanded,setExpanded]=useState(false),[selected,setSelected]=useState<string|null>(null),[fit,setFit]=useState(true);
 const positions=useMemo(()=>pinPositions(graph.devices),[graph]),selectedDevice=graph.devices.find(d=>d.id===selected);
 const left=Math.min(...graph.devices.map(d=>d.x))-135,top=Math.min(...graph.devices.map(d=>d.y))-100;
 const width=Math.max(...graph.devices.map(d=>d.x))+220-left,height=Math.max(...graph.devices.map(d=>d.y))+120-top;
 const close=()=>{setExpanded(false);setSelected(null);};
 const drawing=(large=false)=><div className={'perf-real-circuit'+(large?(fit?' is-fit':' is-large'):'')} tabIndex={0} aria-label="可滚动的 MOS 电路画布"><svg viewBox={`${left} ${top} ${width} ${height}`} role="img" aria-label="性能测试台真实 MOS 电路图">
  {graph.wires.map(w=><path key={w.id} d={routePath(wireRoute(w,positions))}/>)}
  {graph.devices.map(d=><g key={d.id} className={focus.includes(d.id)?'perf-active-device':undefined} data-circuit-device={d.id}
    role={isMos(d)?'button':undefined} aria-label={d.id+' 性能测试器件'} tabIndex={isMos(d)?0:undefined}
    onClick={()=>{if(isMos(d))setSelected(d.id);}} onKeyDown={e=>{if((e.key==='Enter'||e.key===' ')&&isMos(d)){e.preventDefault();setSelected(d.id);}}}
    style={{cursor:isMos(d)?'pointer':undefined}}>
    <g transform={`translate(${d.x} ${d.y})`}><rect x="-45" y="-55" width="148" height="145" fill="transparent" stroke="none"/><DeviceSymbol device={d}/><MosAnnotation device={d}/></g>
    <text className="perf-real-id" x={d.x+60} y={d.y-34}>{d.id}</text>
    {!isMos(d)&&<text x={d.x+58} y={d.y-11}>{fixtureDeviceValue(d)}</text>}
  </g>)}
  {graph.labels?.map(l=>{const p=positions.get(l.anchor.device+':'+l.anchor.pin);return p&&<text key={l.id} x={p.x+l.dx} y={p.y+l.dy}>{l.name}</text>;})}
 </svg></div>;
 const inspector=selected&&selectedDevice&&<MosOperatingPointWindow path={selected} result={point??null} pendingDevice={selectedDevice} stale={false} busy={false} failed={false} onSelect={setSelected} onClose={()=>setSelected(null)}/>;
 return <>{inline&&drawing()}<button className="perf-mos-open" onClick={()=>{setSelected(null);setFit(true);setExpanded(true);}}><Maximize2 size={14}/>放大性能 MOS 电路</button>
 {expanded?<Dialog title="性能测试台 · 完整 MOS 电路" className="perf-circuit-dialog" wide onClose={close}>
 <div className="button-row perf-canvas-scale" role="group" aria-label="MOS 画布比例"><button aria-pressed={fit} onClick={()=>setFit(true)}>适应窗口</button><button aria-pressed={!fit} onClick={()=>setFit(false)}>原尺寸</button></div>
 <p className="perf-wave-note">同名 Label 电气相连。金色符号是本测试的重点器件；原尺寸可横向滚动。{point?'点击 MOS 查看此轮独立 OP。':'点击 MOS 可查看器件尺寸；实际 gm 等参数需运行对应仿真。'}</p>{drawing(true)}{inspector}</Dialog>:inspector}</>;
}
