import { acPerformanceGraph, addFixtureDevice, defaultPerformanceConfig, performanceBenchPlan, performanceGraph, transientPerformanceGraph } from './foldedPerformance.ts';
import type { PerformanceBench, PerformanceMode } from './foldedPerformance.ts';
import { foldedWorkbenchSetup } from './foldedWorkbench.ts';
import { makeFoldedNetlist } from './foldedNetlist.ts';
import type { Params } from './models.ts';
import { validateSchematic } from './schematic.ts';
import type { Schematic } from './schematic.ts';

export type LessonFixture = PerformanceBench & {mode?:PerformanceMode;note?:string;workbench?:ReturnType<typeof foldedWorkbenchSetup>};
export type LoopFixture = {id:string;name:string;observe:string;netlist:()=>string;injection:'differential'|'common'};
export type TopicFixture = LessonFixture | LoopFixture;
const quiet=(g:Schematic)=>{for(const d of g.devices)if(d.kind==='V'||d.kind==='I')d.values.ac='0';return g;};
const source=(g:Schematic,id:string)=>g.devices.find(d=>d.id===id)!.values;

/** Test recipes for the principle page. The automated cases use the same factory as the server. */
export function performanceTopicFixtures(topic:string,p:Params):TopicFixture[]{
 const config=defaultPerformanceConfig,plan=(mode:PerformanceMode):LessonFixture[]=>performanceBenchPlan(p,{...config,mode}).map(b=>({...b,mode}));
 const pick=(mode:PerformanceMode,ids:string[])=>{const benches=plan(mode);return ids.map(id=>benches.find(b=>b.id===id)!);};
 const base=()=>quiet(performanceGraph(p,config));
 const method=(id:string,name:string,graph:Schematic,focus:string[],observe:string,note?:string):LessonFixture=>({id,name,graph:validateSchematic(graph),focus,observe,note});
 const loop=(injection:LoopFixture['injection']):LoopFixture=>({
  id:'loop-'+injection,name:injection==='common'?'CMFB 返回比 · VLOOP':'差模返回比 · VLOOPD',
  injection,observe:injection==='common'?'读取 −V(EAOUT)/V(VBN)，取 0 dB 交越与相位。':'读取 −V(DINT)/V(DX)，取 0 dB 交越与相位。',
  netlist:()=>makeFoldedNetlist(p,.5,'ideal','mos',injection==='common'?'cmac':'dmac'),
 });
 if(topic==='ports'||topic==='cmrr')return pick('ac',['differential','common']);
 if(topic==='gain')return pick('ac',['differential']);
 if(topic==='psrr')return pick('ac',['positiveSupply','negativeSupply','differential']);
 if(topic==='noise'||topic==='noise-budget')return plan('noise');
 if(topic==='settling')return plan('transient');
 if(topic==='op'){const g=base();g.analysis.kind='op';return [method('op','直流偏置与供电电流',g,['VDD','VSS','VICM','VOS'],'读取 −I(VDD) 与各管 ID、gm 和饱和余量。','交互实验的每次性能测量都会先求 OP。')];}
 if(topic==='loops')return [loop('differential'),...pick('transient',['step'])];
 if(topic==='cmfb'){
  const track=base();source(track,'VCMREF').ac='1';
  const kick=base();kick.analysis={...kick.analysis,kind:'tran',duration:'8u',maxStep:'2n'};
  for(const [id,node,y] of [['IPERTP','OUTP',570],['IPERTN','OUTN',760]] as const)
   addFixtureDevice(kick,'I',id,{p:'0',n:node},{dc:'0',wave:'PULSE',low:'0',high:'1u',delay:'1u',rise:'2n',fall:'2n',width:'20u',period:'40u'},2320,y);
  return [loop('common'),method('cmfb-track','VCMREF 参考跟踪',track,['VCMREF','RSP','RSN','CSENSE'],'仅 VCMREF 的 AC=1；读输出平均值与差分泄漏。'),method('cmfb-kick','双输出同向电流扰动',kick,['IPERTP','IPERTN','RSP','RSN','CEA'],'两只电流源同时向 OUTP / OUTN 注入，跟踪 SENSE → VBN → 输出共模。')];
 }
 if(topic==='offset'||topic==='pvt'){
  const [nominal]=plan('offset');
  const mc={...nominal,id:'offset-mc',name:'输入对阈值失配 · 50 个 DC 样本',focus:[...nominal.focus,'M1','M2'],
   observe:'每个样本独立扰动 M1 / M2 的 VTO，再扫 VOS 找输出差分零点。',
   note:'默认单管 σ=3 mV，seed=7。可在本章直接运行，也可将测试工程导入工作台。PVT 角落需另换实际模型。',
   workbench:foldedWorkbenchSetup(nominal.graph,true)};
  return topic==='offset'?[nominal,mc]:[mc];
 }
 if(topic==='drift')return [0,27,85].map(t=>{
  const b=performanceBenchPlan(p,{...config,mode:'offset',temperatureC:t})[0];
  return {...b,id:'drift-'+t,name:'同一样本 · '+t+' °C',note:'保持同一组器件与失配，只改 TEMP，分别提取 VOS，再比较 μV/°C。'};
 });
 if(topic==='impedance'||topic==='leakage'){
  const g=topic==='impedance'?acPerformanceGraph(base(),'differential'):base();
  for(const [mos,id,net,y] of [['M1','VIMONP','VIP',250],['M2','VIMONN','VIN',440]] as const){
   const gate=net+'_G';g.labels!.find(l=>l.anchor.device===mos&&l.anchor.pin==='g')!.name=gate;
   addFixtureDevice(g,'V',id,{p:net,n:gate},{dc:'0'},300,y);
  }
  const f=['VOS','VIMONP','VIMONN','RBIP','RBIN'];
  if(topic==='leakage'){
   const dc=structuredClone(g);dc.analysis.kind='op';
   return [method('ib','两输入串联 0 V 电流探针',dc,f,'读取 I(VIMONP)、I(VIMONN)，求平均与差。','探针在夹具分流电阻之后；LEVEL=1 没有完整栅漏电模型。'),method('cin','输入电容 · 栅端复电流',acPerformanceGraph(g,'differential'),f,'用两栅端实际复电压与探针电流提取输入导纳；电容主导区再求 C。')];
  }
  const out=base();addFixtureDevice(out,'I','IZ',{p:'OUTN',n:'OUTP'},{dc:'0',ac:'1'},2320,580);
  return [method('zin','输入阻抗 · 测栅端电流',g,f,'Zdiff = V(VIP_G,VIN_G) / [(I(VIMONP)−I(VIMONN))/2]。'),method('zout','输出阻抗 · 浮置差模注流',out,['IZ','VOS','CLP','CLN'],'Zdiff = V(OUTP,OUTN)/I(IZ)；CMFB 闭合，差模开环。')];
 }
 if(topic==='slew')return [200,-200].map(step=>{
  const b=performanceBenchPlan(p,{...config,mode:'transient',stepMv:step})[0];
  return {...b,id:'slew-'+step,name:(step>0?'+':'')+step+' mV · 大阶跃',observe:'在输出近似线性的斜率段量 dV(OUTP,OUTN)/dt，并检查限流和限幅。',note:'可导出 TRAN；是否出现压摆平台由波形决定，不把 10–90% 平均斜率充当 SR。'};
 });
 const closed=()=>transientPerformanceGraph(base(),p,config);
 if(topic==='distortion'){
  const g=closed();
  // The editor's phase field is AC-only, so invert the negative leg's SIN amplitude.
  for(const [id,amplitude] of [['VSP','20m'],['VSM','-20m']])Object.assign(source(g,id),{wave:'SIN',amplitude,frequency:'100k'});
  g.analysis={...g.analysis,duration:'100u',maxStep:'10n'};
  return [method('thd','反相正弦驱动 · 四电阻差分闭环',g,['VSP','VSM','RINP','RINM','RFP','RFM'],'取启动后的整数周期 V(OUTP,OUTN)，计算 HD2、HD3、THD 与 SFDR。','只提供 TRAN 电路及网表，需从稳态波形提取频谱。')];
 }
 if(topic==='range'){
  const g=closed(),ids=['VSP','VSM'],dc=source(g,'VSP').dc;
  g.devices=g.devices.filter(d=>!ids.includes(d.id));g.labels=g.labels!.filter(l=>!ids.includes(l.anchor.device));
  addFixtureDevice(g,'V','VDRV',{p:'SP',n:'SM'},{dc:'0'},160,240);
  addFixtureDevice(g,'V','VDRVCM',{p:'DRV_CM',n:'0'},{dc},160,530);
  addFixtureDevice(g,'R','RDP',{p:'SP',n:'DRV_CM'},{value:'1k'},320,240);
  addFixtureDevice(g,'R','RDM',{p:'SM',n:'DRV_CM'},{value:'1k'},320,540);
  g.analysis={...g.analysis,kind:'dc',source:'VDRV',start:'-1.2',stop:'1.2',step:'10m'};
  return [...pick('icmr',['icmr-ref']),method('swing','闭环输出摆幅 · 差分 DC 扫描',g,['VDRV','VDRVCM','RDP','RDM','RFP','RFM'],'读 V(OUTP,OUTN) 对 VDRV 的曲线，与中心斜率比较，按误差与余量定义线性摆幅。')];
 }
 if(topic==='adc'){
  const g=closed();g.analysis={...g.analysis,duration:'8u',maxStep:'2n'};
  addFixtureDevice(g,'V','VCLK',{p:'CLK',n:'0'},{wave:'PULSE',dc:'0',low:'0',high:'3.3',delay:'1.3u',rise:'2n',fall:'2n',width:'400n',period:'2u'},2320,590);
  for(const [side,y] of [['P',940],['N',1180]] as const){
   addFixtureDevice(g,'S','SAMP'+side,{p:'OUT'+side,n:'HOLD'+side,cp:'CLK',cn:'0'},{ron:'50',roff:'1t',vt:'1.65',vh:'0'},2300,y);
   addFixtureDevice(g,'C','CH'+side,{p:'HOLD'+side,n:'CMREF'},{value:'5p'},2530,y);
  }
  return [method('sampled-load','双端开关电容负载',g,['VCLK','SAMPP','SAMPN','CHP','CHN','RFP','RFM'],'CLK 高电平采样，下降沿前比较 V(HOLDP,HOLDN) 与目标，检查输出回踢与恢复。','理想开关 TRAN，用于建立与负载扰动；不提供周期噪声。')];
 }
 return [];
}
