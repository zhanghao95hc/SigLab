import { validateSimulationProvenance, type SimulationProvenance } from './simulationProvenance.ts';
import { compileSchematic, educationalMosParameters, parseEngineering, validateSchematic } from './schematic.ts';
import type { Analysis, CircuitResult, Schematic } from './schematic.ts';
import { nominalGraph, validateExperiment } from './workbenchExperiment.ts';
import type { ExperimentSetup, OutputSpec } from './workbenchExperiment.ts';
import { validateMonteCarlo } from './monteCarloConfig.ts';
import type { MonteRule } from './monteCarloConfig.ts';
import { computeOutput, defaultOutput, outputMetricMessage } from './workbenchWaveforms.ts';

import { validateBatchMeasurements, type BatchMeasurement } from './batchCalculations.ts';
import type { CalcDefinition } from './waveCalculationSpec.ts';
export const monteAlgorithm='signal-lab-mc-v1' as const;
export type MonteParameter={key:string;label:string;unit:string;nominal:number};
export type MonteCriterion={spec:OutputSpec;analysis:Analysis['kind']};
export type MonteMetric={value:number|null;unit:string;status:'pass'|'fail'|'info'|'unavailable';message:string};
export type MonteJob={analysis:Analysis['kind'];state:'done'|'failed';error?:string;log?:string;truncated?:boolean;runId?:string};
export type MonteSample={calculations?:BatchMeasurement[];index:number;state:'planned'|'running'|'done'|'invalid'|'failed'|'stopped';values:number[];metrics:MonteMetric[];jobs:MonteJob[];error?:string};
export type MonteReport={provenance?:SimulationProvenance;format:'signal-lab-monte-carlo';version:1;algorithm:typeof monteAlgorithm;id:string;at:string;updatedAt:string;buildId:string;courseVersion:string;engineVersion:string;state:'running'|'complete'|'stopped'|'interrupted';graph:Schematic;setup:ExperimentSetup;parameters:MonteParameter[];criteria:MonteCriterion[];samples:MonteSample[]};
type ResolvedRule={rule:MonteRule;keys:string[];spread:number};
export type MontePlan={graph:Schematic;setup:ExperimentSetup;parameters:MonteParameter[];criteria:MonteCriterion[];analyses:Analysis[];rules:ResolvedRule[]};

