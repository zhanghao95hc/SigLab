import type { Params } from './models.ts';
import { foldedWorkbenchExample } from './foldedWorkbench.ts';
import { compileSchematic, newDevice, pins, validateSchematic } from './schematic.ts';
import type { CircuitResult, DeviceKind, MosOperatingPoint, Schematic } from './schematic.ts';
import { compileNoise, defaultNoiseConfig } from './noise.ts';
import type { NoiseConfig } from './noise.ts';
import { mosPerformance } from './schematicMos.ts';
import { computeOutput, defaultOutput } from './workbenchWaveforms.ts';
import { measureTimingTarget } from './workbenchTiming.ts';
export type PerformanceMode='ac'|'offset'|'noise'|'transient'|'icmr';
export type PerformanceConfig={version:1;mode:PerformanceMode;mismatchPct:number;vtoOffsetMv:number;temperatureC:number;fStart:number;fStop:number;points:number;kfN:number;kfP:number;stepMv:number};
export const defaultPerformanceConfig:PerformanceConfig={version:1,mode:'ac',mismatchPct:1,vtoOffsetMv:0,temperatureC:27,fStart:1,fStop:1e8,points:40,kfN:0,kfP:0,stepMv:10};
export function validatePerformanceConfig(raw:unknown):PerformanceConfig{
 const r=raw as PerformanceConfig;if(!r||r.version!==1||!['ac','offset','noise','transient','icmr'].includes(r.mode))throw Error('全差分性能测试配置无效');
 const c={...defaultPerformanceConfig,mode:r.mode};for(const[key,min,max]of [['mismatchPct',-5,5],['vtoOffsetMv',-10,10],['temperatureC',-55,150],['fStart',1e-3,1e9],['fStop',1e-2,1e10],['points',1,100],['kfN',0,1e-18],['kfP',0,1e-18],['stepMv',-200,200]]as const){const v=r[key];if(typeof v!=='number'||!Number.isFinite(v)||v<min||v>max)throw Error('性能测试参数超出范围：'+key);c[key]=v;}
 if(c.fStart>=c.fStop||!Number.isInteger(c.points)||Math.ceil(Math.log10(c.fStop/c.fStart)*c.points)>2000||Math.abs(c.stepMv)<1)throw Error('频率范围 / 点数不合法，或差分阶跃小于 1 mV');return c;
}
const net=(g:Schematic,id:string,pin:string,name:string)=>{const label=g.labels!.find(l=>l.anchor.device===id&&l.anchor.pin===pin);if(!label)throw Error('测试夹具缺失端口：'+id+':'+pin);label.name=name;};
export function addFixtureDevice(g:Schematic,kind:DeviceKind,id:string,nets:Record<string,string>,values:Record<string,string>,x=2360,y=160){const d=newDevice(kind,id,x,y);Object.assign(d.values,values);g.devices.push(d);for(const p of pins(d))g.labels!.push({id:'perf_'+id+'_'+p.pin,name:nets[p.pin],anchor:{device:id,pin:p.pin},dx:15,dy:-10});return d;}
const add=addFixtureDevice;
export function performanceGraph(params:Params,config:PerformanceConfig){
 const g=foldedWorkbenchExample(false,params);g.title='课程05 · 全差分性能测试';g.temperatureC=config.temperatureC;g.devices.find(d=>d.id==='M2')!.values.w=String(Number(g.devices.find(d=>d.id==='M2')!.values.w.replace('u',''))*(1+config.mismatchPct/100))+'u';
 for(const id of ['RBIP','RBIN'])g.devices.find(d=>d.id===id)!.values.value='1k';
 if(config.vtoOffsetMv!==0){g.version=4;g.mosOverrides={M1:{vto:.45+config.vtoOffsetMv/1000}};}
 // VSS is a physical low rail, distinct from the quiet laboratory reference ground.
 for(const l of g.labels!)if(l.name==='0'&&['NMOS','PMOS'].includes(g.devices.find(d=>d.id===l.anchor.device)!.kind))l.name='VSS';
 add(g,'V','VSS',{p:'VSS',n:'0'},{dc:'0',ac:'0'},2360,400);
 g.analysis={...g.analysis,kind:'ac',start:String(config.fStart),stop:String(config.fStop),points:String(config.points)};return validateSchematic(g);
}
export function acPerformanceGraph(base:Schematic,drive:'differential'|'common'|'positiveSupply'|'negativeSupply'){
 const g=structuredClone(base);for(const d of g.devices)if(d.kind==='V'||d.kind==='I'){d.values.ac='0';d.values.phase='0';}g.devices.find(d=>d.id===({differential:'VOS',common:'VICM',positiveSupply:'VDD',negativeSupply:'VSS'}[drive]))!.values.ac='1';return validateSchematic(g);
}
export function transientPerformanceGraph(base:Schematic,params:Params,config:PerformanceConfig){
 const g=structuredClone(base),remove=['VOS','VICM','RBIP','RBIN'];g.devices=g.devices.filter(d=>!remove.includes(d.id));g.labels=g.labels!.filter(l=>!remove.includes(l.anchor.device));g.wires=g.wires.filter(w=>!remove.includes(w.a.device)&&!remove.includes(w.b.device));
 const common=2*params.vcm-params.cmref;
 add(g,'V','VSP',{p:'SP',n:'0'},{wave:'PULSE',dc:String(common),low:String(common),high:String(common+config.stepMv/2000),delay:'1u',rise:'10n',fall:'10n',width:'20u',period:'50u'},180,240);
 add(g,'V','VSM',{p:'SM',n:'0'},{wave:'PULSE',dc:String(common),low:String(common),high:String(common-config.stepMv/2000),delay:'1u',rise:'10n',fall:'10n',width:'20u',period:'50u'},180,520);
 add(g,'R','RINP',{p:'SP',n:'VIP'},{value:'1meg'},440,1040);add(g,'R','RINM',{p:'SM',n:'VIN'},{value:'1meg'},740,1040);add(g,'R','RFP',{p:'OUTN',n:'VIP'},{value:'1meg'},1040,1040);add(g,'R','RFM',{p:'OUTP',n:'VIN'},{value:'1meg'},1340,1040);
 g.analysis={...g.analysis,kind:'tran',duration:'5u',maxStep:'1n'};return validateSchematic(g);
}
export type AcPerformanceRow={frequency:number;gainDb:number|null;phaseDeg:number|null;commonToDiffDb:number|null;cmrrDb:number|null;psrrPlusDb:number|null;psrrMinusDb:number|null;commonGainDb:number|null;diffToCommonDb:number|null;supplyPlusCommonDb:number|null;supplyMinusCommonDb:number|null};
type Complex=[number,number];
const sub=(a:Complex,b:Complex):Complex=>[a[0]-b[0],a[1]-b[1]],sum=(a:Complex,b:Complex):Complex=>[(a[0]+b[0])/2,(a[1]+b[1])/2],mag=(a:Complex)=>Math.hypot(...a);
function voltage(result:CircuitResult,row:number[],name:string):Complex{const i=result.nodes.indexOf(name);if(i<0)throw Error('性能测试节点缺失：'+name);return[row[2*i+1],row[2*i+2]];}
function transfer(result:CircuitResult,index:number,output:'differential'|'common',input:'differential'|'common'|'VDD'|'VSS'):Complex|null{
 const r=result.rows[index],op=voltage(result,r,'OUTP'),on=voltage(result,r,'OUTN'),out=output==='differential'?sub(op,on):sum(op,on),ref=input==='VDD'||input==='VSS'?voltage(result,r,input):input==='differential'?sub(voltage(result,r,'VIP'),voltage(result,r,'VIN')):sum(voltage(result,r,'VIP'),voltage(result,r,'VIN')),d=mag(ref)**2;
 return d<1e-30?null:[(out[0]*ref[0]+out[1]*ref[1])/d,(out[1]*ref[0]-out[0]*ref[1])/d];
}
const db=(v:Complex|null)=>v&&mag(v)>1e-15?20*Math.log10(mag(v)):null;
const rejection=(gain:Complex|null,feed:Complex|null)=>gain&&feed&&mag(gain)>1e-12&&mag(feed)>=1e-9?20*Math.log10(mag(gain)/mag(feed)):null;
export function acPerformanceRows(d:CircuitResult,c:CircuitResult,p:CircuitResult,n:CircuitResult):AcPerformanceRow[]{
 if([c,p,n].some(r=>r.rows.length!==d.rows.length||r.rows.some((v,i)=>v[0]!==d.rows[i][0])))throw Error('性能测试的频率网格不一致');let prior:number|null=null;
 return d.rows.map((r,i)=>{const a=transfer(d,i,'differential','differential'),cm=transfer(c,i,'differential','common'),vp=transfer(p,i,'differential','VDD'),vn=transfer(n,i,'differential','VSS');let phase=a&&mag(a)>1e-15?Math.atan2(a[1],a[0])*180/Math.PI:null;if(phase!==null){if(prior!==null)phase+=360*Math.round((prior-phase)/360);prior=phase;}
 return{frequency:r[0],gainDb:db(a),phaseDeg:phase,commonToDiffDb:db(cm),cmrrDb:rejection(a,cm),psrrPlusDb:rejection(a,vp),psrrMinusDb:rejection(a,vn),commonGainDb:db(transfer(c,i,'common','common')),diffToCommonDb:db(transfer(d,i,'common','differential')),supplyPlusCommonDb:db(transfer(p,i,'common','VDD')),supplyMinusCommonDb:db(transfer(n,i,'common','VSS'))};});
}
export function crossingFrequency(rows:AcPerformanceRow[],field:'gainDb',level:number){for(let i=1;i<rows.length;i++){const a=rows[i-1][field],b=rows[i][field];if(a!==null&&b!==null&&a>level&&b<=level)return 10**(Math.log10(rows[i-1].frequency)+(Math.log10(rows[i].frequency)-Math.log10(rows[i-1].frequency))*(level-a)/(b-a));}return null;}
export function transientMetrics(result:CircuitResult,target:number,stepV:number){
 const pi=result.nodes.indexOf('OUTP')+1,ni=result.nodes.indexOf('OUTN')+1,baseline=result.operatingPoint.OUTP-result.operatingPoint.OUTN,delta=target-baseline,start=1e-6,rows=result.rows.filter(r=>r[0]>=start).map(r=>({t:r[0],y:(r[pi]-r[ni]-baseline)/delta}));
 if(Math.abs(delta)<1e-9)return{baseline,target,staticGain:null,riseSeconds:null,settlingSeconds:null,overshootPct:null,averageSlew:null,residual:null};
 const cross=(level:number)=>{for(let i=1;i<rows.length;i++)if(rows[i-1].y<level&&rows[i].y>=level)return rows[i-1].t+(rows[i].t-rows[i-1].t)*(level-rows[i-1].y)/(rows[i].y-rows[i-1].y);return null;};
 const t10=cross(.1),t90=cross(.9),riseSeconds=t10!==null&&t90!==null?t90-t10:null;let outside=-1;for(let i=0;i<rows.length;i++)if(Math.abs(rows[i].y-1)>.001)outside=i;
 const settling=measureTimingTarget(rows.map(r=>({x:r.t,y:r.y})),'settlingTarget','tran','V',
  {value:'1',band:'.001',hold:String((rows.at(-1)!.t-start)*.05)});
 const settle=settling.value;
 return{baseline,target,staticGain:delta/stepV,riseSeconds,settlingSeconds:settle,overshootPct:Math.max(0,...rows.map(r=>(r.y-1)*100)),averageSlew:riseSeconds?Math.abs(.8*delta/riseSeconds):null,residual:(result.rows.at(-1)![pi]-result.rows.at(-1)![ni])-target};
}
export function performanceDc(result:CircuitResult){const source=result.snapshot.devices.find(d=>d.id==='VDD')!,vdd=Number(source.values.dc),current=result.branchCurrents?.operatingPoint.VDD;return{outputCommon:(result.operatingPoint.OUTP+result.operatingPoint.OUTN)/2,outputDiff:result.operatingPoint.OUTP-result.operatingPoint.OUTN,supplyCurrent:current===undefined?null:-current,supplyPower:current===undefined?null:-vdd*current,nonSaturated:result.mosOperatingPoints.filter(m=>mosPerformance(m).region!=='饱和区').map(m=>m.path)};}
export const offsetSpec=()=>({...defaultOutput('OUTP','performance-offset'),label:'输入失调 VOS',negative:'OUTN',display:'real' as const,measure:'zero' as const});
export function offsetMetric(result:CircuitResult){return computeOutput(result,offsetSpec());}
export const performanceNoiseConfig=(c:PerformanceConfig)=>({...defaultNoiseConfig('VOS','OUTP','OUTN'),start:String(c.fStart),stop:String(c.fStop),points:String(c.points),kfN:String(c.kfN),kfP:String(c.kfP)});
export type PerformanceBench={id:string;name:string;graph:Schematic;observe:string;focus:string[];noise?:NoiseConfig};
export const acPerformanceBenches=[
 ['differential','差模输入','VOS','V(OUTP,OUTN) / V(VIP,VIN) → A_dd；输出平均值 → A_cd'],
 ['common','共模输入','VICM','V(OUTP,OUTN) / [(VIP+VIN)/2] → A_dc；与差模轮的 A_dd 同频计算 CMRR'],
 ['positiveSupply','VDD 注入','VDD','V(OUTP,OUTN) / V(VDD) → A_sd+；与差模轮同频计算 PSRR+'],
 ['negativeSupply','VSS 注入','VSS','V(OUTP,OUTN) / V(VSS) → A_sd−；与差模轮同频计算 PSRR−'],
] as const;
export function performanceBenchPlan(params:Params,raw:PerformanceConfig):PerformanceBench[]{
 const config=validatePerformanceConfig(raw),base=performanceGraph(params,config);
 const make=(id:string,name:string,graph:Schematic,observe:string,focus:string[],noise?:NoiseConfig):PerformanceBench=>({id,name,graph,observe,focus,noise});
 if(config.mode==='ac')return acPerformanceBenches.map(([id,name,source,observe])=>make(id,name,acPerformanceGraph(base,id),observe,[source]));
 if(config.mode==='noise')return [make('noise','差分输出 NOISE',acPerformanceGraph(base,'differential'),'NOISE 直接取 V(OUTP,OUTN)；输入参考源 VOS。读取 ASD、频带 RMS 与器件贡献。',['VOS','CLP','CLN'],performanceNoiseConfig(config))];
 if(config.mode==='offset'){
  base.analysis={...base.analysis,kind:'dc',source:'VOS',start:'-20m',stop:'20m',step:'50u'};
  return [make('offset','输入差分零点扫描',base,'扫描浮置 VOS；V(OUTP,OUTN)=0 时读带符号的输入补偿。',['VOS','VICM','RBIP','RBIN'])];
 }
 if(config.mode==='transient'){
  const g=transientPerformanceGraph(base,params,config),high=structuredClone(g);high.analysis.kind='op';
  for(const id of ['VSP','VSM']){const d=high.devices.find(d=>d.id===id)!;d.values.wave='DC';d.values.dc=d.values.high;}
  const focus=['VSP','VSM','RINP','RINM','RFP','RFM'];
  return [make('step','电阻差分反馈阶跃',g,'观察 V(OUTP,OUTN) 随时间的变化和输出共模恢复。',focus),make('step-target','高电平 DC 目标',high,'把两只脉冲源替换为阶跃后电平，独立求实际 DC 建立目标。',focus)];
 }
 const ref=acPerformanceGraph(base,'differential');ref.analysis={...ref.analysis,start:'1',stop:'1.001',points:'1'};
 const observe='保持负载和 CMFB；检查逐管饱和，并比较 1 Hz 差模增益和参考点。';
 return [make('icmr-ref','ICMR 参考工作点',ref,observe,['VICM','VOS']),...Array.from({length:13},(_,i)=>{
  const v=.6+1.8*i/12,g=structuredClone(ref);g.devices.find(d=>d.id==='VICM')!.values.dc=String(v);
  return make('icmr-'+i,'ICMR '+v.toFixed(2)+' V',g,observe,['VICM','VOS']);
 })];
}
export const performanceBenchNetlist=(bench:PerformanceBench)=>bench.noise?compileNoise(bench.graph,bench.noise).netlist:compileSchematic(bench.graph).netlist;
export type PerformanceBenchResult=PerformanceBench & {netlist:string;log:string;mosOperatingPoints:MosOperatingPoint[];at:string};
export type FoldedPerformanceResult={at:string;engine:'ngspice';params:Params;config:PerformanceConfig;circuit:CircuitResult;dc:ReturnType<typeof performanceDc>;ac?:AcPerformanceRow[];offset?:ReturnType<typeof offsetMetric>;transient?:ReturnType<typeof transientMetrics>;icmr?:{inputCommon:number;outputCommon:number;gainDb:number|null;nonSaturated:number;qualified:boolean}[];netlist:string;log:string;benches:PerformanceBenchResult[]};
