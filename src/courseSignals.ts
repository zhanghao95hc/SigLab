import type { LessonId,Params } from './models.ts';
import { mosModel,opampModel,sarModel } from './models.ts';
import { dacReference,deviceCurrent,extraModel,firstOrderDelta,pairCurrents } from './extraModels.ts';
import { foldedLoop,foldedResponse } from './folded.ts';
import { sramModel } from './sram.ts';
import { digitalModel } from './digital.ts';
import { samplingSpectrum } from './samplingSpectrum.ts';
import { architectureSpectrum } from './adcArchitectures.ts';
import type { ArchiveSummary,SimulationArchive } from './resultArchive.ts';
import type { CircuitResult } from './schematic.ts';
import type { TimingWindow } from './workbenchTiming.ts';

export type CourseSignals = {
 id:string;title:string;source:'模型'|'ngspice';axis:'time'|'cycle'|'dc'|'code';
 nodes:string[];units:Record<string,string>;rows:number[][];note:string;at?:string;params?:Params;
 positive:string;negative?:string;reference?:{value:number;description:string};window?:TimingWindow;
 fundamental?:number;fullScalePeak?:number;fidelity?:'raw'|'display';
 sampleRate?:number;
 steady?:boolean;
 tone?:{mode:'follow'|'coherent'|'half-bin';requestedHz:number;actualHz:number;aliasHz:number;sampleRateHz:number;length:number;cycles:number};
};
function data(title:string,axis:CourseSignals['axis'],nodes:string[],rows:number[][],note:string):CourseSignals {
 return {id:'model',title,source:'模型',axis,nodes,rows,units:Object.fromEntries(nodes.map(n=>[n,'V'])),note,positive:nodes.at(-1)!};
}
export function courseModelSignals(lesson:LessonId,p:Params,tone:import('./samplingSpectrum.ts').SpectrumTone='follow'):CourseSignals {
 if(lesson==='intro'){
  const tau=p.r*p.c*1e-9,end=Math.max(6*tau,p.measure*1.1e-6);
  return {...data('RC 阶跃','time',['IN','OUT'],Array.from({length:1025},(_,i)=>{const t=i*end/1024;return[t,p.amplitude,p.amplitude*(-Math.expm1(-t/tau))];}),
   '一阶 RC 解析波形，初始电容电压为零。'),reference:{value:p.amplitude,description:'理想阶跃终值'}};
 }
 if(lesson==='device'){
  const rows=Array.from({length:501},(_,i)=>{const v=.2+i/500;return[v,deviceCurrent(v,p.vds,p.width,p.lambda)];});
  return {...data('MOS 固定 VDS 栅压扫描','dc',['ID'],rows,'横轴为 VGS / V，RMS 和均值按扫描横轴加权。'),units:{ID:'A'}};
 }
 if(lesson==='bias'){
  const rows=Array.from({length:501},(_,i)=>{const v=-.1+.2*i/500;const[a,b]=pairCurrents(v,p.tail*1e-6,p.ov);return[v,a,b,a*(1+p.mismatch/100)-b];});
  return {...data('差分对电流转向','dc',['I1','I2','IMIRROR'],rows,'横轴为差分输入 / V，采用本章理想尾电流与饱和假设。'),units:{I1:'A',I2:'A',IMIRROR:'A'}};
 }
 if(lesson==='mos'){
  const m=mosModel(p);
  return {...data('共源级行为瞬态','time',['IN','OUT'],m.output.map((r,i)=>[r.x*1e-6,p.vgs+m.input[i].y/1000,m.vd+r.y/1000]),
   '非线性静态传输叠加工作点 RC 近似。'),fundamental:100e3,fullScalePeak:.9};
 }
 if(lesson==='folded'){
  const r=foldedResponse(p),loop=foldedLoop(p);
  return {...data('共模扰动恢复','time',['OUTP','OUTN','VCM'],r.rows.map(r=>[r.t*1e-6,r.vp,r.vn,r.cm]),'独立三极点共模行为模型。两端的差模正弦为规定激励。'),
   positive:'VCM',reference:{value:p.cmref+loop.residual,description:'本模型的线性稳态共模目标'},window:{mode:'range',start:'1u',stop:'8u'}};
 }
 if(lesson==='opamp'){
  const m=opampModel(p);
  return {...data('补偿闭环单位阶跃','time',['OUT'],m.step.map(r=>[r.x*1e-6,r.y]),'本章 gm-R-C 模型，参考值为理想单位阶跃。'),
   reference:{value:1,description:'理想单位阶跃目标'}};
 }
 if(lesson==='noise'){
  const fs=128e3,n=1024,a=p.amplitude/1000;
  return {...data('三阶非线性单音','time',['IN','OUT'],Array.from({length:n+1},(_,i)=>{const x=a*Math.sin(2*Math.PI*1000*i/fs);return[i/fs,x,p.gain*(x-p.cubic*x**3)];}),
   '1 kHz 确定性多项式波形。频域随机噪声预算另见噪声实验。'),fundamental:1000,fullScalePeak:p.gain*.1,steady:true};
 }
 if(lesson==='sampling'){
  const m=samplingSpectrum(p,1024,'rect',tone,'continuous'),fs=p.fs*1000;
  return {...data('连续跟踪相末采样序列','time',['IN','HOLD','ERROR'],Array.from({length:m.n},(_,i)=>[i/fs,.5+m.input[i],.5+m.acquired[i],m.acquired[i]-m.input[i]]),
   '连续正弦跟踪的周期稳态解析解。此数据仅包含相末样本；边沿窗口可选择真实 SPICE 时钟。'),tone:{mode:tone,requestedHz:p.fin*1000,actualHz:m.frequency*1000,aliasHz:m.alias*1000,sampleRateHz:fs,length:m.n,cycles:m.cycles},positive:'HOLD',fundamental:m.alias*1000,fullScalePeak:.5,sampleRate:fs,steady:true};
 }
 if(lesson==='comparator'){
  const m=extraModel(lesson,p),v=m.views.find(v=>v.id==='regeneration')!.series.at(-1)!;
  return {...data('比较器再生与参考恢复','time',['VDIFF','REF_DROOP'],v.points.map(r=>[r.x*1e-9,r.y,p.charge/p.cref*.001*Math.exp(-r.x/(p.rref*p.cref*.001))]),
   '再生时间常数行为模型，参考压降采用同一时间网格。'),positive:'VDIFF',
   reference:{value:Math.sign((p.vdiff+p.offset)||1)*.5,description:'有效差分方向对应的逻辑判决门限'}};
 }
 if(lesson==='dac'){
  const m=dacReference(p);
  return data('DAC 逐码传输','code',['IDEAL','OUT'],m.outputs.map((v,i)=>[i,i/256,v]),'横轴为输入码。固定同一组电容失配与 MSB 修调。');
 }
 if(lesson==='sar'){
  const m=sarModel(p);
  return {...data('SAR 完整动态码流','time',['OUT'],m.samples.map((v,i)=>[i/m.fs,v]),'与本章动态测试相同的 1024 点相干输入，所有样本均保留。'),fundamental:m.frequency,fullScalePeak:.5,sampleRate:m.fs,steady:true};
 }
 if(lesson==='architectures'){
  const m=architectureSpectrum(6,6,16,1,.55,0);
  return {...data('三种架构逐拍输出','cycle',['SAR','DS','NSSAR'],m.sar.map((v,i)=>[i,v,m.delta[i],m.shaped[i]]),'归一化时钟，6 bit、OSR=16、α=1 的同输入基线。'),fundamental:19/16384,fullScalePeak:1,sampleRate:1,steady:true};
 }
 if(lesson==='delta'){
  const m=firstOrderDelta(p.amplitude,p.dc,p.osr);
  return {...data('一阶 ΔΣ 完整码流','cycle',['IN','OUT','STATE'],m.output.map((v,i)=>[i,m.input[i],v,m.state[i]]),
   '归一化时钟序号。已丢弃启动段，积分带宽可设置为 1/(2·OSR)。'),positive:'OUT',fundamental:m.bin/m.output.length,fullScalePeak:1,sampleRate:1,steady:true};
 }
 if(lesson==='sram'){
  const m=sramModel(p).current;
  return {...data('6T 单元当前操作','time',['Q','QB','BL','BLB','WL','PRE'],m.rows.map(r=>[r[0]*1e-9,...r.slice(1)]),'本章数值积分模型，时间换算为秒。'),
   positive:'BL',negative:'BLB'};
 }
 const m=digitalModel(p);
 return {...data('数字门 RC 响应','time',['IN','OUT'],Array.from({length:1201},(_,i)=>{
  const t=i/120;const v=t<1?p.vdd:t<4?p.vdd*Math.exp(-(t-1)/m.tauFall):p.vdd-(p.vdd-p.vdd*Math.exp(-3/m.tauFall))*Math.exp(-(t-4)/m.tauRise);
  return[t*1e-9,t<1||t>=4?0:p.vdd,v];
 }),'本章等效 RC 模型，输入为理想阶跃。'),reference:{value:p.vdd,description:'输入回落后的逻辑高电平目标'}};
}

