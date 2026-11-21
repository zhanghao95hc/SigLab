import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { formatMosValue as fmt } from '../schematicMos';
import { sampleAt, type ComputedOutput, type WavePoint } from '../workbenchWaveforms';
import type { ResolvedTimingWindow } from '../workbenchTiming';
export type Trace={id:string;label:string;color:string;points:WavePoint[];dashed?:boolean;dash?:string};
function drawingPoints(points:WavePoint[]){
 if(points.length<=1800)return points;
 const chosen=new Set<number>([0,points.length-1]),step=Math.ceil(points.length/600);
 for(let i=0;i<points.length;i+=step){let min=i,max=i;for(let j=i;j<Math.min(points.length,i+step);j++){if(points[j].y===null){chosen.add(j);continue;}if(points[min].y===null||points[j].y!<points[min].y!)min=j;if(points[max].y===null||points[j].y!>points[max].y!)max=j;}chosen.add(i);chosen.add(min);chosen.add(max);chosen.add(Math.min(points.length-1,i+step-1));}
 return [...chosen].sort((a,b)=>a-b).map(i=>points[i]);
}
export function WavePlot({traces,unit,domain,log,cursors,onCursor,active,title,focus,xLabel,measurement,annotation,plotId,axisUnit="s",onPick}:{traces:Trace[];unit:string;domain:[number,number];log:boolean;cursors:[number,number];onCursor:(v:number)=>void;active:number;title:string;focus:string;xLabel:string;measurement?:ComputedOutput;annotation?:{id:string;label:string;window:ResolvedTimingWindow;marker?:number};plotId?:string;axisUnit?:string;onPick?:(id:string)=>void}){
 const ref=useRef<HTMLDivElement>(null),[width,setWidth]=useState(760);
 useEffect(()=>{const observer=new ResizeObserver(es=>setWidth(es[0].contentRect.width));if(ref.current)observer.observe(ref.current);return()=>observer.disconnect();},[]);
 const w=Math.max(300,Math.min(width,1200)),h=270,l=74,r=24,t=18,b=46;
 const transform=(x:number)=>log?Math.log10(x):x,lo=transform(domain[0]),hi=transform(domain[1]);
 const visible=useMemo(()=>traces.map(trace=>{
  const inner=trace.points.filter(p=>p.x>domain[0]&&p.x<domain[1]);
  const boundaries=domain.map(x=>({x,y:sampleAt(trace.points,x,log)}));
  const descending=trace.points[0]?.x>trace.points.at(-1)!.x;
  const points=[boundaries[0],...(descending?inner.reverse():inner),boundaries[1]];
  return {...trace,points};
 }),[traces,domain,log]);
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
 const paths=useMemo(()=>valid?visible.map(v=>({...v,points:drawingPoints(v.points)})):[],[visible,valid]);
 const inverse=(v:number)=>log?10**(lo+v*(hi-lo)):lo+v*(hi-lo);
 const titleId=useId();
 const window=annotation?.window??measurement?.window;
 const marker=annotation?.marker;
 const markerY=marker===undefined?null:sampleAt(traces[0]?.points??[],marker,log);
 const clipped=window&&[Math.max(window.start,domain[0]),Math.min(window.stop,domain[1])];
 const endSample=window&&measurement&&['last','endError'].includes(measurement.spec.measure)?sampleAt(measurement.points,window.stop):null;
 return <div className="wb-wave-plot plot-wrap" id={plotId??'wb-plot-'+unit} ref={ref}><div className="wb-wave-title"><strong>{title}</strong><span>{unit} · {log?'对数频率':'线性横轴'}</span></div>{window&&<p className="wb-window-legend"><i/>测量窗口 · {annotation?.label??measurement?.spec.label} · {fmt(window.start,axisUnit,6)} ～ {fmt(window.stop,axisUnit,6)}</p>}<svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={title} tabIndex={0} onClick={e=>{const rect=e.currentTarget.getBoundingClientRect(),x=(e.clientX-rect.left)/rect.width*w;onCursor(inverse(Math.max(0,Math.min(1,(x-l)/(w-l-r)))));}} onKeyDown={e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();const fraction=(transform(cursors[active])-lo)/(hi-lo)+(e.key==='ArrowRight'?.01:-.01);onCursor(inverse(Math.max(0,Math.min(1,fraction))));}}}>
  <defs><clipPath id={titleId}><rect x={l} y={t} width={w-l-r} height={h-t-b}/></clipPath></defs>
  {Array.from({length:5},(_,i)=>{const f=i/4,x=l+f*(w-l-r),value=inverse(f);return <g key={i}><line className="grid-line" x1={x} x2={x} y1={t} y2={h-b}/><text x={x} y={h-b+20} textAnchor="middle">{fmt(value)}</text></g>;})}
  {Array.from({length:5},(_,i)=>{const value=ymin+(ymax-ymin)*i/4,y=yy(value);return <g key={i}><line className="grid-line" x1={l} x2={w-r} y1={y} y2={y}/><text x={l-10} y={y+4} textAnchor="end">{fmt(value)}</text></g>;})}
  {window&&clipped&&clipped[0]<clipped[1]&&<g clipPath={`url(#${titleId})`} className="wb-window-markers">
   <rect data-measure-window={annotation?.id??measurement?.spec.id} x={xx(clipped[0])} width={xx(clipped[1])-xx(clipped[0])} y={t} height={h-t-b}/>
   {[...new Set([window.start,window.stop])].filter(x=>x>=domain[0]&&x<=domain[1]).map(x=><line key={x} x1={xx(x)} x2={xx(x)} y1={t} y2={h-b}/>)}
   {[...new Set([window.edge,window.endEdge])].filter((x):x is number=>x!==undefined&&x>=domain[0]&&x<=domain[1]&&x!==window.start&&x!==window.stop).map(x=><line key={x} className="wb-window-trigger" x1={xx(x)} x2={xx(x)} y1={t} y2={h-b}/>)}
  </g>}
  <g clipPath={`url(#${titleId})`}>{paths.map(trace=>{let move=true;const d=trace.points.map(p=>{if(p.y===null){move=true;return '';}const part=`${move?'M':'L'}${xx(p.x).toFixed(2)},${yy(p.y).toFixed(2)}`;move=false;return part;}).join(' ');return <g key={trace.id}><path data-wave-trace={trace.id} d={d} fill="none" stroke={trace.color} strokeWidth={trace.dashed?1.6:2.1} strokeDasharray={trace.dash||(trace.dashed?'6 5':undefined)} vectorEffect="non-scaling-stroke" opacity={focus&&!(trace.id===focus||trace.id.endsWith('-'+focus))?.2:trace.dashed?.65:1}/>{onPick&&!trace.dashed&&<path d={d} fill="none" stroke="transparent" strokeWidth={14} pointerEvents="stroke" cursor="crosshair" data-pick-trace={trace.id} onClick={e=>{e.stopPropagation();onPick(trace.id);}}/>}</g>;})}</g>
  <g clipPath={`url(#${titleId})`}>{paths.filter(trace=>trace.points.length<=10).map(trace=><g key={trace.id} fill={trace.color}>{trace.points.filter(p=>p.y!==null).map((p,i)=><circle key={i} cx={xx(p.x)} cy={yy(p.y!)} r="3"/>)}</g>)}</g>
  {window&&endSample!==null&&window.stop>=domain[0]&&window.stop<=domain[1]&&endSample>=ymin&&endSample<=ymax&&<circle className="wb-window-end-sample" cx={xx(window.stop)} cy={yy(endSample)} r="4"><title>窗口终点 · {fmt(window.stop,'s',6)} · {fmt(endSample,unit)}</title></circle>}
  {marker!==undefined&&markerY!==null&&marker>=domain[0]&&marker<=domain[1]&&<circle data-calc-marker={marker} className="wb-window-end-sample" cx={xx(marker)} cy={yy(markerY)} r="5"><title>{fmt(marker,axisUnit,6)} · {fmt(markerY,unit,6)}</title></circle>}
  {cursors.map((cursor,i)=>cursor>=domain[0]&&cursor<=domain[1]?<g key={i} className="wb-cursor-marker"><line x1={xx(cursor)} x2={xx(cursor)} y1={t} y2={h-b} stroke={i===0?'#e8b66f':'#bdabf3'} strokeDasharray="4 4"/><text x={xx(cursor)+4} y={t+13} fill={i===0?'#e8b66f':'#bdabf3'}>{i===0?'A':'B'}</text></g>:null)}
  <text x={(l+w-r)/2} y={h-3} textAnchor="middle">{xLabel}</text><text transform={`translate(16 ${(t+h-b)/2}) rotate(-90)`} textAnchor="middle">{unit}</text>
 </svg>{!valid&&<p>当前窗口没有有效样本；请复位横轴或检查输出节点。</p>}</div>;
}
