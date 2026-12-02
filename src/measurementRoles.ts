import { parseEngineering } from './schematic.ts';
import type { Device,Schematic } from './schematic.ts';

export type ScIntegratorRoles={version:1;output:string;input:string;common:string;sampleClock:string;integrateClock:string;samplingCap:string;feedbackCap:string;sampleThreshold:string;integrateThreshold:string;marginMode:'time'|'fraction';margin:string};
export const defaultScIntegratorRoles:ScIntegratorRoles={version:1,output:'OUT',input:'VIN',common:'VCM',sampleClock:'PHI1',integrateClock:'PHI2',samplingCap:'CS',feedbackCap:'CF',sampleThreshold:'.9',integrateThreshold:'.9',marginMode:'time',margin:'50n'};
export function validateScIntegratorRoles(raw:unknown):ScIntegratorRoles{
 const r=raw as ScIntegratorRoles;
 if(!r||r.version!==1||!['time','fraction'].includes(r.marginMode))throw Error('积分器测量角色格式无效');
 for(const key of ['output','input','common','sampleClock','integrateClock','samplingCap','feedbackCap'] as const){
  if(typeof r[key]!=='string'||!r[key].trim()||r[key].length>200||/[\s()]/.test(r[key]))throw Error('请绑定有效的信号或器件路径');
 }
 for(const key of ['sampleThreshold','integrateThreshold','margin'] as const)if(typeof r[key]!=='string'||r[key].length>40)throw Error('时钟阈值或相末偏移无效');
 parseEngineering(r.sampleThreshold);parseEngineering(r.integrateThreshold);
 const margin=parseEngineering(r.margin);if(margin<0||r.marginMode==='fraction'&&margin>=.5)throw Error('距相末偏移需非负，相位比例应小于 0.5');
 return Object.fromEntries(Object.keys(defaultScIntegratorRoles).map(key=>[key,r[key as keyof ScIntegratorRoles]])) as ScIntegratorRoles;
}

export function roleCapacitance(graph:Schematic,devicePath:string):number{
 const names=devicePath.split('.');let devices=graph.devices,overrides:Record<string,string>={};
 for(const [index,name]of names.entries()){
  const device:Device|undefined=devices.find(d=>d.id===name);
  if(!device)throw Error('测量电容不存在：'+devicePath);
  if(index===names.length-1){
   if(device.kind!=='C')throw Error('测量角色应绑定电容：'+devicePath);
   const value=parseEngineering(overrides[name+'.value']??device.values.value);
   if(value<=0)throw Error('测量电容必须大于零');return value;
  }
  const cell=graph.definitions?.find(c=>c.id===device.cell);
  if(device.kind!=='X'||!cell)throw Error('测量器件层次不存在：'+devicePath);
  overrides={...device.instanceValues,...Object.fromEntries(Object.entries(overrides).filter(([key])=>key.startsWith(name+'.')).map(([key,value])=>[key.slice(name.length+1),value]))};
  devices=cell.devices;
 }
 throw Error('测量电容路径为空');
}
