import { defaults,validateParams } from './models.ts';
import type { LessonId,Params } from './models.ts';
import { lessonIds } from './courseSchema.ts';
import { courseModelSignals,archivedCourseSignals,circuitSignals } from './courseSignals.ts';
import type { CourseSignals } from './courseSignals.ts';
import { courseMeasurement } from './courseMeasurement.ts';
import { defaultOutput } from './workbenchWaveforms.ts';
import type { OutputSpec } from './workbenchExperiment.ts';
import type { TimingWindow } from './workbenchTiming.ts';
import { advancedSchematicExample,measureScIntegrator } from './schematicExamples.ts';
import { sramArrayWorkbenchExample } from './sramArrayWorkbench.ts';
import type { CircuitResult } from './schematic.ts';
import { defaultPerformanceConfig } from './foldedPerformance.ts';
import { validateCourseMeasurementSettings } from './courseMeasurementSettings.ts';
import type { SimulationEndpoint } from './simulationRequest.ts';
import { simulationProtocols,validateSimulationProvenance } from './simulationProvenance.ts';
import type { SimulationProvenance } from './simulationProvenance.ts';
import { parseEngineering } from './schematic.ts';

export const courseValidationVersion=1;
export type CoursePreset={id:string;title:string;engine:'ngspice'|'behavioral';description:string;criterion:string;limitations:string};
const preset=(id:string,title:string,engine:CoursePreset['engine'],description:string,criterion:string,limitations:string):CoursePreset=>({id,title,engine,description,criterion,limitations});
const modelLimit='行为级数值实验，不代表晶体管级、PVT 或流片验收。';
const mosLimit='LEVEL=1 教学 MOS；阈值是课程练习规格，不是工艺或产品保证。';
export const coursePresets:Record<LessonId,CoursePreset[]>={
 intro:[preset('rc-step','RC 阶跃建立','ngspice','标称 10 kΩ / 100 pF、1 V 阶跃，使用输入实际上升沿。','末端误差 ≤ 阶跃幅度的 0.3%；进入 ±1% 后保持至少 0.5τ。','理想 R、C，不含寄生。')],
 device:[preset('device-scan','MOS 栅压扫描','behavioral','固定 VDS=0.9 V、W/L=20，扫描 VGS。','VGS=1.2 V 的 ID 为 0.9–1.3 mA。',modelLimit)],
 mos:[preset('common-source','共源级稳态摆幅','ngspice','标称 100 kHz、10 mV 输入；跳过第一个周期。','输出峰峰值 40–300 mV。',mosLimit)],
 bias:[preset('pair-balance','差分对零点与镜像误差','behavioral','标称 3% 镜像比例误差，检查零差分输入附近的输出电流偏差。','±10 mV 输入区间的平均差分电流绝对值 ≤ 1 µA。',modelLimit)],
 folded:[preset('folded-step','全差分闭环阶跃','ngspice','10 mV 差分阶跃，参考目标来自独立 DC 求解。','差分输出相末误差 ≤ 100 µV。',mosLimit)],
 opamp:[preset('miller-step','Miller MOS 闭环阶跃','ngspice','运行 Miller MOS 电路；阶跃后的独立 DC 解作为目标。','21 µs 时相对 DC 目标误差 ≤ 100 µV。',mosLimit),preset('ahuja-step','Ahuja MOS 闭环阶跃','ngspice','运行 Ahuja MOS 电路，采用同样误差规格。','21 µs 时相对 DC 目标误差 ≤ 100 µV。',mosLimit)],
 noise:[preset('nonlinear-rms','单音失真与 RMS','behavioral','1 kHz 三阶非线性正弦；RMS 目标由正弦矩解析计算。','整周期输出 RMS 相对解析值误差 ≤ 0.5%。','确定性三阶模型；随机噪声未注入 TRAN，不能将数值残差当物理噪声。')],
 sampling:[
  preset('sc-integrator','SC 积分器 · 基础误差预算','ngspice','封装五管 OTA + 两相开关；检查第 2–4 个积分相。','虚地相末误差 ≤ 2 mV；每次输出步进误差 ≤ 0.5 mV。','基础档允许有限增益误差。开关仅含 Ron/Roff，无电荷注入；不代表高精度 ADC 前端。'),
  preset('sc-integrator-12bit','SC 积分器 · 12 位半 LSB','ngspice','同一电路使用 1 V 满量程的 12 位半 LSB 预算。','虚地误差、输出步进误差均 ≤ 122.07 µV；标称五管 OTA 预计未达标。','严格档刻意保留当前有限增益误差。延长积分相不能消除全部静态误差。'),
  preset('continuous-sampling','连续输入相末采样','ngspice','70.3125 kHz 相干输入；跳过 16 相，检查随后的 64 相。','每相相末读数相对启动感知 RC 解析参考误差 ≤ 20 µV。','理想受控开关与线性 Ron。该规格验证模型一致性，不是 12 位采集误差规格。'),
 ],
 comparator:[preset('decision','比较器判决时限','behavioral','使用课程当前差分输入、失调和判决时限。','截止时刻必须达到真实输入方向的 ±0.5 V 门限，允许 5 mV 误差。','再生行为模型。失调引起错误方向或时限不足均不通过。')],
 dac:[preset('dac-linearity','DAC 逐码误差','behavioral','固定种子的 8 位电容阵列；逐码检查实际输出与理想值。','全码范围最大绝对电压误差 ≤ 1 LSB（1/256 V）。',modelLimit)],
 sar:[preset('sar-dynamic','SAR 动态误差','behavioral','使用本章相干输入、固定种子的量化和失配模型。','去除理想输入后的误差 RMS ≤ 1 LSB（1/256 V）。',modelLimit)],
 architectures:[preset('architecture-shaping','架构输出幅度与误差','behavioral','使用统一 6 位 SAR / ΔΣ / NS-SAR 基线、归一化时钟。','SAR 和 NS-SAR 输出相对共同输入的 RMS 误差 ≤ 2/64 V。',modelLimit)],
 delta:[preset('delta-average','一阶 ΔΣ 长期均值','behavioral','丢弃启动段；积分器与量化器逐拍运行。','完整输出码流均值与输入 DC 的误差 ≤ 2/N（N 为样本数）。',modelLimit)],
 sram:[preset('sram-read-array','SRAM 2×2 · 四地址读出验收','ngspice','先写 0、1、1、0，再按 00、01、10、11 回读。','每次实际 SAE 上升前 50 ps：正确方向 ΔBL ≥ 50 mV；锁存输出满足 0.3/0.7 VDD。','完整 MOS 外围与读写辅助；教学阈值不包含感放失调分布和 PVT 保证。')],
 digital:[preset('inverter-levels','CMOS 反相器电平','ngspice','实际 MOS、50 fF 负载；按输入边沿定位高低输出窗口。','每个建立后采样点满足 VOL ≤ 0.3 VDD、VOH ≥ 0.7 VDD。',mosLimit)],
};
export type CourseValidationRequest={lesson:LessonId;presetId:string;paramsMode:'nominal'|'current';params:Params};
export type CourseValidationCheck={id:string;title:string;explanation:string;spec:OutputSpec;unavailableReason?:string};
export type CourseValidationReading=CourseValidationCheck&{metric:ReturnType<typeof courseMeasurement>['metric'];window?:ReturnType<typeof courseMeasurement>['window'];status:'pass'|'fail'|'unavailable';xUnit:string};
export type CourseValidationReport={version:1;id:string;at:string;request:CourseValidationRequest;preset:CoursePreset;data:CourseSignals;sampledData?:CourseSignals;checks:CourseValidationReading[];status:'pass'|'fail'|'unavailable';engine:string;netlist:string;log:string;provenance?:SimulationProvenance};
export function validateCourseValidationRequest(raw:unknown):CourseValidationRequest {
 const r=raw as CourseValidationRequest;
 if(!r||!lessonIds.includes(r.lesson)||!coursePresets[r.lesson].some(p=>p.id===r.presetId)||!['nominal','current'].includes(r.paramsMode))throw Error('课程验收预设无效');
 // Fixed fixtures explicitly retain their own clock, dimensions and test sources.
 const paramsMode=coursePresetUsesParams(r.presetId)?r.paramsMode:'nominal';
 return {lesson:r.lesson,presetId:r.presetId,paramsMode,params:validateParams(r.lesson,paramsMode==='current'?r.params:defaults[r.lesson])};
}
export function validateCoursePresetSelection(lesson:LessonId,raw:unknown):string {
 if(typeof raw!=='string'||!coursePresets[lesson].some(p=>p.id===raw))throw Error('课程验收预设不存在');return raw;
}
const windowRange=(start:number|string,stop:number|string):TimingWindow=>({mode:'range',start:String(start),stop:String(stop)});
function check(id:string,title:string,positive:string,patch:Partial<OutputSpec>,explanation:string):CourseValidationCheck {
 return {id,title,explanation,spec:{...defaultOutput(positive,id),display:'real',label:title,...patch}};
}
function errorCheck(id:string,title:string,node:string,value:number,upper:number,window:TimingWindow,explanation:string,negative='0'):CourseValidationCheck {
 return {...check(id,title,node,{negative,measure:Number.isFinite(value)?'endError':'last',...(Number.isFinite(value)?{target:{value:String(value),band:'',hold:''}}:{}),upper:String(upper),window},explanation),
  ...(!Number.isFinite(value)?{unavailableReason:'缺少独立参考目标或完整前一周期，无法验收此项。'}:{})};
}
export const coursePresetUsesParams=(id:string)=>!['sram-read-array','sc-integrator','sc-integrator-12bit','architecture-shaping'].includes(id);
export function courseValidationSimulation(r:CourseValidationRequest):{endpoint:SimulationEndpoint;payload:Record<string,unknown>}|null {
 const {lesson,presetId}=r,params={...r.params};
 if(lesson==='sram')return {endpoint:'/api/schematic',payload:{graph:sramArrayWorkbenchExample()}};
 if(presetId.startsWith('sc-integrator'))return {endpoint:'/api/schematic',payload:{graph:advancedSchematicExample('sc-integrator')}};
 if(presetId==='continuous-sampling'){
  const minimum=Math.ceil(64/params.fs)|1,rawMaximum=Math.floor(900*64/params.fs),maximum=rawMaximum%2?rawMaximum:rawMaximum-1;
  const bin=Math.max(minimum,Math.min(maximum,Math.max(1,Math.round(params.fin/params.fs*64)|1)));
  return {endpoint:'/api/sampling-continuous',payload:{params:{...params,fin:bin*params.fs/64}}};
 }
 if(lesson==='intro'||lesson==='mos'||lesson==='opamp')return {endpoint:'/api/spice',payload:{id:lesson,params:{...params,...(lesson==='opamp'?{mode:presetId==='ahuja-step'?1:0}:{})},...(lesson==='opamp'?{circuit:'opamp-mos'}:{})}};
 if(lesson==='folded')return {endpoint:'/api/folded-performance',payload:{params,config:{...defaultPerformanceConfig,mode:'transient'}}};
 if(lesson==='digital')return {endpoint:'/api/digital',payload:{params:{...params,gate:0}}};
 return null;
}
export function courseValidationSignals(r:CourseValidationRequest,simulation:ReturnType<typeof courseValidationSimulation>,result:Record<string,unknown>|null,id:string):CourseSignals {
 if(simulation&&result){
  if(r.lesson==='sram'||r.presetId.startsWith('sc-integrator')){
   const d=circuitSignals(result as CircuitResult,id,coursePresets[r.lesson].find(p=>p.id===r.presetId)!.title);
   if(!d)throw Error('仿真未返回完整 TRAN 数据');return d;
  }
  const d=archivedCourseSignals(r.lesson,{id,endpoint:simulation.endpoint,payload:simulation.payload,at:String(result.at),result});
  if(!d)throw Error('仿真返回的数据无法用于课程验收');
  if(r.presetId==='continuous-sampling'){
   const samples=result.samples as {time:number;expected:number}[];
   if(!Array.isArray(samples)||samples.length!==64||samples.some(s=>!Number.isFinite(s.expected)||!Number.isFinite(s.time)))throw Error('缺少完整的 64 相解析参考');
   // Keep raw CLK/HOLD vectors; reference samples are only evaluated at their own actual phase ends.
   return {...d,params:(simulation.payload.params as Params),note:d.note+'；每相参考保存在验收条件中。'};
  }
  return d;
 }
 const d={...courseModelSignals(r.lesson,r.params),id,params:r.params};
 if(r.lesson==='dac'){
  d.nodes.push('ERROR');d.units.ERROR='V';d.rows=d.rows.map(row=>[...row,row[2]-row[1]]);
 }
 if(r.lesson==='sar'){
  // Same coherent 0.49 V peak input and phase as sarModel's 1024-point test.
  const bin=Math.min(127,Math.max(1,Math.round(r.params.fin)|1));
  d.nodes.push('ERROR');d.units.ERROR='V';d.rows=d.rows.map((row,i)=>[...row,row[1]-(.5+.49*Math.sin(2*Math.PI*bin*i/1024))]);
 }
 if(r.lesson==='architectures'){
  d.nodes.push('SAR_ERROR','NSSAR_ERROR');d.units.SAR_ERROR=d.units.NSSAR_ERROR='V';
  d.rows=d.rows.map((row,i)=>{const input=.55*Math.sin(2*Math.PI*19*i/16384);return [...row,row[1]-input,row[3]-input];});
 }
 return d;
}
export function courseValidationChecks(r:CourseValidationRequest,d:CourseSignals,result:Record<string,unknown>|null):CourseValidationCheck[] {
 const {lesson,presetId,params:p}=r,last=d.rows.at(-1)![0];
 if(lesson==='sram')return [0,1,1,0].flatMap((bit,i)=>{
  const address=['00','01','10','11'][i],window:TimingWindow={mode:'cycle',trigger:{node:'WLP',direction:'rising',threshold:'.9'},searchFrom:'40n',occurrence:i+1,start:'0',stop:'-50p',end:'event',endTrigger:{node:'SAE',direction:'rising',threshold:'.9'}};
  return [check('read-diff-'+i,address+' · 感测前 ΔBL',bit?'SBL':'SBLB',{negative:bit?'SBLB':'SBL',measure:'last',lower:'.05',window},`预期 Q=${bit}；${bit?'SBL−SBLB':'SBLB−SBL'} ≥ 50 mV，方向错误也失败。终点来自实际 SAE 边沿。`),
   check('read-latch-'+i,address+' · 锁存数据','DOUT',{measure:'last',...(bit?{lower:'1.26'}:{upper:'.54'}),window:{mode:'edge',trigger:{node:'CAP',direction:'falling',threshold:'.9'},searchFrom:'40n',occurrence:i+1,start:'100p',stop:'500p'}},`CAP 下降后 500 ps 检查预期数据 ${bit}；0.3/0.7 × 1.8 V 逻辑门限。`)];
 });
 if(presetId.startsWith('sc-integrator')){
  const precision=presetId.endsWith('12bit'),virtualLimit=precision?1/8192:.002,stepLimit=precision?1/8192:.0005;
  const samples=result?measureScIntegrator(result as CircuitResult):[];
  return [2,3,4].flatMap(cycle=>{
   const window:TimingWindow={mode:'cycle',trigger:{node:'PHI2',direction:'rising',threshold:'.9'},searchFrom:'0',occurrence:cycle,start:'0',stop:'-50n',end:'opposite'};
   const previous=samples[cycle-2],sample=samples[cycle-1],target=previous&&sample?previous.output+sample.ideal:NaN;
   return [errorCheck('sc-virtual-'+cycle,`φ2 第 ${cycle} 相 · 虚地误差`,'SUM',0,virtualLimit,window,'参考 SUM−VCM=0 V；使用实际 PHI2 下降阈值前 50 ns，包含有限增益静态误差。','VCM'),
    errorCheck('sc-step-'+cycle,`φ2 第 ${cycle} 相 · 输出步进误差`,'OUT',target,stepLimit,window,'参考为上一完整积分相末 OUT − (Cs/Cf)·(VIN−VCM)。Cs/Cf 来自电路，输入来自对应采样相；不使用本相输出尾值作参考。')];
  });
 }
 if(presetId==='continuous-sampling'){
  const samples=result?.samples as {time:number;expected:number}[]|undefined;
  return Array.from({length:64},(_,i)=>errorCheck('sample-'+i,`采集相 ${i+17} · 解析误差`,'HOLD',samples?.[i]?.expected??NaN,20e-6,
   {mode:'cycle',trigger:{node:'CLK',direction:'rising',threshold:'.9'},searchFrom:'0',occurrence:i+17,start:'0',stop:'-1p',end:'opposite'},'参考考虑初始电压、实际时钟边沿与连续正弦积分。20 µV 是求解与解析的一致性限值。'));
 }
 if(lesson==='intro')return [errorCheck('rc-end','RC 相末误差','OUT',p.amplitude,.003*p.amplitude,{mode:'edge',trigger:{node:'IN',direction:'rising',threshold:String(p.amplitude/2)},searchFrom:'0',occurrence:1,start:'0',stop:String(6*p.r*p.c*1e-9)},'目标为独立输入阶跃幅值；6τ 后残差应低于 0.3%。'),
  check('rc-settle','1% 建立时间','OUT',{measure:'settlingTarget',target:{value:String(p.amplitude),band:String(.01*p.amplitude),hold:String(.5*p.r*p.c*1e-9)},upper:String(4.7*p.r*p.c*1e-9),window:{mode:'edge',trigger:{node:'IN',direction:'rising',threshold:String(p.amplitude/2)},searchFrom:'0',occurrence:1,start:'0',stop:String(6*p.r*p.c*1e-9)}},'从实际输入边沿计时，1% 容差须连续保持 0.5τ；目标建立时间 ≤ 4.7τ。')];
 if(lesson==='device')return [check('id','高栅压漏电流','ID',{kind:'current',measure:'last',lower:'.0009',upper:'.0013',window:windowRange('1.19','1.2')},'VGS=1.2 V、VDS=0.9 V、W/L=20 的练习电流规格；改变尺寸可能未达标。')];
 if(lesson==='bias')return [check('balance','零点附近平均差分电流','IMIRROR',{kind:'current',measure:'mean',lower:'-1u',upper:'1u',window:windowRange('-.01','.01')},'参考为平衡差分对的零电流，允许镜像误差造成 ±1 µA 的系统偏差。')];
 if(lesson==='mos')return [check('swing','稳态输出峰峰值','OUT',{measure:'p2p',lower:'.04',upper:'.3',window:windowRange('10u','20u')},'跳过首周期；窗口覆盖 100 kHz 输入的一个完整周期。')];
 if(lesson==='folded'||lesson==='opamp')return [errorCheck('settle','闭环末端 DC 目标误差',d.positive,d.reference?.value??NaN,.0001,windowRange('1u',lesson==='opamp'?21e-6:5e-6),'阶跃后独立 DC 求解作为参考，绝不将当前 TRAN 尾值定义成目标。',d.negative)];
 if(lesson==='noise'){
  const a=p.amplitude/1000,c=p.cubic,g=p.gain,expected=Math.abs(g)*Math.sqrt(a*a/2-3*c*a**4/4+5*c*c*a**6/16);
  return [check('rms','非线性正弦 RMS','OUT',{measure:'rms',lower:String(expected*.995),upper:String(expected*1.005),window:windowRange(0,last)},'参考 G·sqrt(A²/2−3a₃A⁴/4+5a₃²A⁶/16)，容差 ±0.5%；窗口为 8 个整周期。')];
 }
 if(lesson==='comparator')return [errorCheck('decision','时限内正确方向判决','VDIFF',p.vdiff===0?NaN:Math.sign(p.vdiff)*.5,.005,windowRange(0,last),'参考方向来自真实差分输入，不是含失调后的再生方向；输入为零时无唯一正确判决。')];
 if(lesson==='dac')return [check('error-max','全码最大误差','ERROR',{measure:'max',upper:String(1/256),lower:String(-1/256),window:windowRange(0,255)},'相对 D/256 的理想电压，允许 ±1 LSB。'),check('error-min','全码最小误差','ERROR',{measure:'min',lower:String(-1/256),upper:String(1/256),window:windowRange(0,255)},'与最大误差共同约束全码范围，保留正负误差。')];
 if(lesson==='sar')return [check('sar-rms','量化后输入误差 RMS','ERROR',{measure:'rms',upper:String(1/256),window:windowRange(0,last)},'同一相干输入的逐样本误差；1 V 满量程、8 bit 的 1 LSB。')];
 if(lesson==='architectures')return ['SAR_ERROR','NSSAR_ERROR'].map(n=>check(n,n+' RMS',n,{measure:'rms',upper:String(2/64),window:windowRange(0,last)},'共同正弦输入；2 LSB 宽松时域预算，不替代带内 SNDR 或抽取滤波验收。'));
 if(lesson==='delta')return [check('delta-mean','码流均值误差','OUT',{measure:'mean',lower:String(p.dc-2/d.rows.length),upper:String(p.dc+2/d.rows.length),window:windowRange(0,last)},'参考输入 DC；容差 2/N，覆盖有限记录与积分器边界残差。')];
 const threshold=String(p.vdd/2);
 return [check('vol','输入升高后的 VOL','Y',{measure:'last',lower:'0',upper:String(.3*p.vdd),window:{mode:'edge',trigger:{node:'A',direction:'rising',threshold},searchFrom:'0',occurrence:1,start:'1n',stop:'2n'}},'从实际输入上升沿起，2 ns 后检查低电平。'),
  check('voh','输入降低后的 VOH','Y',{measure:'last',lower:String(.7*p.vdd),upper:String(p.vdd),window:{mode:'edge',trigger:{node:'A',direction:'falling',threshold},searchFrom:'0',occurrence:1,start:'1n',stop:'2n'}},'从实际输入下降沿起，2 ns 后检查高电平。')];
}
export function evaluateCourseValidation(d:CourseSignals,checks:CourseValidationCheck[]) {
 const readings:CourseValidationReading[]=checks.map(c=>{
  const measured=courseMeasurement(d,c.spec);
  return {...c,metric:c.unavailableReason?{value:null,unit:measured.metric.unit,message:c.unavailableReason}:measured.metric,window:measured.window,xUnit:measured.xUnit,status:c.unavailableReason?'unavailable':measured.status==='pass'?'pass':measured.status==='fail'?'fail':'unavailable'};
 });
 return {checks:readings,status:readings.some(c=>c.status==='fail')?'fail' as const:readings.length&&readings.every(c=>c.status==='pass')?'pass' as const:'unavailable' as const};
}

