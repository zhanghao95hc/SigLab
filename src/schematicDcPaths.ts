import { circuitConnections, localPins, pinKey } from './schematic.ts';
import type { CircuitBody, Schematic, Terminal } from './schematic.ts';

export type DcPathKind = 'floating-gate' | 'capacitive-only' | 'no-dc-path' | 'conditional';
export type DcFinding = {kind:DcPathKind; node:string; anchors:Terminal[]; gates:string[]; needsSwitchOrBias:boolean};
type Link = {to:string; kind:'dc'|'capacitor'|'controlled'};

export const dcTitles:Record<DcPathKind,string> = {
 'floating-gate':'浮空 MOS 栅极', 'capacitive-only':'仅经电容到参考端',
 'no-dc-path':'无直流参考通路', 'conditional':'通路取决于偏置或开关状态',
};

// Analyse visible nets, expanding each symbol with the same local ground/port binding as the netlist.
export function checkDcPaths(graph:Schematic, pinNodes:Record<string,string>, external:Terminal[]=[]):DcFinding[] {
 if(!Object.keys(pinNodes).length)return [];
 const links = new Map<string,Link[]>(), gates = new Map<string,string[]>();
 const defs = new Map(graph.definitions?.map(def=>[def.id,def]));
 const maps = new Map<string,Record<string,string>>();
 const reference = new Set<string>(['0', ...external.map(p=>pinNodes[pinKey(p)]).filter(Boolean)]);
 function connect(a:string,b:string,kind:Link['kind']) {
  if(a===b)return;
  for(const [from,to] of [[a,b],[b,a]]){
   const row=links.get(from)??[];
   row.push({to,kind}); links.set(from,row);
  }
 }
 function visit(body:CircuitBody, pins:Record<string,string>, resolve:(name:string)=>string, prefix:string) {
  for(const d of body.devices){
   const node=(pin:string)=>resolve(pins[pinKey({device:d.id,pin})]);
   const path=prefix+d.id;
   switch(d.kind){
    case 'R': case 'V': case 'L': connect(node('p'),node('n'),'dc');break;
    case 'C': connect(node('p'),node('n'),'capacitor');break;
    case 'S': connect(node('p'),node('n'),'controlled');break;
    case 'NMOS': case 'PMOS': {
     const g=node('g'),list=gates.get(g)??[];
     list.push(path+':g');gates.set(g,list);
     connect(node('d'),node('s'),'controlled');
     // Body junctions and channel conduction both depend on bias.
     connect(node('b'),node('s'),'controlled');connect(node('b'),node('d'),'controlled');
     break;
    }
    case 'X': {
     const def=defs.get(d.cell!);
     if(!def)break;
     let local=maps.get(def.id);
     if(!local){
      local=circuitConnections(def,def.ports.map(p=>p.anchor)).pinNodes;
      maps.set(def.id,local);
     }
     const bindings=new Map(def.ports.map(p=>[local[pinKey(p.anchor)],node(p.name)]));
     visit(def,local,name=>bindings.get(name)??(name==='0'?'0':path+'/'+name),path+'/');
     break;
    }
   }
  }
 }
 visit(graph,pinNodes,name=>name,'');
 function reachable(allowCap:boolean,allowControlled:boolean) {
  const seen=new Set(reference), queue=[...reference];
  for(let i=0;i<queue.length;i++)for(const edge of links.get(queue[i])??[]){
   if(seen.has(edge.to)||(edge.kind==='capacitor'&&!allowCap)||(edge.kind==='controlled'&&!allowControlled))continue;
   seen.add(edge.to);queue.push(edge.to);
  }
  return seen;
 }
 const dc=reachable(false,false), possible=reachable(false,true), capacitive=reachable(true,false), mixed=reachable(true,true);
 const visible=new Map<string,Terminal[]>();
 for(const d of graph.devices)for(const {pin} of localPins(d)){
  const anchor={device:d.id,pin},net=pinNodes[pinKey(anchor)];
  if(!net||dc.has(net))continue;
  const group=visible.get(net)??[];
  group.push(anchor);visible.set(net,group);
 }
 return [...visible].map(([node,anchors])=>{
  const mosGates=gates.get(node)??[];
  const kind=possible.has(node)?'conditional':mixed.has(node)?'capacitive-only':mosGates.length?'floating-gate':'no-dc-path';
  // Locate the gate (or the symbol port bound to it) before other pins on the same visible net.
  const rank=(p:Terminal)=>mosGates.includes(pinKey(p))?0:mosGates.some(g=>g.startsWith(p.device+'/'))?1:2;
  return {kind,node,anchors:anchors.sort((a,b)=>rank(a)-rank(b)),gates:mosGates,needsSwitchOrBias:kind==='capacitive-only'&&!capacitive.has(node)};
 });
}
