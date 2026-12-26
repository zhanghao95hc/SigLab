import { createContext,useLayoutEffect,useRef,useState,type PointerEvent,type ReactNode } from 'react';
import { Focus,Maximize,Minus,Plus } from 'lucide-react';
import '../guide-canvas.css';

export const DiagramDetail=createContext<{target:HTMLElement|null;level:number;related:string[];zone:string}|null>(null);
const tiers=['拓扑','器件','尺寸','工作点'];
const generalTiers=['全图','局部','细节','精读'];
const factors=[1,1.45,2,3];
const biasGroups=[
 ['M1','M2','MT'],['MPBL','M1','MPCL'],['MPBL','M1','MNSL'],
 ['MPCL','MNCL','MNSL','MPBL'],['MPCL','MPCR','MNCL','MNCR','MT']
];
function emphasis(guide:string,step:number){
 if(guide==='bias-generation')return ['MGEN','MMAIN'];
 if(guide==='bias-design')return biasGroups[step]??[];
 if(guide==='cmfb-design')return step<2?['MPCL','MPCR','MNCL','MNCR']:['MNSL','MNSR'];
 return [];
}
type Area={x:number;y:number;width:number;height:number};
const original=new WeakMap<SVGSVGElement,Area>();
const clamp=(n:number,min:number,max:number)=>Math.min(max,Math.max(min,n));

export function GuideCanvas({guide,step,children}:{guide:string;step:number;children:ReactNode}){
 const root=useRef<HTMLDivElement>(null);
 const [devices,setDevices]=useState(false);
 const [target,setTarget]=useState<HTMLDivElement|null>(null);
 const [level,setLevel]=useState(0);
 const [center,setCenter]=useState({x:.5,y:.5});
 const drag=useRef<{id:number;x:number;y:number;center:typeof center}|null>(null);
 const scale=factors[level],edge=.5/scale;
 const drawing=()=>root.current?.querySelector<SVGSVGElement>('svg[viewBox]:not(.lucide)');
 const zone=guide==='cmfb-design'?'feedback':guide==='bias-design'?['pair','kcl','size','bias','swing'][step]??'':'';
 const related=emphasis(guide,step);
 useLayoutEffect(()=>{
  const svg=drawing();if(!svg)return;
  setDevices(!!svg.querySelector('.mos-device'));
  const v=svg.viewBox.baseVal;
  if(!v.width||!v.height)return;
  if(!original.has(svg))original.set(svg,{x:v.x,y:v.y,width:v.width,height:v.height});
  const {x,y,width,height}=original.get(svg)!;
  svg.setAttribute('viewBox',[x+width*(clamp(center.x,edge,1-edge)-edge),y+height*(clamp(center.y,edge,1-edge)-edge),width/scale,height/scale].join(' '));
  svg.setAttribute('data-zoomable','true');
 },[center,scale,edge,children]);
 function focus(next:number){
  setLevel(next);
  const svg=drawing(),box=svg&&original.get(svg);
  if(!svg||!box||!next){setCenter({x:.5,y:.5});return;}
  const selected=svg.querySelector<SVGGraphicsElement>('.mos-device.selected, g[aria-pressed=true], .principle-selected');
  if(selected){
   const rect=selected.getBBox();
   setCenter({x:(rect.x+rect.width/2-box.x)/box.width,y:(rect.y+rect.height/2-box.y)/box.height});
  }else setCenter({x:.5,y:.5});
 }
 function begin(e:PointerEvent<HTMLDivElement>){
  if(!level||e.button!==0||!(e.target as Element).closest('svg[data-zoomable]')||(e.target as Element).closest('[role=button]'))return;
  const svg=drawing();if(!svg)return;
  drag.current={id:e.pointerId,x:e.clientX,y:e.clientY,center:{x:clamp(center.x,edge,1-edge),y:clamp(center.y,edge,1-edge)}};
  e.currentTarget.setPointerCapture(e.pointerId);
 }
 function pan(e:PointerEvent<HTMLDivElement>){
  const d=drag.current,box=drawing()?.getBoundingClientRect();if(!d||d.id!==e.pointerId||!box)return;
  setCenter({x:clamp(d.center.x-(e.clientX-d.x)/(scale*box.width),edge,1-edge),y:clamp(d.center.y-(e.clientY-d.y)/(scale*box.height),edge,1-edge)});
 }
 return <div className="guide-canvas" data-level={level} data-zone={zone}>
  <div className="diagram-controls" role="group" aria-label="电路读图比例">
   <button aria-label="缩小原理图" disabled={!level} onClick={()=>focus(level-1)}><Minus size={14}/></button>
   <output>{Math.round(scale*100)}% · {(devices?tiers:generalTiers)[level]}</output>
   <button aria-label="放大一级" disabled={level===3} onClick={()=>focus(level+1)}><Plus size={14}/></button>
   <button onClick={()=>focus(0)}><Maximize size={14}/>全图</button>
   <button onClick={()=>focus(Math.max(2,level))}><Focus size={14}/>{devices?'定位器件':'局部放大'}</button>
   <span>{level?'拖动空白处平移':devices?'点击器件查看详情':'放大后可拖动平移'}</span>
  </div>
  <div ref={setTarget} className="diagram-reading"/>
  <div ref={root} onPointerDown={begin} onPointerMove={pan} onLostPointerCapture={()=>{drag.current=null;}}>
   <DiagramDetail.Provider value={{target,level,related,zone}}>{children}</DiagramDetail.Provider>
  </div>
 </div>;
}
