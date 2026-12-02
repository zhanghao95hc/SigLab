import { memo } from 'react';
import type { ReactNode } from 'react';
import { localPins,symbolSize } from '../schematic';
import type { Device } from '../schematic';
export const DeviceSymbol=memo(function DeviceSymbol({device:d}:{device:Device}){
 const upright=(x:number)=>d.mirror?`translate(${2*x} 0) scale(-1 1)`:undefined;
 let shape:ReactNode;
 if(d.kind==='X'){
  const size=symbolSize(d),op=d.symbol?.shape==='opamp',hw=size.width/2-20,hh=size.height/2-20;
  shape=<>{op?<path d={`M${-hw} ${-hh}L${hw} 0L${-hw} ${hh}Z`}/>:<rect x={-size.width/2+15} y={-size.height/2+15} width={size.width-30} height={size.height-30} rx="3"/>}
   {localPins(d).map(p=>{const side=d.symbol!.ports.find(q=>q.name===p.pin)!.side;const q=op?{x:side==='left'?-hw:side==='right'?hw:p.x,y:side==='top'?-hh*(hw-p.x)/(2*hw):side==='bottom'?hh*(hw-p.x)/(2*hw):p.y}:{x:side==='left'?p.x+15:side==='right'?p.x-15:p.x,y:side==='top'?p.y+15:side==='bottom'?p.y-15:p.y};return <g key={p.pin}><path d={`M${p.x} ${p.y}L${q.x} ${q.y}`}/><text transform={upright(side==='left'?p.x+3:side==='right'?p.x-3:p.x+5)} className="sch-cell-pin-name" x={side==='left'?p.x+3:side==='right'?p.x-3:p.x+5} y={side==='left'||side==='right'?p.y-8:side==='top'?p.y+12:p.y-7} textAnchor={side==='right'?'end':'start'}>{p.pin}</text>{op&&['INP','INM'].includes(p.pin)&&<text transform={upright(-hw+8)} className="sch-cell-polarity" x={-hw+8} y={p.y+4}>{p.pin==='INP'?'+':'−'}</text>}</g>;})}
   <text transform={upright(op?-15:0)} className="sch-cell-title" x={op?-15:0} y="5" textAnchor="middle">{d.symbol?.name}</text></>;
 }else if(d.kind==='R')shape=<path d="M0-40V-24L-9-18 9-9-9 0 9 9-9 18 0 24V40"/>;
 else if(d.kind==='C')shape=<path d="M0-40V-5M-20-5H20M-20 5H20M0 5V40"/>;
 else if(d.kind==='L')shape=<path d="M0-40V-24C-20-24-20-8 0-8C-20-8-20 8 0 8C-20 8-20 24 0 24V40"/>;
 else if(d.kind==='GND')shape=<path d="M0 0V10M-18 10H18M-12 17H12M-5 24H5"/>;
 else if(d.kind==='J')shape=<circle r="5" fill="currentColor"/>;
 else if(d.kind==='S')shape=<><path d="M0-40V-18M0 18V40M0-18L14 14M-40 0H-20M20 0H40"/><path d="M-20 0H20" strokeDasharray="3 3"/><circle cy="-18" r="3"/><circle cy="18" r="3"/></>;
 else if(d.kind==='NMOS'||d.kind==='PMOS')shape=<><path d="M0-40V-20H-8V20H0V40M-18-23V23M-40 0H-18M-8 0H40"/>{d.kind==='PMOS'&&<circle cx="-25" r="5" className="sch-pin-fill"/>}<path d={d.kind==='NMOS'?'M12-5L3 0 12 5':'M3-5L12 0 3 5'}/></>;
 else shape=<><path d="M0-40V-24M0 24V40"/><circle r="24"/>{d.kind==='V'?<path d="M-6-8H6M0-14V-2M-6 10H6"/>:<path d="M0-14V14M-6 5L0 14 6 5"/>}</>;
 return <g transform={`rotate(${d.rotation}) scale(${d.mirror?-1:1} 1)`} className="sch-symbol">{shape}</g>;
});

/** Kept horizontal when the MOS is rotated, as in schematic capture tools. W is per finger. */
export function MosAnnotation({device:d}:{device:Device}){
 if(d.kind!=='NMOS'&&d.kind!=='PMOS')return null;
 return <text className="sch-device-value sch-mos-annotation" x="50" y="56"><tspan x="50">W/L={d.values.w}/{d.values.l}</tspan><tspan x="50" dy="14">nf={d.values.nf??'1'}  m={d.values.m??'1'}</tspan></text>;
}