// Counter-keyed streams make the prefix independent of sample count, execution order and failures.
export function monteUnit(seed:number,index:number,ruleId:string,key:string,distribution:'normal'|'uniform'){
 let h=(2166136261^seed)>>>0;for(const ch of `${monteAlgorithm}|${index}|${ruleId}|${key}`){h^=ch.charCodeAt(0);h=Math.imul(h,16777619)>>>0;}
 const random=()=>{h=(h+0x6D2B79F5)>>>0;let t=h;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return(((t^(t>>>14))>>>0)+.5)/4294967296;};
 return distribution==='uniform'?2*random()-1:Math.sqrt(-2*Math.log(random()))*Math.cos(2*Math.PI*random());
}
function variableUnit(setup:ExperimentSetup,name:string,graph:Schematic){
 const units=new Set(setup.variables.find(v=>v.name===name)?.targets.map(target=>{const[id,field]=target.split('.'),kind=graph.devices.find(d=>d.id===id)?.kind;
  if(['w','l'].includes(field))return'm';if(['delay','rise','fall','width','period'].includes(field))return's';if(field==='frequency')return'Hz';if(field==='phase')return'°';if(['ron','roff'].includes(field))return'Ω';if(['vt','vh'].includes(field))return'V';if(field==='value')return kind==='R'?'Ω':kind==='C'?'F':kind==='L'?'H':'SI';return kind==='V'?'V':kind==='I'?'A':'SI';
 }));return units.size===1?[...units][0]:'SI';
}
export function createMontePlan(input:Schematic,raw:ExperimentSetup):MontePlan{
 const setup=validateExperiment(raw),config=validateMonteCarlo(setup.monteCarlo);if(!config.enabled)throw Error('请先启用蒙特卡洛');if(setup.sweep.enabled)throw Error('蒙特卡洛与参数扫描互斥，请关闭参数扫描');if(!config.rules.length)throw Error('请添加至少一条扰动规则');
 const graph=nominalGraph(input,setup),compiled=compileSchematic(graph),analyses=setup.analyses.filter(a=>a.enabled).map(a=>a.analysis);if(!analyses.length)throw Error('至少启用一种分析');
 for(const analysis of analyses){const c=compileSchematic({...graph,analysis});if(c.errors.length)throw Error(c.errors.join('；'));}
 const parameters:MonteParameter[]=[],columns=new Map<string,MonteParameter>(),rules:ResolvedRule[]=[];
 const add=(p:MonteParameter)=>{if(!columns.has(p.key)){columns.set(p.key,p);parameters.push(p);}};
 for(const rule of config.rules){const spread=parseEngineering(rule.spread);if(spread<0||spread>(rule.parameter==='vto'?1:rule.scale==='absolute'?1e6:100))throw Error('扰动幅度超出范围：VTO ≤1 V，相对幅度 ≤100%');const keys:string[]=[];
  if(rule.parameter==='variable'){
   const variable=setup.variables.find(v=>v.name===rule.target);if(!variable)throw Error('扰动变量不存在：'+rule.target);if(variable.targets.some(t=>['nf','m'].includes(t.split('.')[1])))throw Error('nf / m 是整数，不能连续随机扰动；请改用 W/L 或模型参数');
   const nominal=parseEngineering(variable.value);if(nominal===0&&spread>0&&rule.scale==='relative')throw Error('零标称变量不能使用百分比扰动，请改用绝对量');
   const key='var:'+variable.name;keys.push(key);add({key,label:variable.name,unit:variableUnit(setup,variable.name,graph),nominal});
  }else{
   const matches=compiled.mosDevices.filter(m=>rule.target==='@ALL'||rule.target==='@NMOS'&&m.device.kind==='NMOS'||rule.target==='@PMOS'&&m.device.kind==='PMOS'||m.path===rule.target).sort((a,b)=>a.path.localeCompare(b.path));if(!matches.length)throw Error('没有匹配的 MOS 实例：'+rule.target);
   if(rule.parameter==='vto'&&rule.scale!=='absolute'||rule.parameter==='kp'&&rule.scale!=='relative')throw Error('VTO 使用绝对电压扰动，KP 使用相对百分比扰动');
   for(const mos of matches){const key=`mos:${mos.path}:${rule.parameter}`,base=educationalMosParameters[mos.device.kind as 'NMOS'|'PMOS'];keys.push(key);add({key,label:`${mos.path} · ${rule.parameter.toUpperCase()}`,unit:rule.parameter==='vto'?'V':'A/V²',nominal:graph.mosOverrides?.[mos.path]?.[rule.parameter]??base[rule.parameter]});}
  }
  rules.push({rule,spread,keys});
 }
 if(parameters.length*config.count>250000)throw Error('样本数 × 参数列超过 250000，请减少样本数或扰动范围');
 const specs=setup.outputs.length?setup.outputs:[defaultOutput(compiled.nodes.at(-1)!)],criteria:MonteCriterion[]=specs.map(spec=>{
  const needsTran=!!spec.window||spec.measure==='rise'||spec.measure==='settling'||spec.measure==='settlingTarget'||spec.measure==='endError';
  const preferred=needsTran?'tran':spec.kind==='gain'||spec.measure==='bandwidth'?'ac':spec.measure==='zero'?'dc':analyses[0].kind;
  const analysis=config.assignments.find(a=>a.outputId===spec.id)?.analysis||preferred;if(!analyses.some(a=>a.kind===analysis))throw Error(`${spec.label} 需要启用或指定 ${analysis.toUpperCase()} 分析`);
  if(spec.kind==='gain'&&analysis!=='ac')throw Error(spec.label+' 的电压增益需要 AC 分析');
  if(spec.kind==='mos'&&(!compiled.mosDevices.some(m=>m.path===spec.positive)||!Object.hasOwn({id:1,gm:1,gds:1,gmbs:1,von:1,vdsat:1,vgs:1,vds:1,vbs:1},spec.reference)||spec.measure!=='last'))throw Error(spec.label+' 的 MOS 路径、参数或测量方式无效');
  if(spec.measure==='zero'&&(analysis!=='dc'||spec.kind!=='voltage'||graph.devices.find(d=>d.id===analyses.find(a=>a.kind===analysis)!.source)?.kind!=='V'))throw Error(spec.label+' 的零交点需要 DC 电压源扫描及电压输出');
  if(needsTran&&analysis!=='tran')throw Error(spec.label+' 的时序测量需要 TRAN 分析');
  const lo=spec.lower.trim()?parseEngineering(spec.lower):null,hi=spec.upper.trim()?parseEngineering(spec.upper):null;if(lo!==null&&hi!==null&&lo>hi)throw Error(spec.label+' 的目标下限大于上限');
  return{spec:structuredClone(spec),analysis};
 });
 return{graph,setup,parameters,criteria,analyses,rules};
}
export function monteValues(plan:MontePlan,index:number){
 const config=plan.setup.monteCarlo!;if(!Number.isInteger(index)||index<1||index>config.count)throw Error('样本编号超出批次范围');const delta=new Map<string,number>();
 for(const {rule,keys,spread}of plan.rules)for(const key of keys){const z=monteUnit(config.seed,index,rule.id,rule.scope==='shared'?'shared':key,rule.distribution),nominal=plan.parameters.find(p=>p.key===key)!.nominal,change=rule.scale==='absolute'?spread*z:nominal*spread/100*z;delta.set(key,(delta.get(key)||0)+change);}
 return plan.parameters.map(p=>p.nominal+(delta.get(p.key)||0));
}
export function monteGraph(graph:Schematic,setup:ExperimentSetup,parameters:MonteParameter[],values:number[]):Schematic{
 if(values.length!==parameters.length||values.some(v=>!Number.isFinite(v)))throw Error('样本参数列不完整或发生数值溢出');const next=structuredClone(graph),config=structuredClone(setup);
 parameters.forEach((p,i)=>{if(p.key.startsWith('var:')){const name=p.key.slice(4),variable=config.variables.find(v=>v.name===name);if(!variable)throw Error('历史变量绑定缺失');variable.value=String(values[i]);}else{const [,path,field]=p.key.split(':');next.version=4;next.mosOverrides??={};next.mosOverrides[path]={...next.mosOverrides[path],[field]:values[i]};}});
 return nominalGraph(next,config);
}
export function monteMetric(result:CircuitResult,criterion:MonteCriterion):MonteMetric{const o=computeOutput(result,criterion.spec);return{value:o.value,unit:o.metricUnit,status:o.status,message:outputMetricMessage(o)};}
export function activeMonteCalculations(report:Pick<MonteReport,'setup'>){return (report.setup.calculations??[]).filter(d=>report.setup.analyses.some(a=>a.enabled&&a.analysis.kind===d.analysis));}
export function sampleVerdict(sample:MonteSample,criteria:MonteCriterion[],definitions:CalcDefinition[]=[]):'pass'|'fail'|'unknown'|'unscored'|'pending'{
 if(['planned','running','stopped'].includes(sample.state))return'pending';const goals=criteria.map((c,i)=>({c,i})).filter(({c})=>c.spec.lower.trim()||c.spec.upper.trim());const checks=(sample.calculations??[]).filter(m=>m.status!=='info');const required=definitions.filter(d=>d.lower||d.upper);if(!goals.length&&!required.length&&!checks.some(m=>m.margin!==null))return'unscored';if(sample.state==='invalid'||sample.state==='failed')return'unknown';if(checks.some(m=>m.status==='fail')||goals.some(({i})=>sample.metrics[i]?.status==='fail'))return'fail';return required.every(d=>sample.calculations?.some(m=>m.id===d.id&&m.status==='pass'))&&goals.every(({i})=>sample.metrics[i]?.status==='pass')?'pass':'unknown';
}
export function wilsonInterval(passes:number,n:number):[number,number]|null{
 if(!Number.isInteger(n)||n<1||!Number.isInteger(passes)||passes<0||passes>n)return null;const z=1.959963984540054,p=passes/n,d=1+z*z/n,center=(p+z*z/(2*n))/d,half=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n))/d;return[Math.max(0,center-half),Math.min(1,center+half)];
}
export function monteYield(report:MonteReport){const attempted=report.samples.filter(s=>!['planned','running','stopped'].includes(s.state)),goals=report.criteria.some(c=>c.spec.lower.trim()||c.spec.upper.trim())||activeMonteCalculations(report).some(d=>d.lower||d.upper),pass=attempted.filter(s=>sampleVerdict(s,report.criteria,activeMonteCalculations(report))==='pass').length,failed=attempted.filter(s=>sampleVerdict(s,report.criteria,activeMonteCalculations(report))==='fail').length,unknown=attempted.filter(s=>sampleVerdict(s,report.criteria,activeMonteCalculations(report))==='unknown').length;return{attempted:attempted.length,planned:report.samples.length,pass,failed,unknown,goals,rate:goals&&attempted.length?pass/attempted.length:null,interval:goals?wilsonInterval(pass,attempted.length):null};}
export function summaryStatistics(input:number[]){
 const values=input.filter(Number.isFinite).sort((a,b)=>a-b),n=values.length;if(!n)return null;let mean=0,m2=0;values.forEach((x,i)=>{const d=x-mean;mean+=d/(i+1);m2+=d*(x-mean);});const q=(p:number)=>{const x=(n-1)*p,i=Math.floor(x);return values[i]+(values[Math.min(i+1,n-1)]-values[i])*(x-i);};
 return{n,mean,std:n>1?Math.sqrt(m2/(n-1)):null,min:values[0],max:values[n-1],p05:q(.05),median:q(.5),p95:q(.95)};
}
export function histogram(input:number[]){const values=input.filter(Number.isFinite);if(!values.length)return[];let min=Math.min(...values),max=Math.max(...values);if(min===max){const p=Math.abs(min)*.01||1e-12;min-=p;max+=p;}const n=Math.min(30,Math.max(5,Math.ceil(Math.sqrt(values.length)))),bins=Array.from({length:n},(_,i)=>({low:min+(max-min)*i/n,high:min+(max-min)*(i+1)/n,count:0}));for(const v of values)bins[Math.max(0,Math.min(n-1,Math.floor((v-min)/(max-min)*n)))].count++;return bins;}
export function empiricalCdf(input:number[]){const v=input.filter(Number.isFinite).sort((a,b)=>a-b);return v.map((x,i)=>({x,p:(i+1)/v.length}));}
export function newMonteReport(plan:MontePlan,id:string,at:string,buildId:string,courseVersion:string,provenance?:SimulationProvenance):MonteReport{return{...(provenance?{provenance:validateSimulationProvenance(provenance)}:{}),format:'signal-lab-monte-carlo',version:1,algorithm:monteAlgorithm,id,at,updatedAt:at,buildId,courseVersion,engineVersion:provenance?.solver.version??'unknown',state:'running',graph:plan.graph,setup:plan.setup,parameters:plan.parameters,criteria:plan.criteria,samples:Array.from({length:plan.setup.monteCarlo!.count},(_,i)=>({index:i+1,state:'planned',values:[],metrics:[],jobs:[]}))};}
const obj=(v:unknown)=>{if(!v||typeof v!=='object'||Array.isArray(v))throw Error('蒙特卡洛报告格式无效');return v as Record<string,unknown>;};
const canonical=(value:unknown):string=>JSON.stringify(value,(_k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
const str=(v:unknown,max=200)=>{if(typeof v!=='string'||v.length>max)throw Error('蒙特卡洛报告文本超长或无效');return v;};
export function validateMonteReport(raw:unknown):MonteReport{
 const r=obj(raw);if(r.format!=='signal-lab-monte-carlo'||r.version!==1||r.algorithm!==monteAlgorithm||!['running','complete','stopped','interrupted'].includes(String(r.state)))throw Error('蒙特卡洛报告版本不兼容');const graph=validateSchematic(r.graph),setup=validateExperiment(r.setup),plan=createMontePlan(graph,setup);
 if(!Array.isArray(r.parameters)||canonical(r.parameters)!==canonical(plan.parameters)||!Array.isArray(r.criteria)||canonical(r.criteria)!==canonical(plan.criteria)||!Array.isArray(r.samples)||r.samples.length!==setup.monteCarlo!.count)throw Error('报告参数、指标或样本数与启动快照不匹配');
 let logs=0;const samples=r.samples.map((value,i)=>{const s=obj(value);if(s.index!==i+1||!['planned','running','done','invalid','failed','stopped'].includes(String(s.state))||!Array.isArray(s.values)||s.values.length!==0&&s.values.length!==plan.parameters.length||s.values.some(v=>typeof v!=='number'||!Number.isFinite(v))||!Array.isArray(s.metrics)||s.metrics.length!==0&&s.metrics.length!==plan.criteria.length||!Array.isArray(s.jobs)||s.jobs.length>plan.analyses.length)throw Error('蒙特卡洛样本行无效');
  const metrics=s.metrics.map(v=>{const m=obj(v);if(m.value!==null&&(typeof m.value!=='number'||!Number.isFinite(m.value))||!['pass','fail','info','unavailable'].includes(String(m.status)))throw Error('统计指标无效');return{value:m.value,unit:str(m.unit,24),status:m.status,message:str(m.message,512)} as MonteMetric;});
  const seen=new Set<string>(),jobs=s.jobs.map(v=>{const j=obj(v),analysis=str(j.analysis);if(!plan.analyses.some(a=>a.kind===analysis)||seen.has(analysis)||!['done','failed'].includes(String(j.state)))throw Error('样本分析记录无效');seen.add(analysis);const log=j.log===undefined?undefined:str(j.log,8192);logs+=log?.length||0;return{analysis,state:j.state,...(j.error===undefined?{}:{error:str(j.error,512)}),...(log===undefined?{}:{log}),...(j.truncated===undefined?{}:{truncated:j.truncated===true}),...(j.runId===undefined?{}:{runId:str(j.runId,100)})} as MonteJob;});
  if(['done','failed','invalid'].includes(String(s.state))&&s.values.length!==plan.parameters.length||s.state==='done'&&(metrics.length!==plan.criteria.length||jobs.length!==plan.analyses.length||jobs.some(j=>j.state!=='done')))throw Error('已完成样本数据不完整');
  if(s.values.length&&canonical(s.values)!==canonical(monteValues(plan,i+1)))throw Error('实际参数与固定种子的抽样快照不一致');
  if(r.state==='complete'&&['planned','running','stopped'].includes(String(s.state)))throw Error('已完成批次仍有未完成样本');
  const defs=setup.calculations?.filter(d=>jobs.some(j=>j.state==='done'&&j.analysis===d.analysis))??[];
  const calculations=s.calculations===undefined?undefined:validateBatchMeasurements(s.calculations,defs);
  if(calculations&&calculations.length!==defs.length)throw Error('样本表达式测量不完整');
  return{...(calculations&&{calculations}),index:i+1,state:s.state==='running'?'stopped':s.state,values:s.values,metrics,jobs,...(s.error===undefined?{}:{error:str(s.error,512)})} as MonteSample;
 });
 if(logs>200000)throw Error('报告日志摘要超过容量限制');const at=str(r.at),updatedAt=str(r.updatedAt);if(!Number.isFinite(Date.parse(at))||!Number.isFinite(Date.parse(updatedAt)))throw Error('报告时间无效');
 return{...(r.provenance===undefined?{}:{provenance:validateSimulationProvenance(r.provenance)}),format:'signal-lab-monte-carlo',version:1,algorithm:monteAlgorithm,id:str(r.id,100),at,updatedAt,buildId:str(r.buildId,100),courseVersion:str(r.courseVersion,40),engineVersion:str(r.engineVersion,100),state:r.state==='running'?'interrupted':r.state as MonteReport['state'],graph,setup,parameters:plan.parameters,criteria:plan.criteria,samples};
}
export function validateMonteReports(raw:unknown):MonteReport[]{if(!Array.isArray(raw)||raw.length>3)throw Error('最多保留 3 个蒙特卡洛批次');const reports=raw.map(validateMonteReport);if(new Set(reports.map(r=>r.id)).size!==reports.length)throw Error('批次 ID 重复');return reports;}
export function monteCsv(report:MonteReport){const quote=(v:unknown)=>{const s=String(v??'');return'"'+(typeof v==='string'&&/^\s*[=+@-]/.test(s)?"'"+s:s).replaceAll('"','""')+'"';};return[['sample','seed','state','verdict',...report.parameters.map(p=>p.label+' / '+p.unit),...report.criteria.flatMap(c=>[c.spec.label+' / value',c.spec.label+' / unit',c.spec.label+' / goal']), ...activeMonteCalculations(report).flatMap(d=>['value','unit','status','window_start','window_stop','margin'].map(field=>d.name+' / '+field)),'error'],...report.samples.map(s=>[s.index,report.setup.monteCarlo!.seed,s.state,sampleVerdict(s,report.criteria,activeMonteCalculations(report)),...report.parameters.map((_,i)=>s.values[i]??''),...report.criteria.flatMap((_,i)=>[s.metrics[i]?.value??'',s.metrics[i]?.unit??'',s.metrics[i]?.status??'']),...activeMonteCalculations(report).flatMap(d=>{const m=s.calculations?.find(m=>m.id===d.id);return [m?.value??'',m?.unit??'',m?.status??'',m?.window?.start??'',m?.window?.stop??'',m?.margin??''];}),s.error||s.jobs.filter(j=>j.error).map(j=>j.error).join('；')])].map(row=>row.map(quote).join(',')).join('\n');}
