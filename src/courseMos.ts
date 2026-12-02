import { mosOpFields, parseEngineering } from './schematic.ts';
import type { MosInstance, MosOperatingPoint } from './schematic.ts';

export type CourseMosPoint = {kind:'op'|'tran';timeSeconds:number};
export type CourseMosSnapshot = {at:string;circuitKey:string;point:CourseMosPoint;mosOperatingPoints:MosOperatingPoint[]};

/** Internal generated flat teaching netlists only; this is not an arbitrary SPICE/PDK importer. */
export function courseMosDevices(netlist:string):MosInstance[]{
 const body=netlist.split(/^\.control\s*$/mi)[0],models=new Map<string,'NMOS'|'PMOS'>();
 for(const m of body.matchAll(/^\.model\s+(\w+)\s+(NMOS|PMOS)\b/gmi))models.set(m[1].toLowerCase(),m[2].toUpperCase() as 'NMOS'|'PMOS');
 const devices:MosInstance[]=[];
 for(const line of body.split(/\r?\n/)){
  const m=/^(M\w*)\s+(\w+)\s+(\w+)\s+(\w+)\s+(\w+)\s+(\w+)\s+(.+)$/i.exec(line.trim());
  if(!m||!models.has(m[6].toLowerCase()))continue;
  const values=Object.fromEntries([...m[7].matchAll(/\b(w|l|m|nf)\s*=\s*([^\s)]+)/gi)].map(v=>[v[1].toLowerCase(),v[2]]));
  if(!values.w||!values.l)throw Error('课程 MOS 缺少显式 W/L：'+m[1]);
  values.nf??='1';values.m??='1';for(const v of Object.values(values))parseEngineering(v);
  devices.push({path:m[1],spiceName:m[1].toLowerCase(),device:{id:m[1],kind:models.get(m[6].toLowerCase())!,x:0,y:0,rotation:0,values},nodes:{d:m[2],g:m[3],s:m[4],b:m[5]}});
 }
 return devices;
}
export function courseMosCircuitKey(netlist:string){
 return netlist.split(/^\.control\s*$/mi)[0].split(/\r?\n/).slice(1).filter(l=>l.trim()&&!l.trim().startsWith('*')).map(l=>l.trim().toLowerCase().replace(/\s+/g,' ')).join('\n');
}
export function instrumentCourseMos(netlist:string,kind:'op'|'tran'='op'){
 if(netlist.includes('* COURSE_MOS_SNAPSHOT_BEGIN'))return netlist;
 const devices=courseMosDevices(netlist);if(!devices.length)return netlist;
 const lines=netlist.split(/\r?\n/),start=lines.findIndex(l=>/^\.control\s*$/i.test(l.trim()));
 if(start<0)throw Error('课程仿真缺少 control');
 let index:number;
 const commands=['* COURSE_MOS_SNAPSHOT_BEGIN '+kind,'set numdgt=15'];
 if(kind==='op'){
  const op=lines.findIndex((l,i)=>i>start&&/^op\s*$/i.test(l.trim()));
  index=op>=0?op+1:lines.findIndex((l,i)=>i>start&&/^(ac|dc|tran)\b/i.test(l.trim()));
  if(op<0)commands.push('op');
  commands.push('let __cm_time = 0');
 }else{
  let tran=-1;lines.forEach((l,i)=>{if(/^tran\s+/i.test(l.trim()))tran=i;});if(tran<start)throw Error('课程瞬态工作点缺少 TRAN');
  index=lines.findIndex((l,i)=>i>tran&&/^(ac|dc|op|tran|pz|quit)\b/i.test(l.trim()));
  commands.push('let __cm_last = length(time)-1','let __cm_time = time[__cm_last]','setscale __cm_time');
 }
 if(index<0)throw Error('课程 MOS 工作点注入位置无效');
 commands.push('wrdata course-mos-point.dat __cm_time');
 const voltage=(n:string)=>n==='0'?'0':`v(${n})${kind==='tran'?'[__cm_last]':''}`;
 devices.forEach((d,i)=>commands.push(
  `let __cm_vgs = ${voltage(d.nodes.g)} - ${voltage(d.nodes.s)}`,
  `let __cm_vds = ${voltage(d.nodes.d)} - ${voltage(d.nodes.s)}`,
  `let __cm_vbs = ${voltage(d.nodes.b)} - ${voltage(d.nodes.s)}`,
  // A saved @device[param] is a whole TRAN vector; an unsaved parameter is scalar.
  // Older ngspice rejects indexing a scalar, even at [0]. Only index a saved vector.
  ...mosOpFields.filter(k=>!['vgs','vds','vbs'].includes(k)).flatMap(k=>[
   `let __cm_probe = @${d.spiceName}[${k}]`,
   'if length(__cm_probe) > 1',`let __cm_${k} = __cm_probe[length(__cm_probe)-1]`,
   'else',`let __cm_${k} = __cm_probe`,'end',
  ]),
  `wrdata course-mos-${i}.dat ${mosOpFields.map(k=>`__cm_${k}`).join(' ')}`,
 ));
 if(kind==='tran')commands.push('setscale time');
 commands.push('* COURSE_MOS_SNAPSHOT_END');lines.splice(index,0,...commands);return lines.join('\n');
}
