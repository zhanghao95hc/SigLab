import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { formatMosValue as fmt } from '../schematicMos';
import { sampleAt, type ComputedOutput, type WavePoint } from '../workbenchWaveforms';
import type { ResolvedTimingWindow } from '../workbenchTiming';
import { displayWavePoints, waveWindowInterior, wavePath } from '../waveDisplay';
import { validAxis,zoomAxis } from '../waveTracks';
import { observeElementWidth } from '../observeElementWidth';
import type { PointerEvent as ReactPointerEvent } from 'react';
export type Trace={id:string;label:string;color:string;points:WavePoint[];dashed?:boolean;dash?:string};
const cursorColors=['#f2bd74','#cdb5ff','#77d7ff','#f29bd6'];
// Deep zoom must still show distinct labels. Use an explicit offset when
// the common digits would take up the entire tick gutter.
function axisLabels(values:number[],unit:string){
 const base=values[0];
 const span=values[values.length-1]-base;
 const relative=span>0&&Math.abs(base)>span*100;
 const labels=values.map(value=>fmt(relative?value-base:value,'',relative?3:4));
 return {labels,offset:relative?' · 相对 '+base+' '+unit:''};
}
export function WavePlot({traces,unit,domain,log,cursors,onCursor,active,title,focus,xLabel,measurement,annotation,plotId,axisUnit="s",onPick,onRange,yRange,onYRange,onFitX,compact}:{traces:Trace[];unit:string;domain:[number,number];log:boolean;cursors:readonly number[];yRange?:[number,number];onYRange?:(axis?:[number,number])=>void;onFitX?:()=>void;compact?:boolean;onCursor:(v:number)=>void;active:number;title:string;focus:string;xLabel:string;measurement?:ComputedOutput;annotation?:{id:string;label:string;window:ResolvedTimingWindow;marker?:number};plotId?:string;axisUnit?:string;onPick?:(id:string)=>void;onRange?:(start:number,stop:number)=>void}){
 const ref=useRef<HTMLDivElement>(null),[width,setWidth]=useState(760);
 useEffect(()=>observeElementWidth(ref.current,setWidth),[]);
 const w=Math.max(260,width),h=compact?202:282,l=74,r=24,t=28,b=43;
 const svg=useRef<SVGSVGElement>(null),suppressClick=useRef(false);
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
 const {valid}=bounds;
 const [ymin,ymax]=yRange??[bounds.ymin,bounds.ymax];
 type Box={x:number;y:number};
 const [band,setBand]=useState<{a:Box;b:Box}|null>(null);
 const gesture=useRef<{a:Box;pan:boolean;min:number;max:number;bottom:number;top:number}|null>(null);
 function fraction(x:number,y:number){
  const box=svg.current!.getBoundingClientRect();
  const clamp=(n:number)=>Math.max(0,Math.min(1,n));
  return {x:clamp(((x-box.left)/box.width*w-l)/(w-l-r)),y:clamp((h-b-(y-box.top)/box.height*h)/(h-b-t))};
 }
 const live=useRef<(event:WheelEvent)=>void>(()=>{});
 live.current=(event)=>{
  if(!onRange||event.ctrlKey||event.metaKey)return;
  event.preventDefault();
  const {x,y}=fraction(event.clientX,event.clientY);
  const factor=Math.exp(Math.max(-.6,Math.min(.6,(event.deltaY||event.deltaX)*(event.deltaMode===1?16:1)*.002)));
  if(onYRange&&(event.shiftKey||x===0))onYRange(zoomAxis([ymin,ymax],y,factor));
  else {
   const [a,b]=zoomAxis([lo,hi],x,factor);
   onRange(log?10**a:a,log?10**b:b);
  }
 };
 useEffect(()=>{
  const node=svg.current;if(!node)return;
  const wheel=(e:WheelEvent)=>live.current(e);
  node.addEventListener('wheel',wheel,{passive:false});
  return()=>node.removeEventListener('wheel',wheel);
 },[]);
 function startGesture(e:ReactPointerEvent<SVGSVGElement>){
  suppressClick.current=false;
  if(!onRange||!(e.button===2||e.button===0&&(e.shiftKey||e.altKey)))return;
  e.preventDefault();const a=fraction(e.clientX,e.clientY);
  gesture.current={a,pan:e.altKey,min:lo,max:hi,bottom:ymin,top:ymax};
  suppressClick.current=e.button===0;e.currentTarget.setPointerCapture(e.pointerId);
  if(!e.altKey)setBand({a,b:a});
 }
 function moveGesture(e:ReactPointerEvent<SVGSVGElement>){
  const g=gesture.current;if(!g)return;
  const b=fraction(e.clientX,e.clientY);
  if(!g.pan){setBand({a:g.a,b});return;}
  const dx=(g.a.x-b.x)*(g.max-g.min),dy=(g.a.y-b.y)*(g.top-g.bottom);
  const iv=(v:number)=>log?10**v:v;
  onRange?.(iv(g.min+dx),iv(g.max+dx));
  const shifted=[g.bottom+dy,g.top+dy];
  if(Math.abs(g.a.y-b.y)>.01&&validAxis(shifted))onYRange?.(shifted);
 }
 function finishGesture(e:ReactPointerEvent<SVGSVGElement>){
  const g=gesture.current;if(!g)return;
  gesture.current=null;setBand(null);
  if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);
  if(g.pan)return;
  const {x:bx,y:by}=fraction(e.clientX,e.clientY),a=g.a;
  if(Math.abs(bx-a.x)*(w-l-r)>5)onRange?.(inverse(Math.min(a.x,bx)),inverse(Math.max(a.x,bx)));
  const ys=[Math.min(a.y,by),Math.max(a.y,by)].map(f=>ymin+f*(ymax-ymin));
  if(Math.abs(by-a.y)*(h-t-b)>5&&validAxis(ys))onYRange?.(ys);
 }
 const xx=(x:number)=>l+(transform(x)-lo)/(hi-lo)*(w-l-r),yy=(y:number)=>h-b-(y-ymin)/(ymax-ymin)*(h-t-b);
 // Cursor positions and selection overlays do not affect the SVG path geometry.
 const paths=useMemo(()=>valid?visible.map(trace=>{
  const points=displayWavePoints(trace.points);
  const d=wavePath(points,xx,yy);
  return {...trace,points,d};
 }):[],[visible,valid,w,h,lo,hi,log,ymin,ymax]);
 const inverse=(v:number)=>v<=0?start:v>=1?stop:log?10**(lo+v*(hi-lo)):lo+v*(hi-lo);
 const divisions=w<420?2:4;
 const xTicks=axisLabels(Array.from({length:divisions+1},(_,i)=>inverse(i/divisions)),axisUnit);
 const yTicks=axisLabels(Array.from({length:5},(_,i)=>ymin+(ymax-ymin)*(i/4)),unit);
 const titleId=useId();
 const window=annotation?.window??measurement?.window;
 const marker=annotation?.marker;
 const markerY=marker===undefined?null:sampleAt((traces.find(tr=>tr.id===focus)??traces[0])?.points??[],marker,log);
 const clipped=window&&[Math.max(window.start,domain[0]),Math.min(window.stop,domain[1])];
 const endSample=window&&measurement&&['last','endError'].includes(measurement.spec.measure)?sampleAt(measurement.points,window.stop):null;
 return <div className="wb-wave-plot plot-wrap" data-y-min={ymin} data-y-max={ymax} id={plotId??'wb-plot-'+unit} ref={ref}><div className="wb-wave-title"><strong>{title}</strong><span>{unit} · {log?'对数频率':'线性横轴'}</span></div>{window&&<p className="wb-window-legend"><i/>测量窗口 · {annotation?.label??measurement?.spec.label} · {fmt(window.start,axisUnit,6)} ～ {fmt(window.stop,axisUnit,6)}</p>}<svg ref={svg} onContextMenu={e=>{if(onRange)e.preventDefault();}} onPointerDown={startGesture} onPointerMove={moveGesture} onPointerUp={finishGesture} onPointerCancel={()=>{gesture.current=null;suppressClick.current=false;setBand(null);}} onClickCapture={e=>{if(suppressClick.current){suppressClick.current=false;e.preventDefault();e.stopPropagation();}}} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={title} tabIndex={0} onClick={e=>{const rect=e.currentTarget.getBoundingClientRect(),x=(e.clientX-rect.left)/rect.width*w;onCursor(inverse(Math.max(0,Math.min(1,(x-l)/(w-l-r)))));}} onKeyDown={e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();const fraction=(transform(cursors[active])-lo)/(hi-lo)+(e.key==='ArrowRight'?.01:-.01);onCursor(inverse(Math.max(0,Math.min(1,fraction))));}}}>
  {onFitX&&<rect data-axis="x" x={l} y={h-b} width={w-l-r} height={b} fill="transparent" cursor="ew-resize" onClick={e=>e.stopPropagation()} onDoubleClick={onFitX}><title>双击复位全部轨道横轴</title></rect>}
  {onYRange&&<rect data-axis="y" x={0} y={t} width={l} height={h-b-t} fill="transparent" cursor="ns-resize" onClick={e=>e.stopPropagation()} onDoubleClick={()=>onYRange()}><title>滚轮调整纵轴，双击自动适配</title></rect>}
  <defs><clipPath id={titleId}><rect x={l} y={t} width={w-l-r} height={h-t-b}/></clipPath></defs>
  <text className="wave-unit" x={l-10} y={14} textAnchor="end">{unit}</text>
  {yTicks.offset&&<text x={l} y={14}>{yTicks.offset.slice(3)}</text>}
  {xTicks.labels.map((label,i)=>{
   const x=l+(i/divisions)*(w-l-r);
   return <g key={i}><line className="grid-line" x1={x} x2={x} y1={t} y2={h-b}/>
    <text x={x} y={h-b+20} textAnchor={i===divisions&&label.length>5?'end':'middle'}>{label}</text></g>;
  })}
  {yTicks.labels.map((label,i)=>{
   const y=h-b-(h-b-t)*i/4;
   return <g key={i}><line className="grid-line" x1={l} x2={w-r} y1={y} y2={y}/>
    <text x={l-10} y={y+4} textAnchor="end" textLength={label.length>8?62:undefined} lengthAdjust="spacingAndGlyphs">{label}</text></g>;
  })}
  {window&&clipped&&clipped[0]<clipped[1]&&<g clipPath={`url(#${titleId})`} className="wb-window-markers">
   <rect data-measure-window={annotation?.id??measurement?.spec.id} x={xx(clipped[0])} width={xx(clipped[1])-xx(clipped[0])} y={t} height={h-t-b}/>
   {[...new Set([window.start,window.stop])].filter(x=>x>=domain[0]&&x<=domain[1]).map(x=><line key={x} x1={xx(x)} x2={xx(x)} y1={t} y2={h-b}/>)}
   {[...new Set([window.edge,window.endEdge])].filter((x):x is number=>x!==undefined&&x>=domain[0]&&x<=domain[1]&&x!==window.start&&x!==window.stop).map(x=><line key={x} className="wb-window-trigger" x1={xx(x)} x2={xx(x)} y1={t} y2={h-b}/>)}
  </g>}
  <g clipPath={`url(#${titleId})`}>{paths.map(trace=><g key={trace.id}>
   <path data-wave-trace={trace.id} d={trace.d} fill="none" strokeLinecap="round" stroke={trace.color} strokeWidth={trace.dashed?1.6:2.1} strokeDasharray={trace.dash||(trace.dashed?'6 5':undefined)} vectorEffect="non-scaling-stroke" opacity={focus&&!(trace.id===focus||trace.id.endsWith('-'+focus))?.2:trace.dashed?.65:1}/>
   {onPick&&!trace.dashed&&<path d={trace.d} fill="none" strokeLinecap="round" stroke="transparent" strokeWidth={14} pointerEvents="stroke" cursor="crosshair" data-pick-trace={trace.id} onClick={e=>{e.stopPropagation();onPick(trace.id);}}/>}
  </g>)}</g>
  <g clipPath={`url(#${titleId})`}>{paths.filter(trace=>trace.points.length<=10).map(trace=><g key={trace.id} fill={trace.color}>{trace.points.filter(p=>p.y!==null).map((p,i)=><circle key={i} cx={xx(p.x)} cy={yy(p.y!)} r="3"/>)}</g>)}</g>
  {window&&endSample!==null&&window.stop>=domain[0]&&window.stop<=domain[1]&&endSample>=ymin&&endSample<=ymax&&<circle className="wb-window-end-sample" cx={xx(window.stop)} cy={yy(endSample)} r="4"><title>窗口终点 · {fmt(window.stop,'s',6)} · {fmt(endSample,unit)}</title></circle>}
  {marker!==undefined&&markerY!==null&&marker>=domain[0]&&marker<=domain[1]&&<circle data-calc-marker={marker} className="wb-window-end-sample" cx={xx(marker)} cy={yy(markerY)} r="5"><title>{fmt(marker,axisUnit,6)} · {fmt(markerY,unit,6)}</title></circle>}
  {cursors.map((cursor,i)=>{
   if(cursor<start||cursor>stop)return null;
   const x=xx(cursor),color=cursorColors[i],selected=i===active;
   const coincident=cursors.slice(0,i).filter(other=>Math.abs(xx(other)-x)<14).length;
   return <g key={i} className="wb-cursor-marker" data-active={selected} pointerEvents="none">
    <line x1={x} x2={x} y1={t} y2={h-b} stroke={color} strokeWidth={selected?1.5:1} strokeDasharray="4 4"/>
    <text x={x+4} y={t+13+coincident*14} style={{fill:color,fontWeight:selected?700:400}}>{'ABCD'[i]}</text>
    {traces.map(trace=>{
     if(trace.dashed||focus&&trace.id!==focus)return null;
     const y=sampleAt(trace.points,cursor,log);
     if(y===null||y<ymin||y>ymax)return null;
     return <circle key={trace.id} data-intersection={trace.id} cx={x} cy={yy(y)} r={selected?4:3}
      fill={trace.color} stroke={color} strokeWidth={1.5}/>;
    })}
   </g>;
  })}
  <text x={w/2} y={h-3} textAnchor="middle">{xLabel}{xTicks.offset}</text>
 {band&&<rect className="wb-wave-zoom-band" x={l+Math.min(band.a.x,band.b.x)*(w-l-r)} y={t+(1-Math.max(band.a.y,band.b.y))*(h-t-b)} width={Math.max(1,Math.abs(band.b.x-band.a.x)*(w-l-r))} height={Math.max(1,Math.abs(band.b.y-band.a.y)*(h-t-b))} fill="#72d8cb22" stroke="#72d8cb" strokeDasharray="4 3" pointerEvents="none"/>}</svg>{onRange&&!onYRange&&<p className="rb-zoom-hint">滚轮缩放横轴 · 右键或 Shift 拖动框选 · Alt 拖动平移 · 点击移动 A/B 游标</p>}{!valid&&<p>当前窗口没有有效样本；请复位横轴或检查输出节点。</p>}</div>;
}