function archivedParams(raw:unknown):Params {
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('历史课程参数无效');
 const entries=Object.entries(raw);
 if(!entries.length||entries.length>100||entries.some(([key,value])=>!key||key.length>100||typeof value!=='number'||!Number.isFinite(value)))throw Error('历史课程参数无效');
 return Object.fromEntries(entries);
}

function archivedRequest(raw:unknown):CourseValidationRequest {
 const request=raw as CourseValidationRequest;
 if(!request||!lessonIds.includes(request.lesson)||typeof request.presetId!=='string'||!request.presetId||request.presetId.length>100||!['nominal','current'].includes(request.paramsMode))throw Error('历史课程验收请求无效');
 // A historical nominal value is a saved condition, independent of today's defaults and slider bounds.
 return {lesson:request.lesson,presetId:request.presetId,paramsMode:request.paramsMode,params:archivedParams(request.params)};
}

function archivedPreset(raw:unknown,id:string):CoursePreset {
 const preset=raw as CoursePreset;
 if(!preset||preset.id!==id||!['ngspice','behavioral'].includes(preset.engine)||
  ['id','title','description','criterion','limitations'].some(key=>typeof preset[key as keyof CoursePreset]!=='string'||String(preset[key as keyof CoursePreset]).length>8000))throw Error('历史课程验收规格无效');
 return {id:preset.id,title:preset.title,engine:preset.engine,description:preset.description,criterion:preset.criterion,limitations:preset.limitations};
}

