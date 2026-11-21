import { circuitConnections, localPins, pinKey, newSubcircuitDevice, validateSchematic, validateSubcircuitDefinitions, defaultAnalysis } from './schematic.ts';
import type { Schematic, SubcircuitDefinition, Terminal, CellPort, PortSide, CircuitBody, Device } from './schematic.ts';
export type PortChoice = { net: string; name: string; side: PortSide; include: boolean; required: boolean; anchor: Terminal; members: Terminal[] };
export function inspectEncapsulation(graph: Schematic, ids: string[]): PortChoice[] {
 const chosen = new Set(ids), c = circuitConnections(graph), nets = new Map<string, { inside: Terminal[]; outside: boolean }>();
 for (const d of graph.devices) for (const p of localPins(d)) { const t={device:d.id,pin:p.pin},net=c.pinNodes[pinKey(t)],group=nets.get(net)||{inside:[],outside:false};if(chosen.has(d.id))group.inside.push(t);else group.outside=true;nets.set(net,group); }
 return [...nets].filter(([,g])=>g.inside.length).map(([net,g])=>{
  const name=net==='0'?'VSS':net,required=g.outside||net==='0'||g.inside.length===1;
  const upper=name.toUpperCase(),side:PortSide=upper==='VDD'?'top':/VSS|GND|VBN|VBP|BIAS/.test(upper)?'bottom':/OUT/.test(upper)?'right':'left';
  return {net,name,side,include:required,required,anchor:g.inside[0],members:g.inside};
 });
}
export function dependencyClosure(ids: string[], definitions: SubcircuitDefinition[]) {
 const map=new Map(definitions.map(d=>[d.id,d])),out:SubcircuitDefinition[]=[],visited=new Set<string>();
 function add(id:string){if(visited.has(id))return;const d=map.get(id);if(!d)throw Error('缺少子电路依赖：'+id);visited.add(id);for(const child of d.devices)if(child.kind==='X')add(child.cell!);out.push(d);}
 ids.forEach(add);return out;
}
export function mergeCellLibrary(current: SubcircuitDefinition[], incoming: SubcircuitDefinition[]) {
 const merged=[...current];
 for(const def of incoming){const existing=merged.find(d=>d.id===def.id);if(existing){if(JSON.stringify(existing)!==JSON.stringify(def))throw Error(`单元 ID 冲突：${def.library}/${def.name}。请另存为新单元，避免覆盖已有实例。`);}else merged.push(def);}
 return validateSubcircuitDefinitions(merged);
}
export function libraryFile(definitions:SubcircuitDefinition[]){return {format:'signal-lab-cell-library',version:1,definitions:validateSubcircuitDefinitions(definitions)};}
export function validateLibraryFile(raw:unknown){if(!raw||typeof raw!=='object'||!('format'in raw)||raw.format!=='signal-lab-cell-library'||!('version'in raw)||raw.version!==1||!('definitions'in raw))throw Error('子电路库文件格式无效');return validateSubcircuitDefinitions(raw.definitions);}
export function encapsulateDevices(graph:Schematic, ids:string[], options:{id:string;name:string;library:string;description?:string;shape?:'box'|'opamp';ports:PortChoice[];replace?:boolean;instanceId?:string;x?:number;y?:number}){
 const selected=new Set(ids),devices=graph.devices.filter(d=>selected.has(d.id));if(!devices.length||selected.size!==devices.length)throw Error('请选择要封装的有效器件');
 if(options.replace!==false&&graph.analysis.kind==='dc'&&selected.has(graph.analysis.source))throw Error('DC 扫描源不能被移入子电路：请保留激励源在顶层，或取消“替换为 symbol”。');
 const discovered=inspectEncapsulation(graph,ids),choices=options.ports.filter(p=>p.include);
 for(const p of discovered.filter(p=>p.required))if(!choices.some(c=>c.net===p.net))throw Error('外部网络 '+p.net+' 必须引出端口');
 if(!choices.length||choices.length>16)throw Error('子电路需要 1 到 16 个端口');
 const selectedWires=graph.wires.filter(w=>selected.has(w.a.device)&&selected.has(w.b.device)),wireIds=new Set(selectedWires.map(w=>w.id));
 const body:CircuitBody={devices:structuredClone(devices),wires:structuredClone(selectedWires),labels:(graph.labels||[]).filter(l=>selected.has(l.anchor.device)).map(l=>l.wire&&!wireIds.has(l.wire)?{id:l.id,name:l.name,anchor:l.anchor,dx:l.dx,dy:l.dy}:{...l})};
 // Nets formerly joined outside the selection must remain one net behind their single symbol pin.
 for(const net of discovered){
  let c=circuitConnections(body,choices.map(p=>p.anchor));const a=net.members[0];
  for(const b of net.members.slice(1))if(c.pinNodes[pinKey(a)]!==c.pinNodes[pinKey(b)]){let n=body.wires.length;while(body.wires.some(w=>w.id==='inside_'+n))n++;body.wires.push({id:'inside_'+n,a,b});c=circuitConnections(body,choices.map(p=>p.anchor));}
 }
 const ports:CellPort[]=choices.map(p=>({name:p.name,side:p.side,anchor:p.anchor}));
 const definition:SubcircuitDefinition={...body,id:options.id,name:options.name,library:options.library,description:options.description||'',shape:options.shape||'box',ports};
 const dependencies=dependencyClosure(devices.filter(d=>d.kind==='X').map(d=>d.cell!),graph.definitions||[]),bundle=validateSubcircuitDefinitions([...dependencies,definition]),def=bundle.at(-1)!;
 const bodyCheck=circuitConnections(def,def.ports.map(p=>p.anchor));if(bodyCheck.errors.length)throw Error('子电路内部连接：'+bodyCheck.errors.join('；'));
 if(options.replace===false)return {definition:def,bundle,graph};
 let number=1;while(graph.devices.some(d=>d.id==='X'+number))number++;
 const id=options.instanceId||'X'+number;if(graph.devices.some(d=>d.id===id&&!selected.has(d.id)))throw Error('子电路实例名称重复');
 const x=options.x??Math.round(devices.reduce((s,d)=>s+d.x,0)/devices.length/20)*20,y=options.y??Math.round(devices.reduce((s,d)=>s+d.y,0)/devices.length/20)*20;
 const instance=newSubcircuitDevice(def,id,x,y),netToPort=new Map(choices.map(p=>[p.net,p.name])),connection=circuitConnections(graph);
 const remap=(t:Terminal):Terminal=>{if(!selected.has(t.device))return t;const port=netToPort.get(connection.pinNodes[pinKey(t)]);if(!port)throw Error('封装遗漏了外部连接端口');return {device:id,pin:port};};
 const wires=graph.wires.filter(w=>!(selected.has(w.a.device)&&selected.has(w.b.device))).map(w=>({...w,a:remap(w.a),b:remap(w.b)})),remainingWires=new Set(wires.map(w=>w.id));
 const seen=new Set<string>();const labels=(graph.labels||[]).flatMap(l=>{
  if(selected.has(l.anchor.device)&&!netToPort.has(connection.pinNodes[pinKey(l.anchor)]))return [];
  const anchor=remap(l.anchor),key=pinKey(anchor)+'/'+l.name.toLowerCase();if(seen.has(key))return [];seen.add(key);
  return [{...l,anchor,...(l.wire&&!remainingWires.has(l.wire)?{wire:undefined,at:undefined}:{})}];
 });
 for(const p of choices)if(!labels.some(l=>l.anchor.device===id&&l.anchor.pin===p.name)&&!wires.some(w=>[w.a,w.b].some(t=>t.device===id&&t.pin===p.name))){let n=labels.length;while(labels.some(l=>l.id==='port_'+n))n++;labels.push({id:'port_'+n,name:p.net,anchor:{device:id,pin:p.name},dx:12,dy:-16});}
 const definitions=mergeCellLibrary(graph.definitions||[],bundle);
 const next=validateSchematic({...graph,version:3,devices:[...graph.devices.filter(d=>!selected.has(d.id)),instance],wires,labels,definitions});
 return {definition:def,bundle,graph:next};
}
export function placeLibraryCell(graph:Schematic,def:SubcircuitDefinition,library:SubcircuitDefinition[],x:number,y:number){
 const bundle=dependencyClosure([def.id],library),definitions=mergeCellLibrary(graph.definitions||[],bundle);
 let n=1;while(graph.devices.some(d=>d.id==='X'+n))n++;
 const instance=newSubcircuitDevice(def,'X'+n,x,y);
 return {graph:validateSchematic({...graph,definitions,devices:[...graph.devices,instance]}),instance};
}
export function cellPortChanges(current: SubcircuitDefinition, next: SubcircuitDefinition) {
 const before=current.ports.map(p=>p.name), after=next.ports.map(p=>p.name);
 return { missing: before.filter(name=>!after.includes(name)), added: after.filter(name=>!before.includes(name)) };
}
export function replaceLibraryCell(graph: Schematic, instanceId: string, definition: SubcircuitDefinition, library: SubcircuitDefinition[]) {
 const instance=graph.devices.find(d=>d.id===instanceId&&d.kind==='X');
 const original=graph.definitions?.find(d=>d.id===instance?.cell);
 if(!instance||!original)throw Error('找不到要替换的子电路实例');
 const changes=cellPortChanges(original,definition);
 if(changes.missing.length||changes.added.length)throw Error('端口名称集合不同，请重新放置并手动连接新版 symbol');
 const definitions=mergeCellLibrary(graph.definitions??[],dependencyClosure([definition.id],library));
 return validateSchematic({...graph,definitions,devices:graph.devices.map(d=>d===instance?{...instance,cell:definition.id}:d)});
}
export function cellAsSchematic(def:SubcircuitDefinition,library:SubcircuitDefinition[]):Schematic{
 return validateSchematic({format:'signal-lab-schematic',version:3,title:`${def.library}/${def.name} · 内部电路副本`,...def,definitions:dependencyClosure(def.devices.filter(d=>d.kind==='X').map(d=>d.cell!),library),analysis:{...defaultAnalysis,kind:'op'}});
}
