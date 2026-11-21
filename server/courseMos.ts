import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { courseMosDevices,courseMosCircuitKey } from '../src/courseMos.ts';
import type { CourseMosSnapshot } from '../src/courseMos.ts';
import { mosOpFields } from '../src/schematic.ts';
import type { MosOperatingPoint } from '../src/schematic.ts';

export async function readCourseMos(dir:string,netlist:string):Promise<CourseMosSnapshot|undefined>{
 const devices=courseMosDevices(netlist);if(!devices.length)return undefined;
 const row=async(file:string,columns:number)=>{
  const rows=(await readFile(path.join(dir,file),'utf8')).trim().split(/\r?\n/).slice(1).map(l=>l.trim().split(/\s+/).map(Number));
  if(rows.length!==1||rows[0].length!==columns||rows[0].some(v=>!Number.isFinite(v)))throw Error('课程 MOS 工作点数据不完整：'+file);
  return rows[0];
 };
 const kind=netlist.includes('* COURSE_MOS_SNAPSHOT_BEGIN tran')?'tran':'op',point=await row('course-mos-point.dat',2);
 const mosOperatingPoints=await Promise.all(devices.map(async({nodes:_nodes,...d},i)=>{
  const r=await row(`course-mos-${i}.dat`,mosOpFields.length+1),values=Object.fromEntries(mosOpFields.map((k,j)=>[k,r[j+1]])) as MosOperatingPoint['values'];
  if(d.device.kind==='PMOS')values.id*=-1;
  return{...d,values};
 }));
 return{at:new Date().toISOString(),point:{kind,timeSeconds:point[1]},circuitKey:courseMosCircuitKey(netlist),mosOperatingPoints};
}
