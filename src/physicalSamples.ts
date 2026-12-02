import { compileSchematic, educationalMosParameters, parseEngineering, validateSchematic } from './schematic.ts';
import type { Schematic } from './schematic.ts';
import type { MismatchSampling, PvtDraw } from './pvtMismatch.ts';

export const physicalSampleProtocol='signal-lab-physical-samples-v1';
export const physicalSampleLibraryKey='physical-sample-library-v1';
export type PhysicalSampleDevice={key:string;kind:'NMOS'|'PMOS';vtoSpread:string;kpSpread:string;distribution:'normal'|'uniform'};
export type PhysicalSampleSet={version:1;id:string;name:string;devices:PhysicalSampleDevice[]};
export type PhysicalMapping=Record<string,string>;
const identifier=(v:unknown)=>typeof v==='string'&&/^[\w./-]{1,160}$/.test(v);

export function validatePhysicalSampleSet(raw:unknown):PhysicalSampleSet{
 const set=raw as PhysicalSampleSet;
 if(!set||set.version!==1||!identifier(set.id)||typeof set.name!=='string'||!set.name.trim()||set.name.length>100||!Array.isArray(set.devices)||!set.devices.length||set.devices.length>512)throw Error('物理样本集格式无效');
 const keys=new Set<string>();
 const devices=set.devices.map(d=>{
  if(!d||!identifier(d.key)||keys.has(d.key)||!['NMOS','PMOS'].includes(d.kind)||!['normal','uniform'].includes(d.distribution)||
   typeof d.vtoSpread!=='string'||d.vtoSpread.length>40||typeof d.kpSpread!=='string'||d.kpSpread.length>40)throw Error('物理器件标识或失配规则无效');
  const vto=parseEngineering(d.vtoSpread),kp=parseEngineering(d.kpSpread);
  if(vto<0||vto>1||kp<0||kp>100)throw Error('物理器件 VTO 扰动需为 0–1 V，KP 为 0–100%');
  keys.add(d.key);return {key:d.key,kind:d.kind,vtoSpread:d.vtoSpread,kpSpread:d.kpSpread,distribution:d.distribution};
 });
 return {version:1,id:set.id,name:set.name.trim(),devices};
}
export function validatePhysicalSampleLibrary(raw:unknown):PhysicalSampleSet[]{
 if(!Array.isArray(raw)||raw.length>24)throw Error('物理样本库最多保存 24 个样本集');
 const sets=raw.map(validatePhysicalSampleSet);
 if(new Set(sets.map(s=>s.id)).size!==sets.length)throw Error('物理样本集编号重复');
 return sets;
}
export function newPhysicalSampleSet(graph:Schematic):PhysicalSampleSet{
 return validatePhysicalSampleSet({version:1,id:crypto.randomUUID(),name:(graph.title+' · 物理样本').slice(0,100),devices:compileSchematic(graph).mosDevices.map(m=>({key:m.path,kind:m.device.kind,vtoSpread:'3m',kpSpread:'2',distribution:'normal'}))});
}
export function suggestedPhysicalMapping(set:PhysicalSampleSet,graph:Schematic,previous:PhysicalMapping={}):PhysicalMapping{
 const mos=compileSchematic(graph).mosDevices;
 return Object.fromEntries(set.devices.map(d=>[d.key,previous[d.key]??(mos.some(m=>m.path===d.key&&m.device.kind===d.kind)?d.key:'')]));
}
export function validatePhysicalMapping(set:PhysicalSampleSet,raw:unknown,graph:Schematic):PhysicalMapping{
 const mapping=raw as PhysicalMapping,mos=new Map(compileSchematic(graph).mosDevices.map(m=>[m.path,m]));
 if(!mapping||typeof mapping!=='object'||Array.isArray(mapping)||Object.keys(mapping).length!==set.devices.length)throw Error('请为每个物理器件绑定一个 MOS 实例');
 const paths=new Set<string>(),out:PhysicalMapping={};
 for(const d of set.devices){const target=mapping[d.key];if(!identifier(target)||mos.get(target)?.device.kind!==d.kind||paths.has(target))throw Error('物理器件 '+d.key+' 的 MOS 映射缺失、类型不匹配或重复');paths.add(target);out[d.key]=target;}
 return out;
}
export function physicalGeometry(graph:Schematic,mapping:PhysicalMapping){
 const mos=new Map(compileSchematic(graph).mosDevices.map(m=>[m.path,m.device]));
 return Object.fromEntries(Object.entries(mapping).map(([key,path])=>{
  const d=mos.get(path)!,model=educationalMosParameters[d.kind as 'NMOS'|'PMOS'],prior=graph.mosOverrides?.[path];
  return [key,[d.kind,...['w','l','nf','m'].map(k=>parseEngineering(d.values[k]??'1')),prior?.vto??model.vto,prior?.kp??model.kp]];
 }));
}
// The stream depends on the physical identity, not a schematic path, rule UUID or sample count.
function physicalUnit(seed:number,sample:number,device:string,parameter:string,distribution:PhysicalSampleDevice['distribution']){
 let h=(2166136261^seed)>>>0;
 for(const c of `${physicalSampleProtocol}|${sample}|${device}|${parameter}`){h^=c.charCodeAt(0);h=Math.imul(h,16777619)>>>0;}
 const random=()=>{h=(h+0x6D2B79F5)>>>0;let t=h;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return (((t^(t>>>14))>>>0)+.5)/4294967296;};
 return distribution==='uniform'?2*random()-1:Math.sqrt(-2*Math.log(random()))*Math.cos(2*Math.PI*random());
}
export function physicalPvtDraw(graph:Schematic,set:PhysicalSampleSet,mapping:PhysicalMapping,sampling:MismatchSampling,sample:number):{graph:Schematic;draw:PvtDraw}{
 if(!Number.isInteger(sample)||sample<1||sample>sampling.count)throw Error('物理样本编号超出范围');
 const next=structuredClone(graph),parameters:PvtDraw['parameters']=[];
 next.version=4;next.mosOverrides??={};
 for(const d of set.devices){
  const target=mapping[d.key],base=educationalMosParameters[d.kind],prior=graph.mosOverrides?.[target];
  for(const parameter of ['vto','kp'] as const){
   const nominal=prior?.[parameter]??base[parameter],spread=parseEngineering(parameter==='vto'?d.vtoSpread:d.kpSpread);
   const z=physicalUnit(sampling.seed,sample,d.key,parameter,d.distribution);
   const value=nominal+(parameter==='vto'?spread:nominal*spread/100)*z;
   next.mosOverrides[target]={...next.mosOverrides[target],[parameter]:value};
   parameters.push({key:`mos:${target}:${parameter}`,physicalKey:d.key,unit:parameter==='vto'?'V':'A/V²',nominal,value});
  }
 }
 return {graph:validateSchematic(next),draw:{sample,seed:sampling.seed,physicalSet:{id:set.id,protocol:physicalSampleProtocol},parameters}};
}
