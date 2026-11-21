import { parseEngineering } from './schematic.ts';
import type { Device, MosOperatingPoint } from './schematic.ts';

export function mosDimensions(d: Device) {
 try {
  const w=parseEngineering(d.values.w),l=parseEngineering(d.values.l),nf=parseEngineering(d.values.nf??'1'),m=parseEngineering(d.values.m??'1');
  if(w<=0||l<=0||nf<1||m<1||!Number.isInteger(nf)||!Number.isInteger(m))return null;
  return {w,l,nf,m,ratio:w/l,instanceWidth:w*nf,totalWidth:w*nf*m};
 } catch { return null; }
}

export function formatMosValue(n: number | null, unit='', digits=4) {
 if(n===null||!Number.isFinite(n))return '—';
 if(n===0)return `0${unit?' '+unit:''}`;
 const prefixes=[[-15,'f'],[-12,'p'],[-9,'n'],[-6,'µ'],[-3,'m'],[0,''],[3,'k'],[6,'M'],[9,'G'],[12,'T']] as const;
 const exponent=Math.floor(Math.log10(Math.abs(n))/3)*3;
 const prefix=prefixes.find(([e])=>e===exponent);
 return prefix?`${Number((n/10**prefix[0]).toPrecision(digits))}${unit||prefix[1]?' '+prefix[1]+unit:''}`:`${n.toExponential(digits-1)}${unit?' '+unit:''}`;
}

/** Region is a LEVEL=1 interpretation, not a BSIM region code. Reverse mode is deliberately left unclassified. */
export function mosPerformance(op: MosOperatingPoint) {
 const v=op.values,sign=op.device.kind==='PMOS'?-1:1,forward=sign*v.vds>=-1e-9;
 const overdrive=forward?sign*v.vgs-Math.abs(v.von):null;
 const effectiveOverdrive=sign*(forward?v.vgs:v.vgs-v.vds)-Math.abs(v.von);
 const margin=forward?sign*v.vds-Math.abs(v.vdsat):null;
 const on=overdrive!==null&&overdrive>0;
 return {
  region:!forward?(effectiveOverdrive>0?'反向工作':'截止区'):!on?'截止区':margin!>=0?'饱和区':'线性区',
  overdrive,margin:on?margin:null,
  ro:v.gds>1e-18?1/v.gds:null,
  gmId:Math.abs(v.id)>1e-15?Math.abs(v.gm/v.id):null,
  intrinsicGain:v.gds>1e-18?Math.abs(v.gm/v.gds):null,
 };
}
