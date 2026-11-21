import { localPins, pinKey, validateSchematic, validateSubcircuitDefinitions } from './schematic.ts';
import type { CellPort, Device, Schematic, SubcircuitDefinition } from './schematic.ts';
import { cellAsSchematic, dependencyClosure } from './schematicSubcircuits.ts';
import { schematicDesignKey } from './workbenchExperiment.ts';
import type { ExperimentSetup } from './workbenchExperiment.ts';

export type EditRoot = {id:string; graph:Schematic};
export type CellDraft = {graph:Schematic; ports:CellPort[]};
export type InstanceRef = {root:string; path:string; title:string; overrides:Record<string,string>};
export const refKey = (ref:Pick<InstanceRef,'root'|'path'>) => JSON.stringify([ref.root, ref.path]);
const childIds = (devices:Device[]) => devices.flatMap(device => device.cell ? [device.cell] : []);

export function openCellDraft(definition:SubcircuitDefinition, definitions:SubcircuitDefinition[]):CellDraft {
 return {graph:cellAsSchematic(definition,definitions), ports:structuredClone(definition.ports)};
}

// A cell ID is local to its file. Two imported schematics may reuse the ID for different circuits.
function definitionSignature(id:string, definitions:SubcircuitDefinition[]) {
 const bundle=validateSubcircuitDefinitions(dependencyClosure([id],definitions));
 return JSON.stringify(bundle.sort((a,b)=>a.id.localeCompare(b.id)));
}

export function findEditInstances(roots:EditRoot[], source:SubcircuitDefinition, sourceDefinitions:SubcircuitDefinition[]) {
 const signature=definitionSignature(source.id,sourceDefinitions), refs:InstanceRef[]=[];
 for(const {id,graph} of roots){
  const definitions=graph.definitions??[], byId=new Map(definitions.map(d=>[d.id,d]));
  if(!byId.has(source.id)||definitionSignature(source.id,definitions)!==signature)continue;
  function visit(devices:Device[], prefix:string){
   for(const d of devices){
    if(!d.cell)continue;
    const path=prefix ? prefix+'/'+d.id : d.id;
    if(d.cell===source.id)refs.push({root:id,path,title:graph.title,overrides:d.instanceValues??{}});
    else visit(byId.get(d.cell)!.devices,path);
   }
  }
  visit(graph.devices,'');
 }
 return refs;
}

export function rebindHierarchySetup(setup:ExperimentSetup, before:Schematic, after:Schematic) {
 return setup.designKey===schematicDesignKey(before) ? {...setup,designKey:schematicDesignKey(after)} : setup;
}

// Copy only ancestors on explicitly selected physical paths. Each graph keeps its own closed bundle.
export function saveCellRevision(roots:EditRoot[], source:SubcircuitDefinition, sourceDefinitions:SubcircuitDefinition[],
 draft:CellDraft, selected:InstanceRef[], reserved:SubcircuitDefinition[]=[]):Map<string,Schematic> {
 const valid=new Set(findEditInstances(roots,source,sourceDefinitions).map(refKey));
 if(!selected.length || new Set(selected.map(refKey)).size!==selected.length || selected.some(ref=>!valid.has(refKey(ref))))
  throw Error('所选实例已经变更，请重新选择保存范围。');
 const attached=new Set(draft.graph.devices.flatMap(d=>localPins(d).map(p=>pinKey({device:d.id,pin:p.pin}))));
 const missing=draft.ports.find(p=>!attached.has(pinKey(p.anchor)));
 if(missing)throw Error(selected[0].path+'.'+missing.name+' 的内部引脚 '+pinKey(missing.anchor)+' 已移除，请在端口连接中重新指定。');
 const taken=[...roots.flatMap(r=>r.graph.definitions??[]),...reserved,...draft.graph.definitions??[]];
 function revision(def:SubcircuitDefinition):SubcircuitDefinition {
  const base=def.name.replace(/_r\d+$/i,'');
  const prior=Number(def.name.match(/_r(\d+)$/i)?.[1]??1);
  let n=Number.isSafeInteger(prior)&&prior<1e9?prior+1:2, name:string;
  do{const suffix='_r'+n++;name=base.slice(0,24-suffix.length)+suffix;}while(taken.some(d=>d.library.toLowerCase()===def.library.toLowerCase()&&d.name.toLowerCase()===name.toLowerCase()));
  const next={...def,name,id:'rev_'+crypto.randomUUID().replaceAll('-','')};
  taken.push(next);
  return next;
 }
 const edited=revision({...source,devices:draft.graph.devices,wires:draft.graph.wires,labels:draft.graph.labels,ports:draft.ports});
 const bundle=validateSubcircuitDefinitions([...dependencyClosure(childIds(edited.devices),draft.graph.definitions??[]),edited]);
 const updated=new Map<string,Schematic>();
 for(const root of roots){
  const paths=selected.filter(s=>s.root===root.id).map(s=>s.path);
  if(!paths.length)continue;
  const graph=root.graph, definitions=graph.definitions??[], available=new Map(definitions.map(d=>[d.id,d]));
  for(const def of bundle){
   const old=available.get(def.id);
   if(old&&definitionSignature(def.id,definitions)!==definitionSignature(def.id,bundle))throw Error(root.graph.title+' 有冲突的子电路定义 '+def.name);
   available.set(def.id,def);
  }
  const replaced=new Set<string>(), ancestorCache=new Map<string,SubcircuitDefinition>();
  function replace(devices:Device[], targets:string[]):Device[] {
   return devices.map(d=>{
    const matches=targets.filter(path=>path===d.id||path.startsWith(d.id+'/'));
    if(!matches.length)return d;
    const original=available.get(d.cell!)!;
    let next=edited;
    if(!matches.includes(d.id)){
     const children=replace(original.devices,matches.map(path=>path.slice(d.id.length+1)));
     const cacheKey=JSON.stringify([original.id,childIds(children)]);
     const known=ancestorCache.get(cacheKey);
     if(known)next=known;
     else {next=revision({...original,devices:children});ancestorCache.set(cacheKey,next);available.set(next.id,next);}
    }
    replaced.add(original.id);
    return {...d,cell:next.id};
   });
  }
  const devices=replace(graph.devices,paths);
  const keep=[...childIds(devices),...definitions.filter(d=>!replaced.has(d.id)).map(d=>d.id)];
  const next=validateSchematic({...graph,devices,definitions:dependencyClosure(keep,[...available.values()])});
  updated.set(root.id,next);
 }
 return updated;
}

