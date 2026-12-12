import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { formatMosValue as fmt } from '../schematicMos';
import { sampleAt, type ComputedOutput, type WavePoint } from '../workbenchWaveforms';
import type { ResolvedTimingWindow } from '../workbenchTiming';
import { displayWavePoints, waveWindowInterior } from '../waveDisplay';
import { observeElementWidth } from '../observeElementWidth';
import type { PointerEvent as ReactPointerEvent } from 'react';
export type Trace={id:string;label:string;color:string;points:WavePoint[];dashed?:boolean;dash?:string};
export function WavePlot({traces,unit,domain,log,cursors,onCursor,active,title,focus,xLabel,measurement,annotation,plotId,axisUnit="s",onPick,onRange}:{traces:Trace[];unit:string;domain:[number,number];log:boolean;cursors:[number,number];onCursor:(v:number)=>void;active:number;title:string;focus:string;xLabel:string;measurement?:ComputedOutput;annotation?:{id:string;label:string;window:ResolvedTimingWindow;marker?:number};plotId?:string;axisUnit?:string;onPick?:(id:string)=>void;onRange?:(start:number,stop:number)=>void}){
 const ref=useRef<HTMLDivElement>(null),[width,setWidth]=useState(760);
 useEffect(()=>observeElementWidth(ref.current,setWidth),[]);
 const w=Math.max(300,Math.min(width,1200)),h=270,l=74,r=24,t=18,b=46;
 const svg=useRef<SVGSVGElement>(null),suppressClick=useRef(false);
 const [band,setBand]=useState<[number,number]|null>(null);
 const gesture=useRef<{kind:'zoom'|'pan';start:number;end:number;lo:number;hi:number}|null>(null);
 const live=useRef({domain,log,onRange});live.current={domain,log,onRange};
 const fraction=(clientX:number)=>{const box=svg.current!.getBoundingClientRect();return Math.max(0,Math.min(1,((clientX-box.left)/box.width*w-l)/(w-l-r)));};
 useEffect(()=>{const node=svg.current;if(!node)return;const wheel=(event:WheelEvent)=>{const current=live.current;if(!current.onRange||event.ctrlKey||event.metaKey)return;event.preventDefault();const box=node.getBoundingClientRect(),width=node.viewBox.baseVal.width;const x=Math.max(0,Math.min(1,((event.clientX-box.left)/box.width*width-74)/(width-98)));const tr=(v:number)=>current.log?Math.log10(v):v,iv=(v:number)=>current.log?10**v:v;const lo=tr(current.domain[0]),hi=tr(current.domain[1]),at=lo+x*(hi-lo),factor=Math.exp(Math.max(-.6,Math.min(.6,event.deltaY*(event.deltaMode===1?16:1)*.002)));current.onRange(iv(at+(lo-at)*factor),iv(at+(hi-at)*factor));};node.addEventListener('wheel',wheel,{passive:false});return()=>node.removeEventListener('wheel',wheel);},[]);
 function startGesture(event:ReactPointerEvent<SVGSVGElement>){if(!onRange||!(event.button===2||event.button===0&&(event.shiftKey||event.altKey)))return;event.preventDefault();const start=fraction(event.clientX);gesture.current={kind:event.altKey?'pan':'zoom',start,end:start,lo:log?Math.log10(domain[0]):domain[0],hi:log?Math.log10(domain[1]):domain[1]};suppressClick.current=event.button===0;event.currentTarget.setPointerCapture(event.pointerId);if(!event.altKey)setBand([start,start]);}
 function moveGesture(event:ReactPointerEvent<SVGSVGElement>){const drag=gesture.current;if(!drag)return;const end=fraction(event.clientX);drag.end=end;if(drag.kind==='zoom')setBand([drag.start,end]);else{const shift=(drag.start-end)*(drag.hi-drag.lo),iv=(v:number)=>log?10**v:v;onRange?.(iv(drag.lo+shift),iv(drag.hi+shift));}}
 function finishGesture(event:ReactPointerEvent<SVGSVGElement>){const drag=gesture.current;if(!drag)return;gesture.current=null;setBand(null);if(event.currentTarget.hasPointerCapture(event.pointerId))event.currentTarget.releasePointerCapture(event.pointerId);if(drag.kind==='zoom'&&Math.abs(drag.end-drag.start)>.006){const iv=(v:number)=>log?10**v:v;onRange?.(iv(drag.lo+Math.min(drag.start,drag.end)*(drag.hi-drag.lo)),iv(drag.lo+Math.max(drag.start,drag.end)*(drag.hi-drag.lo)));}}
 const transform=(x:number)=>log?Math.log10(x):x,lo=transform(domain[0]),hi=transform(domain[1]);
 const [start,stop]=domain;
 const visible=useMemo(()=>traces.map(trace=>{
  const points=waveWindowInterior(trace.points,start,stop);
  points.unshift({x:start,y:sampleAt(trace.points,start,log)});
  points.push({x:stop,y:sampleAt(trace.points,stop,log)});
  return {...trace,points};
 }),[traces,start,stop,log]);
 const bounds=useMemo(()=>{
  const selected=visible.filter(trace=>(trace.id===focus||trace.id.endsWith('-'+focus))&&trace.points.some(p=>p.y!==null));
  let ymin=Infinity,ymax=-Infinity;
  for(const trace of selected.length?selected:visible)for(const p of trace.points)if(p.y!==null){ymin=Math.min(ymin,p.y);ymax=Math.max(ymax,p.y);}
  const valid=Number.isFinite(ymin)&&Number.isFinite(ymax-ymin),padding=valid?(ymax-ymin)*.1||Math.max(Math.abs(ymax)*.1,1e-12):1;
  if(!valid){ymin=0;ymax=1;}
  return{valid,ymin:ymin-padding,ymax:ymax+padding};
 },[visible,focus]);
 const {valid,ymin,ymax}=bounds;
 const xx=(x:number)=>l+(transform(x)-lo)/(hi-lo)*(w-l-r),yy=(y:number)=>h-b-(y-ymin)/(ymax-ymin)*(h-t-b);
 // Cursor positions and selection overlays do not affect the SVG path geometry.
 const paths=useMemo(()=>valid?visible.map(trace=>{
  const points=displayWavePoints(trace.points);
  let move=true;
  const d=points.map(p=>{
   if(p.y===null){move=true;return '';}
   const part=`${move?'M':'L'}${xx(p.x).toFixed(2)},${yy(p.y).toFixed(2)}`;
   move=false;
   return part;
  }).join(' ');
  return {...trace,points,d};
 }):[],[visible,valid,w,lo,hi,log,ymin,ymax]);
 const inverse=(v:number)=>log?10**(lo+v*(hi-lo)):lo+v*(hi-lo);
 const titleId=useId();
 const window=annotation?.window??measurement?.window;
 const marker=annotation?.marker;
 const markerY=marker===undefined?null:sampleAt(traces[0]?.points??[],marker,log);
 const clipped=window&&[Math.max(window.start,domain[0]),Math.min(window.stop,domain[1])];
 const endSample=window&&measurement&&['last','endError'].includes(measurement.spec.measure)?sampleAt(measurement.points,window.stop):null;
 return <div className="wb-wave-plot plot-wrap" id={plotId??'wb-plot-'+unit} ref={ref}><div className="wb-wave-title"><strong>{title}</strong><span>{unit} · {log?'对数频率':'线性横轴'}</span></div>{window&&<p className="wb-window-legend"><i/>测量窗口 · {annotation?.label??measurement?.spec.label} · {fmt(window.start,axisUnit,6)} ～ {fmt(window.stop,axisUnit,6)}</p>}<svg ref={svg} onContextMenu={e=>{if(onRange)e.preventDefault();}} onPointerDown={startGesture} onPointerMove={moveGesture} onPointerUp={finishGesture} onPointerCancel={()=>{gesture.current=null;suppressClick.current=false;setBand(null);}} onClickCapture={e=>{if(suppressClick.current){suppressClick.current=false;e.preventDefault();e.stopPropagation();}}} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={title} tabIndex={0} onClick={e=>{const rect=e.currentTarget.getBoundingClientRect(),x=(e.clientX-rect.left)/rect.width*w;onCursor(inverse(Math.max(0,Math.min(1,(x-l)/(w-l-r)))));}} onKeyDown={e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();const fraction=(transform(cursors[active])-lo)/(hi-lo)+(e.key==='ArrowRight'?.01:-.01);onCursor(inverse(Math.max(0,Math.min(1,fraction))));}}}>
  <defs><clipPath id={titleId}><rect x={l} y={t} width={w-l-r} height={h-t-b}/></clipPath></defs>
  {Array.from({length:5},(_,i)=>{const f=i/4,x=l+f*(w-l-r),value=inverse(f);return <g key={i}><line className="grid-line" x1={x} x2={x} y1={t} y2={h-b}/><text x={x} y={h-b+20} textAnchor="middle">{fmt(value)}</text></g>;})}
  {Array.from({length:5},(_,i)=>{const value=ymin+(ymax-ymin)*i/4,y=yy(value);return <g key={i}><line className="grid-line" x1={l} x2={w-r} y1={y} y2={y}/><text x={l-10} y={y+4} textAnchor="end">{fmt(value)}</text></g>;})}
  {window&&clipped&&clipped[0]<clipped[1]&&<g clipPath={`url(#${titleId})`} className="wb-window-markers">
   <rect data-measure-window={annotation?.id??measurement?.spec.id} x={xx(clipped[0])} width={xx(clipped[1])-xx(clipped[0])} y={t} height={h-t-b}/>
   {[...new Set([window.start,window.stop])].filter(x=>x>=domain[0]&&x<=domain[1]).map(x=><line key={x} x1={xx(x)} x2={xx(x)} y1={t} y2={h-b}/>)}
   {[...new Set([window.edge,window.endEdge])].filter((x):x is number=>x!==undefined&&x>=domain[0]&&x<=domain[1]&&x!==window.start&&x!==window.stop).map(x=><line key={x} className="wb-window-trigger" x1={xx(x)} x2={xx(x)} y1={t} y2={h-b}/>)}
  </g>}
  <g clipPath={`url(#${titleId})`}>{paths.map(trace=><g key={trace.id}>
   <path data-wave-trace={trace.id} d={trace.d} fill="none" stroke={trace.color} strokeWidth={trace.dashed?1.6:2.1} strokeDasharray={trace.dash||(trace.dashed?'6 5':undefined)} vectorEffect="non-scaling-stroke" opacity={focus&&!(trace.id===focus||trace.id.endsWith('-'+focus))?.2:trace.dashed?.65:1}/>
   {onPick&&!trace.dashed&&<path d={trace.d} fill="none" stroke="transparent" strokeWidth={14} pointerEvents="stroke" cursor="crosshair" data-pick-trace={trace.id} onClick={e=>{e.stopPropagation();onPick(trace.id);}}/>}
  </g>)}</g>
  <g clipPath={`url(#${titleId})`}>{paths.filter(trace=>trace.points.length<=10).map(trace=><g key={trace.id} fill={trace.color}>{trace.points.filter(p=>p.y!==null).map((p,i)=><circle key={i} cx={xx(p.x)} cy={yy(p.y!)} r="3"/>)}</g>)}</g>
  {window&&endSample!==null&&window.stop>=domain[0]&&window.stop<=domain[1]&&endSample>=ymin&&endSample<=ymax&&<circle className="wb-window-end-sample" cx={xx(window.stop)} cy={yy(endSample)} r="4"><title>窗口终点 · {fmt(window.stop,'s',6)} · {fmt(endSample,unit)}</title></circle>}
  {marker!==undefined&&markerY!==null&&marker>=domain[0]&&marker<=domain[1]&&<circle data-calc-marker={marker} className="wb-window-end-sample" cx={xx(marker)} cy={yy(markerY)} r="5"><title>{fmt(marker,axisUnit,6)} · {fmt(markerY,unit,6)}</title></circle>}
  {cursors.map((cursor,i)=>cursor>=domain[0]&&cursor<=domain[1]?<g key={i} className="wb-cursor-marker"><line x1={xx(cursor)} x2={xx(cursor)} y1={t} y2={h-b} stroke={i===0?'#e8b66f':'#bdabf3'} strokeDasharray="4 4"/><text x={xx(cursor)+4} y={t+13} fill={i===0?'#e8b66f':'#bdabf3'}>{i===0?'A':'B'}</text></g>:null)}
  <text x={(l+w-r)/2} y={h-3} textAnchor="middle">{xLabel}</text><text transform={`translate(16 ${(t+h-b)/2}) rotate(-90)`} textAnchor="middle">{unit}</text>
 {band&&<rect className="wb-wave-zoom-band" x={l+Math.min(band[0],band[1])*(w-l-r)} y={t} width={Math.abs(band[1]-band[0])*(w-l-r)} height={h-t-b} fill="#72d8cb22" stroke="#72d8cb" strokeDasharray="4 3" pointerEvents="none"/>}</svg>{onRange&&<p className="rb-zoom-hint">滚轮缩放横轴 · 右键或 Shift 拖动框选 · Alt 拖动平移 · 点击移动 A/B 游标</p>}{!valid&&<p>当前窗口没有有效样本；请复位横轴或检查输出节点。</p>}</div>;
}