function archivedReading(raw:CourseValidationReading,check:CourseValidationCheck):CourseValidationReading {
 const metric=raw.metric,window=raw.window;
 if(!metric||(metric.value!==null&&(typeof metric.value!=='number'||!Number.isFinite(metric.value)))||
  typeof metric.unit!=='string'||metric.unit.length>40||typeof metric.message!=='string'||metric.message.length>8000||
  typeof raw.xUnit!=='string'||raw.xUnit.length>40||!['pass','fail','unavailable'].includes(raw.status))throw Error('历史课程测量结果无效');
 if(window&&(!Number.isFinite(window.start)||!Number.isFinite(window.stop)||window.start>=window.stop||
  window.edge!==undefined&&!Number.isFinite(window.edge)||window.endEdge!==undefined&&!Number.isFinite(window.endEdge)))throw Error('历史课程测量窗口无效');
 const lower=check.spec.lower.trim()?parseEngineering(check.spec.lower):null;
 const upper=check.spec.upper.trim()?parseEngineering(check.spec.upper):null;
 if(lower!==null&&upper!==null&&lower>upper)throw Error('历史课程目标下限大于上限');
 const status=check.unavailableReason||metric.value===null?'unavailable':
  lower===null&&upper===null?'unavailable':(lower===null||metric.value>=lower)&&(upper===null||metric.value<=upper)?'pass':'fail';
 if(raw.status!==status)throw Error('历史课程判定与保存的测量值、目标不一致');
 return {...check,metric:{value:metric.value,unit:metric.unit,message:metric.message},...(window?{window:{...window}}:{}),xUnit:raw.xUnit,status};
}

