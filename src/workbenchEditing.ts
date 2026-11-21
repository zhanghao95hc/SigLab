import { symbolSize, validLabelName } from './schematic.ts';
import type { Device, Position, Schematic } from './schematic.ts';

export type Bounds={left:number;right:number;top:number;bottom:number};
export function deviceBounds(d:Device):Bounds{
 const size=d.kind==='X'?symbolSize(d):{width:90,height:d.kind==='J'?30:88};
 const w=d.rotation%180?size.height:size.width,h=d.rotation%180?size.width:size.height;
 return{left:d.x-w/2,right:d.x+w/2,top:d.y-h/2,bottom:d.y+h/2};
}
export function selectionBounds(graph:Schematic,ids:string[]):Bounds|null{
 const list=graph.devices.filter(d=>ids.includes(d.id)).map(deviceBounds);if(!list.length)return null;
 return{left:Math.min(...list.map(b=>b.left)),right:Math.max(...list.map(b=>b.right)),top:Math.min(...list.map(b=>b.top)),bottom:Math.max(...list.map(b=>b.bottom))};
}
export function boxSelection(graph:Schematic,a:Position,b:Position){
 const l=Math.min(a.x,b.x),r=Math.max(a.x,b.x),t=Math.min(a.y,b.y),bottom=Math.max(a.y,b.y);
 return graph.devices.filter(d=>{const q=deviceBounds(d);return q.left>=l&&q.right<=r&&q.top>=t&&q.bottom<=bottom;}).map(d=>d.id);
}
function checkCoordinates(graph:Schematic){
 if(graph.devices.some(d=>Math.abs(d.x)>9900||Math.abs(d.y)>9900)||graph.wires.some(w=>w.points?.some(p=>Math.abs(p.x)>10000||Math.abs(p.y)>10000))||graph.labels?.some(l=>Math.abs(l.dx)>9900||Math.abs(l.dy)>9900))throw Error('操作将超出图纸坐标范围');
 return graph;
}
export function transformSelection(graph:Schematic,ids:string[],operation:'move'|'mirror'|'rotate',delta:Position={x:0,y:0}):Schematic{
 const selected=new Set(ids),bounds=selectionBounds(graph,ids);if(!bounds)return graph;
 // Use the 20-unit grid for the group origin so rotated pins remain on grid.
 const cx=Math.round((bounds.left+bounds.right)/40)*20,cy=Math.round((bounds.top+bounds.bottom)/40)*20;
 const point=(p:Position):Position=>operation==='move'?{x:p.x+delta.x,y:p.y+delta.y}:operation==='mirror'?{x:2*cx-p.x,y:p.y}:{x:cx-(p.y-cy),y:cy+(p.x-cx)};
 const devices=graph.devices.map(d=>!selected.has(d.id)?d:{...d,...point(d),...(operation==='mirror'?{rotation:(360-d.rotation)%360,mirror:!d.mirror}:operation==='rotate'?{rotation:(d.rotation+90)%360}:{})});
 const internal=new Set(graph.wires.filter(w=>selected.has(w.a.device)&&selected.has(w.b.device)).map(w=>w.id));
 const wires=graph.wires.map(w=>internal.has(w.id)?{...w,...(w.points?{points:w.points.map(point)}:{})}:operation!=='move'&&(selected.has(w.a.device)||selected.has(w.b.device))?{...w,points:undefined}:w);
 const labels=graph.labels?.map(l=>{if(!(l.wire?internal.has(l.wire):selected.has(l.anchor.device)))return l;return operation==='move'?l:operation==='mirror'?{...l,dx:-l.dx}:{...l,dx:-l.dy,dy:l.dx};});
 return checkCoordinates({...graph,devices,wires,labels});
}
export function deleteSelection(graph:Schematic,ids:string[]):Schematic{
 const set=new Set(ids),wires=graph.wires.filter(w=>!set.has(w.a.device)&&!set.has(w.b.device)),wireIds=new Set(wires.map(w=>w.id));
 return{...graph,devices:graph.devices.filter(d=>!set.has(d.id)),wires,labels:graph.labels?.filter(l=>!set.has(l.anchor.device)&&(!l.wire||wireIds.has(l.wire)))};
}
export function copySelection(graph:Schematic,ids:string[],offset:Position={x:60,y:60}){
 const set=new Set(ids),source=graph.devices.filter(d=>set.has(d.id));if(!source.length)throw Error('请先选择器件');
 const existing=new Set(graph.devices.map(d=>d.id.toLowerCase())),mapping=new Map<string,string>();
 const devices=source.map(d=>{const prefix=d.kind==='NMOS'?'MN':d.kind==='PMOS'?'MP':d.kind==='GND'?'G':d.kind;let i=1;while(existing.has((prefix+i).toLowerCase()))i++;const id=prefix+i;existing.add(id.toLowerCase());mapping.set(d.id,id);return{...structuredClone(d),id,x:d.x+offset.x,y:d.y+offset.y};});
 const usedWires=new Set(graph.wires.map(w=>w.id)),wireMapping=new Map<string,string>();let wi=1;
 const wires=graph.wires.filter(w=>set.has(w.a.device)&&set.has(w.b.device)).map(w=>{while(usedWires.has('copy_w'+wi))wi++;const id='copy_w'+wi++;usedWires.add(id);wireMapping.set(w.id,id);return{...w,id,a:{...w.a,device:mapping.get(w.a.device)!},b:{...w.b,device:mapping.get(w.b.device)!},...(w.points?{points:w.points.map(p=>({x:p.x+offset.x,y:p.y+offset.y}))}:{})};});
 const names=new Set(graph.labels?.map(l=>l.name.toLowerCase())||[]),renamed=new Map<string,string>(),labelIds=new Set(graph.labels?.map(l=>l.id)||[]);let li=1;
 const labels=(graph.labels||[]).filter(l=>set.has(l.anchor.device)&&(!l.wire||wireMapping.has(l.wire))).map(l=>{
  let name=l.name;const key=name.toLowerCase();if(!['0','gnd'].includes(key)){if(!renamed.has(key)){let i=1,candidate='';do{const suffix='_copy'+i++;candidate=name.slice(0,24-suffix.length)+suffix;}while(names.has(candidate.toLowerCase()));if(!validLabelName(candidate))throw Error('复制 Label 名称无效');renamed.set(key,candidate);names.add(candidate.toLowerCase());}name=renamed.get(key)!;}
  while(labelIds.has('copy_l'+li))li++;const id='copy_l'+li++;labelIds.add(id);return{...l,id,name,anchor:{...l.anchor,device:mapping.get(l.anchor.device)!},...(l.wire?{wire:wireMapping.get(l.wire)!}:{})};
 });
 if(graph.devices.length+devices.length>80||graph.wires.length+wires.length>240||(graph.labels?.length||0)+labels.length>160)throw Error('复制后将超出 80 器件、240 连线或 160 Label 限制');
 const next=checkCoordinates({...graph,devices:[...graph.devices,...devices],wires:[...graph.wires,...wires],labels:[...graph.labels||[],...labels]});
 return{graph:next,ids:devices.map(d=>d.id),renamed:[...renamed.entries()]};
}
