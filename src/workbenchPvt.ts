import type { SimulationProvenance } from './simulationProvenance.ts';
import { compileSchematic, educationalMosParameters, parseEngineering, validateSchematic } from './schematic.ts';
import { defaultExperiment, validateExperiment } from './workbenchExperiment.ts';
import type { OutputSpec } from './workbenchExperiment.ts';
import { computeOutput } from './workbenchWaveforms.ts';
import type { Analysis, CircuitResult, Schematic } from './schematic.ts';
import { compileNoise, defaultNoiseConfig } from './noise.ts';
import { validateCalculations, type CalcDefinition } from './waveCalculationSpec.ts';
import type { BatchMeasurement } from './batchCalculations.ts';
import { foldedWorkbenchExample } from './foldedWorkbench.ts';

import { checkedMismatchRules,conditionMontePlan,maxMismatchJobs,type MismatchSampling } from './pvtMismatch.ts';
import type { MonteRule } from './monteCarloConfig.ts';
import { physicalGeometry, validatePhysicalMapping, validatePhysicalSampleSet } from './physicalSamples.ts';
import type { PhysicalMapping, PhysicalSampleSet } from './physicalSamples.ts';

export const pvtModelVersion='Signal Lab EDU MOS1 PVT v1';
export const corners=['TT','SS','FF','SF','FS'] as const;
export type Corner=typeof corners[number];
export type PvtKind='gain'|'noise'|'offset'|'configured';
export type ConfiguredMetric={analysis:Analysis;output:OutputSpec;order:'min'|'max'|'abs'};
export const pvtMetrics={gain:{name:'低频差分增益',unit:'dB'},noise:{name:'输入参考积分噪声',unit:'µV RMS'},offset:{name:'输入失调',unit:'mV'},configured:{name:'已有分析与测量',unit:''}};
export const speeds={
 T:{kp:1,threshold:0},S:{kp:0.85,threshold:0.025},F:{kp:1.15,threshold:-0.025},
} as const;
export type PvtBench={physicalMapping?:PhysicalMapping;mismatchRules?:MonteRule[];limits?:{lower:string;upper:string};calculations?:CalcDefinition[];configured?:ConfiguredMetric;name:string;graph:Schematic;kind:PvtKind;supply:string;source:string;positive:string;negative:string;start:string;stop:string;resolution:string;kfN:string;kfP:string};
export type PvtPlan={physicalSamples?:PhysicalSampleSet;sampling?:MismatchSampling;name:string;corners:Corner[];voltages:number[];temperatures:number[];benches:PvtBench[]};
export type PvtTest=Omit<PvtBench,'graph'> & {circuit:string};
export type PvtCondition={corner:Corner;voltage:number;temperature:number};
export type PvtRow={sample?:number;calculations?:BatchMeasurement[];condition:number;bench:number;state:'waiting'|'running'|'done'|'failed'|'invalid'|'stopped'|'interrupted';value?:number;unit?:string;error?:string;runId?:string};
export type SampleTarget={condition:number;through:number};
export type SampleRound={at:string;targets:SampleTarget[]};
export type PvtReport={physicalSamples?:PhysicalSampleSet;provenance?:SimulationProvenance;samplingProtocol?:string;rounds?:SampleRound[];sampling?:MismatchSampling;name:string;modelVersion:string;buildId:string;tests:PvtTest[];conditions:PvtCondition[];rows:PvtRow[]};
export const pvtMaxJobs=216;
export function foldedPvtPlan():PvtPlan{
 const graph=foldedWorkbenchExample();
 // A fixed, visible geometry difference is shared by all three fixtures and every condition.
 const input=graph.devices.find(d=>d.id==='M1')!;
 input.values.w=String(parseEngineering(input.values.w)*1.01);
 // High-side bias fixtures hold a gate-to-supply drop when the supply changes.
 const vdd=parseEngineering(graph.devices.find(d=>d.id==='VDD')!.values.dc);
 for(const id of ['VBP','VBPC']){
  const bias=graph.devices.find(d=>d.id===id)!;
  bias.values.dc=String(parseEngineering(bias.values.dc)-vdd);
  graph.labels!.find(l=>l.anchor.device===id&&l.anchor.pin==='n')!.name='VDD';
 }
 graph.title='折叠运放 · M1 宽度 +1%';
 const common={graph,supply:'VDD',source:'VOS',positive:'OUTP',negative:'OUTN',kfN:'0',kfP:'0'};
 return {name:'全差分折叠运放 PVT',corners:['TT','SS','FF'],voltages:[3,3.3,3.6],temperatures:[-40,27,85],benches:[
  {...common,name:'差分增益',kind:'gain',start:'1',stop:'100meg',resolution:'20'},
  {...common,name:'带内噪声',kind:'noise',start:'10',stop:'1meg',resolution:'20'},
  {...common,name:'输入失调',kind:'offset',start:'-20m',stop:'20m',resolution:'50u'},
 ]};
}
function checkedName(value:unknown,max=80){
 if(typeof value!=='string'||!value.trim()||value.length>max)throw Error('请填写有效名称或数值');
 return value.trim();
}
function axis(raw:unknown,min:number,max:number,label:string){
 if(!Array.isArray(raw)||!raw.length||raw.length>32||raw.some(n=>typeof n!=='number'||!Number.isFinite(n)||n<min||n>max)||new Set(raw).size!==raw.length)
  throw Error(label+'需填写互异的数值，范围 '+min+' 至 '+max);
 return raw as number[];
}
export function pvtConditions(plan:Pick<PvtPlan,'corners'|'voltages'|'temperatures'>):PvtCondition[]{
 return plan.corners.flatMap(corner=>plan.voltages.flatMap(voltage=>plan.temperatures.map(temperature=>({corner,voltage,temperature}))));
}
export function validatePvtPlan(raw:unknown):PvtPlan{
 const p=raw as PvtPlan;
 if(!p||!Array.isArray(p.corners)||!p.corners.length||p.corners.some(c=>!corners.includes(c))||new Set(p.corners).size!==p.corners.length)throw Error('请选择有效且互异的工艺角');
 const name=checkedName(p.name),voltages=axis(p.voltages,0,100,'电源电压 / V'),temperatures=axis(p.temperatures,-55,150,'温度 / °C');
 if(!Array.isArray(p.benches)||!p.benches.length||p.benches.length>8)throw Error('矩阵需包含 1 至 8 个测试台');
 if(p.corners.length*voltages.length*temperatures.length*p.benches.length>pvtMaxJobs)throw Error('每批最多 '+pvtMaxJobs+' 个求解任务');
 let sampling:MismatchSampling|undefined;
 if(p.sampling!==undefined){
  const s=p.sampling;
  if(!s||!Number.isInteger(s.count)||s.count<2||s.count>1000||!Number.isInteger(s.seed)||s.seed<0||s.seed>0xffffffff)throw Error('每条件需要 2–1000 个样本及 32 位非负整数种子。');
  sampling={count:s.count,seed:s.seed};
  if(p.corners.length*voltages.length*temperatures.length*p.benches.length*s.count>maxMismatchJobs)throw Error('联合批次最多 '+maxMismatchJobs+' 次求解。');
 }
 const physicalSamples=p.physicalSamples===undefined?undefined:validatePhysicalSampleSet(p.physicalSamples);
 if(physicalSamples&&!sampling)throw Error('共享物理样本需要先启用失配蒙特卡洛');
 const benches=p.benches.map(b=>{
  if(!b||!Object.hasOwn(pvtMetrics,b.kind))throw Error('测试类型无效');
  const bench:PvtBench={name:checkedName(b.name),kind:b.kind,graph:validateSchematic(b.graph),supply:checkedName(b.supply),source:checkedName(b.source),
   positive:checkedName(b.positive),negative:checkedName(b.negative),start:checkedName(b.start),stop:checkedName(b.stop),resolution:checkedName(b.resolution),kfN:checkedName(b.kfN),kfP:checkedName(b.kfP)};
  if(bench.kind==='configured'){
   const config=b.configured;
   if(!config?.analysis||!config.output||!['min','max','abs'].includes(config.order))throw Error('请选择已有分析、输出及最差方向');
   const setup=defaultExperiment(bench.graph);
   const valid=validateExperiment({...setup,version:4,outputs:[config.output],analyses:setup.analyses.map(a=>a.analysis.kind===config.analysis.kind?{enabled:true,analysis:config.analysis}:a)});
   const analysis=valid.analyses.find(a=>a.analysis.kind===config.analysis.kind)?.analysis;
   if(!analysis)throw Error('分析类型无效');
   if(analysis.kind==='dc'&&analysis.source===bench.supply)throw Error('同一电源不能同时用作 PVT 电压轴和 DC 扫描源');
   bench.configured={analysis,output:valid.outputs[0],order:config.order};
  }
  if(b.calculations!==undefined){
   const kind=bench.configured?.analysis.kind??(bench.kind==='offset'?'dc':'ac');
   bench.calculations=validateCalculations(b.calculations);
   if(bench.calculations.some(d=>d.analysis!==kind||bench.kind==='noise'))throw Error('表达式分析类型与 PVT 测试台不匹配');
  }
  if(sampling){
   if(physicalSamples)bench.physicalMapping=validatePhysicalMapping(physicalSamples,b.physicalMapping,bench.graph);
   else bench.mismatchRules=checkedMismatchRules(sampling,b.mismatchRules);
   if(b.limits){
    const {lower,upper}=b.limits;
    if(typeof lower!=='string'||typeof upper!=='string'||lower.length>40||upper.length>40)throw Error('主指标限值格式无效');
    const low=lower.trim()?parseEngineering(lower):-Infinity,high=upper.trim()?parseEngineering(upper):Infinity;
    if(low>high)throw Error('主指标验收下限不能高于上限');
    bench.limits={lower:lower.trim(),upper:upper.trim()};
   }
  }
  const sources=bench.graph.devices.filter(d=>d.kind==='V');
  if(!sources.some(d=>d.id===bench.supply)||bench.kind!=='configured'&&(!sources.some(d=>d.id===bench.source)||bench.supply===bench.source))throw Error(bench.name+' 需要两个不同的独立电压源作为电源与输入');
  const job=pvtJob(bench,{corner:'TT',voltage:voltages[0],temperature:temperatures[0]});
  if(sampling&&!physicalSamples)conditionMontePlan(job.graph,sampling,bench.mismatchRules!);
  const compiled=job.noise?compileNoise(job.graph,job.noise):compileSchematic(job.graph);
  if(compiled.errors.length)throw Error(bench.name+' · '+compiled.errors.join('、'));
  if(bench.kind!=='configured'&&(bench.positive===bench.negative||!compiled.nodes.includes(bench.positive)||(bench.negative!=='0'&&!compiled.nodes.includes(bench.negative))))throw Error(bench.name+' 的输出节点无效');
  return bench;
 });
 if(new Set(benches.map(b=>b.name)).size!==benches.length)throw Error('每个测试台需要不同的名称');
 if(physicalSamples){
  const geometry=JSON.stringify(physicalGeometry(benches[0].graph,benches[0].physicalMapping!));
  if(benches.some(b=>JSON.stringify(physicalGeometry(b.graph,b.physicalMapping!))!==geometry))throw Error('同一物理器件在各测试台需使用相同类型、W/L、nf、m 及标称 VTO/KP');
 }
 return {name,benches,...(physicalSamples&&{physicalSamples}),...(sampling&&{sampling}),corners:[...p.corners],voltages,temperatures};
}
export function pvtJob(bench:PvtBench,condition:PvtCondition){
 const graph=structuredClone(bench.graph),{corner,temperature,voltage}=condition;
 graph.temperatureC=temperature;
 graph.analysis=bench.configured?.analysis??{...graph.analysis,kind:bench.kind==='offset'?'dc':'ac',source:bench.source,start:bench.start,stop:bench.stop,
  ...(bench.kind==='offset'?{step:bench.resolution}:{points:bench.resolution})};
 if(!bench.configured)for(const d of [...graph.devices,...(graph.definitions??[]).flatMap(def=>def.devices)])if(d.kind==='V'||d.kind==='I'){
  d.values.ac='0';d.values.phase='0';
 }
 const supply=graph.devices.find(d=>d.id===bench.supply)!,input=graph.devices.find(d=>d.id===bench.source)!;
 supply.values.dc=String(voltage);supply.values.wave='DC';
 if(!bench.configured)input.values.ac='1';
 if(corner!=='TT'){
  for(const {path,device} of compileSchematic(graph).mosDevices){
   const kind=device.kind as 'NMOS'|'PMOS',model=educationalMosParameters[kind];
   const speed=speeds[corner[kind==='NMOS'?0:1] as keyof typeof speeds],prior=graph.mosOverrides?.[path];
   graph.version=4;graph.mosOverrides??={};
   graph.mosOverrides[path]={vto:(prior?.vto??model.vto)+(kind==='NMOS'?1:-1)*speed.threshold,kp:(prior?.kp??model.kp)*speed.kp};
  }
 }
 const noise=bench.kind==='noise'?{...defaultNoiseConfig(bench.source,bench.positive,bench.negative),start:bench.start,stop:bench.stop,points:bench.resolution,kfN:bench.kfN,kfP:bench.kfP}:undefined;
 return {graph,noise};
}
export function pvtWave(result:CircuitResult,test:Pick<PvtTest,'kind'|'positive'|'negative'|'configured'>){
 if(test.configured)return computeOutput(result,test.configured.output).points;
 if(test.kind==='noise')return (result.noise?.rows??[]).map(([x,,y])=>({x,y:y===null?null:y*1e9}));
 const pos=result.nodes.indexOf(test.positive),neg=result.nodes.indexOf(test.negative);
 if(pos<0||neg<0&&test.negative!=='0')throw Error('归档结果缺少测试节点');
 return result.rows.map(row=>{
  if(test.kind==='offset')return {x:row[0],y:row[1+pos]-(neg<0?0:row[1+neg])};
  const re=row[1+2*pos]-(neg<0?0:row[1+2*neg]),im=row[2+2*pos]-(neg<0?0:row[2+2*neg]),mag=Math.hypot(re,im);
  return {x:row[0],y:mag>0?20*Math.log10(mag):null};
 });
}
export function pvtMeasure(result:CircuitResult,test:PvtTest|PvtBench):number{
 if(test.configured){const m=computeOutput(result,test.configured.output);if(m.value===null||m.status==='unavailable'||!Number.isFinite(m.value))throw Error(m.message||'配置指标不可测');return m.value;}
 if(test.kind==='noise'){
  const rms=result.noise?.engineInputRms;
  if(rms==null||!Number.isFinite(rms))throw Error('积分频带内的输入参考噪声不可用');
  return rms*1e6;
 }
 const wave=pvtWave(result,test);
 if(test.kind==='gain'){
  if(wave[0]?.y==null||!Number.isFinite(wave[0].y))throw Error('起始频率的差分增益不可用');
  return wave[0].y;
 }
 const roots:number[]=[];
 wave.forEach(({x,y},i)=>{
  if(y===null||!Number.isFinite(y))throw Error('DC 差分输出不可用');
  if(y===0)roots.push(x);
  else if(i){const prev=wave[i-1];if(prev.y!==null&&prev.y*y<0)roots.push(prev.x-prev.y*(x-prev.x)/(y-prev.y));}
 });
 if(roots.length!==1)throw Error(roots.length?'DC 扫描内存在多个零点或零平台':'DC 扫描未括住输出差分零点');
 return roots[0]*1000;
}
export function worstPvtRow(report:PvtReport,bench:number){
 const kind=report.tests[bench].kind;
 const order=report.tests[bench].configured?.order??(kind==='gain'?'min':kind==='offset'?'abs':'max');
 const score=(n:number)=>order==='min'?-n:order==='abs'?Math.abs(n):n;
 return report.rows.filter(r=>r.bench===bench&&r.state==='done'&&Number.isFinite(r.value))
  .reduce<PvtRow|undefined>((worst,r)=>!worst||score(r.value!)>score(worst.value!)?r:worst,undefined);
}