/** Validate saved conditions without reapplying the current defaults or replacing the original specification. */
export function validateCourseValidationReport(raw:unknown):CourseValidationReport {
 const r=raw as CourseValidationReport,d=r?.data;
 if(r?.version!==1||typeof r.id!=='string'||r.id.length>100||!Number.isFinite(Date.parse(r.at))||
  !d||!['time','cycle','dc','code'].includes(d.axis)||!['模型','ngspice'].includes(d.source)||!Array.isArray(d.nodes)||!d.nodes.length||d.nodes.length>100||
  new Set(d.nodes).size!==d.nodes.length||d.nodes.some(n=>typeof n!=='string'||!['V','A'].includes(d.units?.[n]))||
  !Array.isArray(d.rows)||d.rows.length<2||d.rows.length>1000000||d.rows.some((row,i)=>!Array.isArray(row)||row.length!==d.nodes.length+1||row.some(v=>!Number.isFinite(v))||(i>0&&row[0]<=d.rows[i-1][0]))||
  !Array.isArray(r.checks)||!r.checks.length||r.checks.length>80||typeof r.log!=='string'||typeof r.netlist!=='string')throw Error('课程验收快照无效');
 const request=archivedRequest(r.request),preset=archivedPreset(r.preset,request.presetId);
 if(d.params!==undefined)archivedParams(d.params);
 const provenance=r.provenance===undefined?undefined:validateSimulationProvenance(r.provenance);
 const sameMeasurements=!provenance||provenance.measurementVersion===simulationProtocols.measurement;
 const seen=new Set<string>();
 const checks=r.checks.map(c=>{
  if(!c||typeof c.id!=='string'||!c.id||c.id.length>100||seen.has(c.id)||typeof c.title!=='string'||typeof c.explanation!=='string')throw Error('课程验收条件无效');
  seen.add(c.id);
  const spec={...validateCourseMeasurementSettings({version:1,source:d.id,spec:c.spec}).spec,id:c.id};
  if(c.unavailableReason!==undefined&&typeof c.unavailableReason!=='string')throw Error('课程验收诊断无效');
  return {id:c.id,title:c.title,explanation:c.explanation,spec,...(c.unavailableReason?{unavailableReason:c.unavailableReason}:{})};
 });
 let evaluated:ReturnType<typeof evaluateCourseValidation>;
 if(sameMeasurements)evaluated=evaluateCourseValidation(d,checks);
 else {
  const readings=r.checks.map((reading,i)=>archivedReading(reading,checks[i]));
  evaluated={checks:readings,status:readings.some(c=>c.status==='fail')?'fail':readings.every(c=>c.status==='pass')?'pass':'unavailable'};
 }
 return {...r,request,preset,...evaluated,...(provenance?{provenance}:{})};
}