export function circuitSignals(c:CircuitResult,id:string,title:string):CourseSignals|null {
 if(c.analysis?.kind!=='tran'||!Array.isArray(c.nodes)||!Array.isArray(c.rows)||c.rows.length<2||
  c.rows.some((row,i)=>!Array.isArray(row)||row.length!==c.nodes.length+1||row.some(v=>!Number.isFinite(v))||(i>0&&row[0]<=c.rows[i-1][0])))return null;
 return {id,title,source:'ngspice',axis:'time',nodes:c.nodes,units:Object.fromEntries(c.nodes.map(n=>[n,'V'])),
  rows:c.rows,positive:c.nodes.at(-1)!,at:c.at,fidelity:'raw',note:'本次 TRAN 原始求解向量；测量边界使用线性插值。'};
}
export function archivedCourseSignals(lesson:LessonId,entry:SimulationArchive):CourseSignals|null {
 try{return parseArchivedCourseSignals(lesson,entry);}catch{return null;}
}
// Keep the directory prefilter aligned with parseArchivedCourseSignals below.
// Noise sources also feed the joint acquisition budget in two lessons.
export function courseArchiveRelevant(lesson:LessonId,row:ArchiveSummary){
 switch(row.endpoint){
  case '/api/course-validation':
  case '/api/spice': return row.lesson===lesson;
  case '/api/folded-performance':
  case '/api/schematic-noise': return lesson==='folded'||lesson==='noise';
  case '/api/schematic': return lesson==='folded'||lesson==='sampling'||lesson==='sram';
  case '/api/cmfb':
  case '/api/sampling-continuous': return lesson==='sampling';
  case '/api/sram': return lesson==='sram';
  case '/api/digital': return lesson==='digital';
  case '/api/folded': return lesson==='folded';
  default:return false;
 }
}
export function archivedCourseSignalSets(lesson:LessonId,entry:SimulationArchive):CourseSignals[] {
 const main=archivedCourseSignals(lesson,entry);
 if(!main)return [];
 if(entry.endpoint==='/api/course-validation'&&lesson==='sampling'){
  const d=entry.result.sampledData as CourseSignals|undefined;
  if(d&&Array.isArray(d.rows)&&d.rows.length>=64&&d.rows.every((row,i)=>row.length===d.nodes.length+1&&row.every(Number.isFinite)&&(i===0||row[0]>d.rows[i-1][0])))return [main,{...d,id:entry.id+'-samples',at:entry.at}];
 }
 if(lesson!=='sampling'||entry.endpoint!=='/api/sampling-continuous')return [main];
 const r=entry.result as Record<string,any>;
 if(!Array.isArray(r.samples)||r.samples.length<64||r.samples.some((s:Record<string,unknown>)=>!s||!['time','input','actual','error'].every(k=>Number.isFinite(s[k])))||
  !Number.isFinite(r.params?.fs)||r.params.fs<=0||!Number.isFinite(r.params.fin))return [main];
 const fs=r.params.fs*1000,fin=r.params.fin*1000;
 const alias=Math.abs(((fin+fs/2)%fs+fs)%fs-fs/2);
 const samples:CourseSignals={...main,id:entry.id+'-samples',title:'连续采样 SPICE · 相末等间隔样本',nodes:['IN','HOLD','ERROR'],units:{IN:'V',HOLD:'V',ERROR:'V'},
  rows:r.samples.map((s:{time:number;input:number;actual:number;error:number})=>[s.time,s.input,s.actual,s.error]),
  positive:'HOLD',negative:'0',sampleRate:fs,fundamental:alias,steady:r.steadyResidualV<1e-6,
  note:'取实际 CLK 相末的 64 个原始插值读数。已跳过 '+r.warmupCycles+' 个启动周期；解析稳态残差 '+r.steadyResidualV+' V。确定性开关 RC，频谱残差包含数值积分误差。'};
 return [main,samples];
}
function parseArchivedCourseSignals(lesson:LessonId,entry:SimulationArchive):CourseSignals|null {
 const r=entry.result as Record<string,any>,payload=entry.payload as Record<string,any>|undefined;
 if(entry.endpoint==='/api/course-validation'){
  const d=r.data as CourseSignals;
  if(r.version!==1||r.request?.lesson!==lesson||!d||!Array.isArray(d.rows)||d.rows.length<2||d.rows.some((row,i)=>!Array.isArray(row)||row.length!==d.nodes.length+1||row.some(v=>!Number.isFinite(v))||(i>0&&row[0]<=d.rows[i-1][0])))return null;
  return {...d,id:entry.id,at:entry.at,title:'预设验收 · '+r.preset.title};
 }
 const circuit=r.circuit as CircuitResult|undefined;
 if(entry.endpoint==='/api/folded-performance'&&lesson==='folded'&&circuit){
  const result=circuitSignals(circuit,entry.id,'课程05 性能测试');
  return result?{...result,positive:'OUTP',negative:'OUTN',params:r.params,
   ...(r.transient?{reference:{value:r.transient.target,description:'阶跃后独立 DC 求解目标'},window:{mode:'range' as const,start:'1u',stop:String(circuit.rows.at(-1)![0])}}:{})}:null;
 }
 if(entry.endpoint==='/api/sampling-continuous'&&lesson==='sampling'&&circuit)
  return {...circuitSignals(circuit,entry.id,'连续输入采样 SPICE')!,params:r.params,positive:'HOLD',fundamental:r.params.fin*1000,fullScalePeak:.5};
 if(entry.endpoint==='/api/schematic'&&r.analysis?.kind==='tran'){
  const c=r as CircuitResult;
  const relevant=lesson==='sampling'&&c.nodes.includes('PHI2')||lesson==='sram'&&c.nodes.includes('SBL')||lesson==='folded'&&c.nodes.includes('OUTP');
  if(!relevant)return null;
  const signals=circuitSignals(c,entry.id,c.snapshot.title)!;
  if(lesson==='sampling')return {...signals,positive:'SUM',negative:'VCM',reference:{value:0,description:'理想虚地差分目标'},
   window:{mode:'cycle',trigger:{node:'PHI2',direction:'rising',threshold:'.9'},searchFrom:'0',occurrence:2,start:'0',stop:'-50n',end:'opposite'}};
  if(lesson==='sram')return {...signals,positive:'SBL',negative:'SBLB',
   window:{mode:'cycle',trigger:{node:'WLP',direction:'rising',threshold:'.9'},searchFrom:'40n',occurrence:1,start:'0',stop:'-50p',end:'event',endTrigger:{node:'SAE',direction:'rising',threshold:'.9'}}};
  return {...signals,positive:'OUTP',negative:'OUTN'};
 }
 const raw=r.measurementWaveform??r.waveform;
 let nodes:string[]|undefined,scale=1,title='',positive='',negative='';
 if(entry.endpoint==='/api/spice'&&payload?.id===lesson){
  nodes=['IN','OUT',...(r.circuit==='opamp-mos'?['V1','TAIL',...(r.params.mode===1?['VB']:[])]:[])];
  title='本章 SPICE 瞬态';positive='OUT';
 }else if(entry.endpoint==='/api/sram'&&lesson==='sram'){nodes=['Q','QB','BL','BLB','WL','PRE'];scale=1e-9;title='6T 单元 SPICE';positive='BL';negative='BLB';}
 else if(entry.endpoint==='/api/digital'&&lesson==='digital'){nodes=['A','B','Y','IDD'];scale=1e-9;title='数字门 SPICE';positive='Y';}
 else if(entry.endpoint==='/api/folded'&&lesson==='folded'){nodes=['OUTP','OUTN','SENSE','VBN','D_INPUT','CM_INPUT'];title='OTA 与 CMFB SPICE';positive='OUTP';negative='OUTN';}
 else if(entry.endpoint==='/api/cmfb'&&lesson==='sampling'){nodes=['VFB','OUTP','OUTN','PHI1','PHI2'];title='SC-CMFB 检测网络 SPICE';positive='VFB';}
 if(!nodes)return null;
 const rows=entry.endpoint==='/api/spice'?(r.measurementWaveform??r.transient):raw;
 if(!Array.isArray(rows)||rows.length<2||rows.some(row=>!Array.isArray(row)||row.length<nodes!.length+1||!row.every(Number.isFinite)))return null;
 const result:CourseSignals={id:entry.id,title,source:'ngspice',axis:'time',nodes,rows:rows.map((row:number[])=>[row[0]*scale,...row.slice(1,nodes!.length+1)]),
  units:Object.fromEntries(nodes.map(n=>[n,n==='IDD'?'A':'V'])),positive,negative,params:r.params,at:entry.at,
  fidelity:r.measurementWaveform?'raw':'display',
  note:r.measurementWaveform?'本次原始求解向量。':'旧存档保存显示抽样，精度复核请重新运行本章仿真。'};
 if(entry.endpoint==='/api/spice'&&lesson==='intro')result.reference={value:r.params.amplitude,description:'理想输入阶跃终值'};
 if(entry.endpoint==='/api/spice'&&lesson==='sampling')result.reference={value:1,description:'满幅采集阶跃目标'};
 if(entry.endpoint==='/api/spice'&&lesson==='opamp'){
  result.reference=r.step?.reference==='dc'?{value:r.step.finalV,description:'阶跃后独立 DC 求解目标'}:
   r.step?.finalConfirmed?{value:r.step.finalV,description:'旧存档尾部动态终值估计'}:
   {value:rows.at(-1)[1],description:'理想单位反馈输入目标，包含静态偏差'};
 }
 return result;
}
