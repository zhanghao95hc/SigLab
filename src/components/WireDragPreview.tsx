import type { CircuitBody, Position } from '../schematic';
import { pinKey } from '../schematic';
import { routePath, wireRoute } from '../schematicGeometry';

type Positions = Map<string,Position>;
export function WireDragPreview({original,draft,before,after}:{
 original:CircuitBody;draft:CircuitBody;before:Positions;after:Positions;
}){
 const ends=new Map<string,number>(),junctions=new Set(original.devices.filter(d=>d.kind==='J').map(d=>d.id+':p'));
 for(const wire of original.wires)for(const pin of [wire.a,wire.b]){
  const key=pinKey(pin);ends.set(key,(ends.get(key)??0)+1);
 }
 const branches=new Set([...ends].filter(([key,count])=>count>=(junctions.has(key)?3:2)).map(([key])=>key));
 const originals=new Map(original.wires.map(w=>[w.id,w]));
 const affected=new Set<string>(),anchors=new Set<string>();
 const changed=draft.wires.flatMap(w=>{
  const old=originals.get(w.id);
  if(!old)return [];
  const keys=[pinKey(w.a),pinKey(w.b)];
  if(old===w&&keys.every(key=>before.get(key)?.x===after.get(key)?.x&&before.get(key)?.y===after.get(key)?.y))return [];
  const previous=routePath(wireRoute(old,before)),points=wireRoute(w,after),next=routePath(points);
  if(previous===next)return [];
  keys.forEach(key=>anchors.add(key));affected.add(w.id);
  return [{id:w.id,previous,next,points}];
 });
 if(!changed.length)return null;
 return <g className="sch-drag-preview" aria-label="布线拖动预览" pointerEvents="none">
  {draft.wires.filter(w=>!affected.has(w.id)&&[w.a,w.b].some(t=>anchors.has(pinKey(t))&&branches.has(pinKey(t)))).map(w=>
   <path key={w.id} className="sch-branch-arm" data-preview-arm={w.id} d={routePath(wireRoute(w,after))}/>)}
  {changed.map(({id,previous,next,points})=><g key={id} data-preview-wire={id}>
   <path className="sch-route-before" d={previous}/><path className="sch-route-after" d={next}/>
   {points.slice(1,-1).map((p,i)=>{
    const a=points[i],b=points[i+2];
    return a.x!==b.x&&a.y!==b.y&&<rect key={i} data-preview-bend="" x={p.x-3} y={p.y-3} width="6" height="6"/>;
   })}
  </g>)}
  {[...anchors].map(key=>{
   const p=after.get(key)!,old=before.get(key)!,branch=branches.has(key),moved=p.x!==old.x||p.y!==old.y;
   return <g key={key} data-preview-pin={key} data-moved={moved}>
    {moved&&<circle className="sch-former-pin" cx={old.x} cy={old.y} r="5"/>}
    <circle className={branch?'sch-branch-ring':'sch-end-ring'} cx={p.x} cy={p.y} r={branch?9:5}/>
    {branch&&<circle className="sch-end-ring" cx={p.x} cy={p.y} r="3"/>}
   </g>;
  })}
 </g>;
}
