import type { CircuitResult } from './schematic.ts';
import type { OutputSpec } from './workbenchExperiment.ts';
import { defaultOutput } from './workbenchWaveforms.ts';
export const trackTemplatesKey='wave-tracks-v1';
export type TrackLayout={
 mode:'auto'|'units'|'separate';
 moves:Record<string,string>;hidden:string[];solo:string;
 axes:Record<string,[number,number]>;
};
export const freshTracks=():TrackLayout=>({mode:'auto',moves:{},hidden:[],solo:'',axes:{}});
export type TrackTemplate={name:string;analysis:string;layout:TrackLayout;range:[number,number]};
const safeName=(s:unknown):s is string=>typeof s==='string'&&s.length<480;
export function validAxis(a:unknown):a is [number,number] {
 return Array.isArray(a)&&a.length===2&&a.every(Number.isFinite)&&a[0]<a[1]&&Number.isFinite(a[1]-a[0]);
}
export function readTemplates(raw:unknown):TrackTemplate[] {
 if(!Array.isArray(raw)||raw.length>20)throw Error('波形布局列表无效');
 const seen=new Set<string>();
 for(const t of raw){
  const l=t?.layout;
  const entries=(v:unknown)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.entries(v):null;
  if(!safeName(t?.name)||!t.name.trim()||t.name.length>50||!['ac','tran','dc'].includes(t.analysis)||!validAxis(t.range)||
   (t.analysis==='ac'&&t.range[0]<=0)||seen.has(t.analysis+'|'+t.name)||
   !['auto','units','separate'].includes(l?.mode)||!Array.isArray(l.hidden)||!l.hidden.every(safeName)||
   !safeName(l.solo)||!entries(l.moves)?.every(([k,v])=>safeName(k)&&safeName(v))||
   !entries(l.axes)?.every(([k,v])=>safeName(k)&&validAxis(v)))throw Error('波形布局无效');
  seen.add(t.analysis+'|'+t.name);
 }
 return raw;
}
export const traceKey=(s:OutputSpec,unit:string)=>JSON.stringify([unit,s.kind,s.display,s.positive.toUpperCase(),s.negative?.toUpperCase()||'0',s.reference?.toUpperCase()]);
// A single voltage can be measured more than once (e.g. RMS and peak).
// Keep occurrences independent without binding reusable templates to random IDs.
export function traceKeys(outputs:{spec:OutputSpec;unit:string}[]){
 const seen=new Map<string,number>();
 return outputs.map(({spec,unit})=>{
  const base=traceKey(spec,unit),count=seen.get(base)??0;
  seen.set(base,count+1);
  return count?base+'#'+count:base;
 });
}
export function trackGroup(o:OutputSpec,unit:string,layout:TrackLayout,sram:boolean,key=traceKey(o,unit)){
 let group=unit;
 if(layout.mode==='separate')group=key;
 if(layout.mode==='auto'&&sram){
  const n=o.positive.toUpperCase();
  group=o.kind==='current'?'06 电源电流':o.negative&&o.negative!=='0'?'03 位线差分':
   /^(S?BL)/.test(n)?'02 位线':/^Q/.test(n)?'04 存储节点':
   /^(SA|SAB|DOUT)$/.test(n)?'05 感放与输出':/^CVDD/.test(n)?'07 写辅助电源':
   /^(ROW|COL|D|READ)$/.test(n)?'08 地址与数据':
   /^(WL[0-9]|CAP)/.test(n)?'09 字线与锁存':'01 控制时序';
 }
 // Unit prefix prevents combining incompatible axes, even for imported templates.
 return unit+'|'+(layout.moves[key]??group);
}
export const groupName=(id:string)=>id.slice(id.indexOf('|')+1);
export const hasSram=(r:CircuitResult|null)=>r?.analysis.kind==='tran'&&!!r.snapshot.definitions?.some(d=>d.id==='sl_sram_6t');
// These supplemental traces use already-solved nodes. They never become test outputs.
export function sramDisplaySpecs(result:CircuitResult,specs:OutputSpec[]){
 if(!hasSram(result))return [];
 const extra:OutputSpec[]=[];
 const add=(node:string,negative='0',current=false)=>{
  const kind=current?'current':'voltage';
  if(specs.some(s=>s.kind===kind&&s.positive===node&&(s.negative||'0')===negative))return;
  if(current?!result.branchCurrents?.sources.includes(node):!result.nodes.includes(node)||negative!=='0'&&!result.nodes.includes(negative))return;
  const label=current?'I('+node+')':negative==='0'?'V('+node+')':'ΔBL · SBL − SBLB';
  extra.push({...defaultOutput(node,'view-'+kind+'-'+node+'-'+negative),kind,label,negative,display:'real'});
 };
 for(const n of ['PREB','WLP','SAE','WEN','SBL','SBLB','Q00','QB00','SA','SAB'])add(n);
 add('SBL','SBLB');add('VDD','0',true);
 return extra;
}
// Find the next distinct X in display order. Descending DC sweeps still move
// right towards larger values and duplicate abscissas cannot trap the cursor.
export function adjacentSample(rows:readonly (readonly number[])[],x:number,direction:-1|1):number|undefined{
 if(!rows.length||!Number.isFinite(x))return;
 const descending=rows[0][0]>rows[rows.length-1][0];
 const at=(index:number)=>rows[descending?rows.length-1-index:index][0];
 let lo=0,hi=rows.length;
 while(lo<hi){
  const mid=(lo+hi)>>1,value=at(mid);
  if(value<x||direction===1&&value===x)lo=mid+1;
  else hi=mid;
 }
 const next=direction===1?lo:lo-1;
 if(next>=0&&next<rows.length)return at(next);
}

export function revealCoordinate(x:number,range:[number,number],domain:[number,number],log:boolean):[number,number]{
 if(x>=range[0]&&x<=range[1])return range;
 const transform=log?Math.log10:(value:number)=>value;
 const inverse=log?(value:number)=>10**value:(value:number)=>value;
 const span=transform(range[1])-transform(range[0]);
 const min=transform(domain[0]),max=transform(domain[1]);
 const start=Math.max(min,Math.min(max-span,transform(x)-span/2));
 const next=[start===min?domain[0]:inverse(start),start+span>=max?domain[1]:inverse(start+span)];
 return validAxis(next)&&x>=next[0]&&x<=next[1]?next:domain;
}

export function zoomAxis(axis:[number,number],anchor:number,factor:number):[number,number]{
 const [lo,hi]=axis,at=lo+(hi-lo)*anchor;
 const next=[at+(lo-at)*factor,at+(hi-at)*factor];
 return validAxis(next)?next:axis;
}
