import type { SimulationProvenance } from './simulationProvenance.ts';
import { validateCalculations, type CalcDefinition } from './waveCalculationSpec.ts';
import { compileNoise, validateNoiseConfig } from './noise.ts';
import type { NoiseConfig } from './noise.ts';
import { cellParameterTargets, circuitConnections, compileSchematic, defaultAnalysis, parseEngineering, validateSchematic, valueDefaults } from './schematic.ts';
import type { Analysis, CircuitResult, Schematic } from './schematic.ts';
import { validateMonteCarlo } from './monteCarloConfig.ts';
import type { MonteCarloConfig } from './monteCarloConfig.ts';
import { validateTimingTarget, validateTimingWindow } from './workbenchTiming.ts';
import type { TimingTarget, TimingWindow } from './workbenchTiming.ts';

export type OutputSpec={id:string;label:string;kind:'voltage'|'current'|'gain'|'mos';positive:string;negative:string;reference:string;display:'real'|'mag'|'db'|'phase';enabled:boolean;measure:'last'|'min'|'max'|'mean'|'rms'|'p2p'|'rise'|'settling'|'settlingTarget'|'endError'|'bandwidth'|'zero';lower:string;upper:string;window?:TimingWindow;target?:TimingTarget};
export type DesignVariable={name:string;value:string;targets:string[]};
export type ExperimentSetup={version:1|2|3|4;noise?:NoiseConfig;name:string;designKey:string;temperature:string;variables:DesignVariable[];analyses:{enabled:boolean;analysis:Analysis}[];sweep:{enabled:boolean;target:string;spacing:'list'|'linear'|'log';values:string;start:string;stop:string;count:number};outputs:OutputSpec[];calculations?:CalcDefinition[];monteCarlo?:MonteCarloConfig};
export type ExperimentJob={id:string;label:string;graph:Schematic;point:string;analysis:Analysis['kind'];sweepValue:number|null};
export type WorkbenchRun=import('./attemptEvidence.ts').AttemptEvidence & {provenance?:SimulationProvenance;calculatorNotes?:{at:number;definitions:CalcDefinition[]};id:string;label:string;point:string;at:string;state:'done'|'failed';result?:CircuitResult;error?:string;log?:string;setup?:ExperimentSetup;buildId?:string;courseVersion?:string};
export const measureLabels:Record<OutputSpec['measure'],string>={last:'末值',min:'最小值',max:'最大值',mean:'均值（横轴加权）',rms:'RMS（横轴加权）',p2p:'峰峰值',rise:'10–90% 上升时间',settling:'相对末值 2% 建立时间',settlingTarget:'指定目标建立时间',endError:'窗口终点绝对误差',bandwidth:'起点参考 −3 dB 带宽',zero:'DC 唯一零交点 / 输入失调'};
export const supportsTimingWindow=(kind:OutputSpec['kind'],measure:OutputSpec['measure'])=>(kind==='voltage'||kind==='current')&&measure!=='zero'&&measure!=='bandwidth';
export function withExperimentOutputs(setup:ExperimentSetup,outputs:OutputSpec[]):ExperimentSetup {
 return {...setup,outputs,version:outputs.some(o=>o.window||o.target)?4:setup.version};
}
export function schematicDesignKey(graph:Schematic){return JSON.stringify({devices:graph.devices.map(d=>[d.id,d.kind,d.cell||'',d.symbol?.ports.map(p=>p.name)||[]]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))),nets:Object.entries(circuitConnections(graph).pinNodes).sort(([a],[b])=>a.localeCompare(b))});}
const kinds=['op','dc','ac','tran'] as const;
const object=(v:unknown)=>{if(!v||typeof v!=='object'||Array.isArray(v))throw Error('测试配置字段应为对象');return v as Record<string,unknown>;};
const str=(v:unknown,n=80)=>{if(typeof v!=='string'||v.length>n)throw Error('测试配置文本无效或过长');return v;};
const bool=(v:unknown)=>{if(typeof v!=='boolean')throw Error('测试配置开关无效');return v;};
export function defaultExperiment(graph:Schematic):ExperimentSetup{
 return{version:1,name:graph.title.slice(0,95)+' · 测试',designKey:schematicDesignKey(graph),temperature:String(graph.temperatureC??27),variables:[],analyses:kinds.map(kind=>({enabled:kind===graph.analysis.kind,analysis:{...defaultAnalysis,...(kind===graph.analysis.kind?graph.analysis:{}),kind,source:kind===graph.analysis.kind?graph.analysis.source:graph.devices.find(d=>d.kind==='V'||d.kind==='I')?.id||'',...(kind==='ac'&&kind!==graph.analysis.kind?{start:'10',stop:'100meg',points:'40'}:{})}})),sweep:{enabled:false,target:'temperature',spacing:'list',values:'-40,27,85',start:'1k',stop:'100k',count:5},outputs:[]};
}
export function validateExperiment(raw:unknown):ExperimentSetup{
 const r=object(raw);if(![1,2,3,4].includes(Number(r.version))||!Array.isArray(r.variables)||r.variables.length>16||!Array.isArray(r.analyses)||r.analyses.length!==4||!Array.isArray(r.outputs)||r.outputs.length>12)throw Error('测试配置版本或数量无效（16 变量、4 分析、12 输出）');
 const names=new Set<string>(),targets=new Set<string>();
 const variables=r.variables.map(v=>{const q=object(v),name=str(q.name,24);if(name.toLowerCase()==='temperature')throw Error('temperature 为温度扫描保留名称，请使用其他变量名');if(!/^[A-Za-z][A-Za-z0-9_]*$/.test(name)||names.has(name.toLowerCase()))throw Error('变量名需字母开头且不能重复');names.add(name.toLowerCase());if(!Array.isArray(q.targets)||q.targets.length>16)throw Error('每个变量最多绑定 16 个参数');const t=q.targets.map(v=>{const target=str(v,80);if(!/^[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*){1,2}$/.test(target)||targets.has(target.toLowerCase()))throw Error('参数绑定重复或格式无效');targets.add(target.toLowerCase());return target;});return{name,value:str(q.value,40),targets:t};});
 const seen=new Set<string>();const analyses=r.analyses.map(v=>{const q=object(v),a=object(q.analysis),kind=str(a.kind) as Analysis['kind'];if(!kinds.includes(kind)||seen.has(kind))throw Error('分析类型重复或无效');seen.add(kind);return{enabled:bool(q.enabled),analysis:{kind,...Object.fromEntries(['source','start','stop','step','points','duration','maxStep'].map(k=>[k,str(a[k],40)]))} as Analysis};});
 const ids=new Set<string>();const outputs=r.outputs.map(v=>{
  const o=object(v),id=str(o.id);
  if(!/^[\w-]+$/.test(id)||ids.has(id))throw Error('输出 ID 无效或重复');ids.add(id);
  const kind=str(o.kind) as OutputSpec['kind'],display=str(o.display) as OutputSpec['display'],measure=str(o.measure) as OutputSpec['measure'];
  if(!['voltage','current','gain','mos'].includes(kind)||!['real','mag','db','phase'].includes(display)||!Object.hasOwn(measureLabels,measure))throw Error('输出类型或测量方式无效');
  const targetMeasure=measure==='endError'||measure==='settlingTarget';
  if(o.window!==undefined||o.target!==undefined||targetMeasure){
   if(r.version!==4)throw Error('时序测量需要测试配置格式 4');
   if(!supportsTimingWindow(kind,measure))throw Error('此类型的输出或指标不支持 TRAN 测量窗口');
   if(o.target!==undefined&&!targetMeasure)throw Error('此测量不使用指定参考终值');
  }
  return{id,label:str(o.label),kind,display,measure,positive:str(o.positive,200),negative:str(o.negative,24),reference:str(o.reference,49),enabled:bool(o.enabled),lower:str(o.lower,40),upper:str(o.upper,40),
   ...(o.window===undefined?{}:{window:validateTimingWindow(o.window)}),...(targetMeasure?{target:validateTimingTarget(o.target,measure)}:{})};
 });
 const s=object(r.sweep),spacing=str(s.spacing) as ExperimentSetup['sweep']['spacing'];if(!['list','linear','log'].includes(spacing)||!Number.isInteger(s.count)||Number(s.count)<2||Number(s.count)>12)throw Error('扫描点数为 2–12，间隔需为列表、线性或对数');
 if(r.monteCarlo!==undefined&&r.version!==2&&r.version!==3&&r.version!==4)throw Error('蒙特卡洛测试需配置格式 2，避免旧版静默忽略统计分析');
 if(r.noise!==undefined&&r.version!==3&&r.version!==4)throw Error('NOISE 测试需配置格式 3，避免旧版静默忽略噪声配置');
 return{version:r.version as ExperimentSetup['version'],...(r.calculations===undefined?{}:{calculations:validateCalculations(r.calculations)}),...(r.noise===undefined?{}:{noise:validateNoiseConfig(r.noise)}),...(r.monteCarlo===undefined?{}:{monteCarlo:validateMonteCarlo(r.monteCarlo)}),name:str(r.name,100),designKey:r.designKey===undefined?'':str(r.designKey,131072),temperature:str(r.temperature,40),variables,analyses,outputs,sweep:{enabled:bool(s.enabled),target:str(s.target,24),spacing,values:str(s.values,300),start:str(s.start,40),stop:str(s.stop,40),count:Number(s.count)}};
}
export function parameterTargets(graph:Schematic){
 const definitions=new Map(graph.definitions?.map(d=>[d.id,d]));
 return graph.devices.flatMap(d=>{
  const cell=d.cell?definitions.get(d.cell):undefined;
  if(cell)return cellParameterTargets(cell).map(({key})=>({key:d.id+'.'+key,label:d.id+' · '+key}));
  return Object.keys(valueDefaults[d.kind]).filter(k=>k!=='wave').map(field=>({key:d.id+'.'+field,label:d.id+' · '+field}));
 });
}
export function nominalGraph(input:Schematic,raw:ExperimentSetup):Schematic{
 const setup=validateExperiment(raw),graph=structuredClone(input),targets=new Set(parameterTargets(graph).map(t=>t.key));
 if(setup.designKey&&setup.designKey!==schematicDesignKey(input))throw Error('测试配置对应的电路结构已变化，请先新建测试或核对后沿用配置');
 graph.temperatureC=parseEngineering(setup.temperature);
 for(const variable of setup.variables){
  const value=String(parseEngineering(variable.value));
  if(!variable.targets.length)throw Error(`变量 ${variable.name} 尚未绑定器件参数`);
  for(const target of variable.targets){
   if(!targets.has(target))throw Error(`绑定 ${target} 不存在于当前电路`);
   const dot=target.indexOf('.'),device=graph.devices.find(d=>d.id===target.slice(0,dot))!,field=target.slice(dot+1);
   if(device.kind==='X')device.instanceValues={...device.instanceValues,[field]:value};
   else device.values[field]=value;
  }
 }
 return validateSchematic(graph);
}
export function sweepValues(raw:ExperimentSetup['sweep']):number[]{
 let values:number[];
 if(raw.spacing==='list'){const parts=raw.values.split(/[,，;；\s]+/).filter(Boolean);if(!parts.length||parts.length>12)throw Error('列表扫描需要 1–12 个数值');values=parts.map(parseEngineering);}
 else{const a=parseEngineering(raw.start),b=parseEngineering(raw.stop),n=raw.count;if(!Number.isInteger(n)||n<2||n>12||a===b)throw Error('扫描需要不同的起止值和 2–12 个点');if(raw.spacing==='log'&&(a<=0||b<=0))throw Error('对数扫描的两端必须大于零');values=Array.from({length:n},(_,i)=>raw.spacing==='log'?a*(b/a)**(i/(n-1)):a+(b-a)*i/(n-1));}
 if(values.some(v=>!Number.isFinite(v)))throw Error('扫描数值溢出');return [...new Set(values)];
}
export function experimentJobs(input:Schematic,raw:ExperimentSetup):{nominal:Schematic;jobs:ExperimentJob[]}{
 const setup=validateExperiment(raw);if(setup.monteCarlo?.enabled)throw Error('请从蒙特卡洛页运行随机批次');const nominal=nominalGraph(input,setup),analyses=setup.analyses.filter(a=>a.enabled);if(!analyses.length)throw Error('至少启用一种分析');
 const values=setup.sweep.enabled?sweepValues(setup.sweep):[null];
 if(setup.sweep.enabled&&setup.sweep.target!=='temperature'&&!setup.variables.some(v=>v.name===setup.sweep.target))throw Error('请选择有效的扫描变量');
 const jobs:ExperimentJob[]=[];
 for(let i=0;i<values.length;i++){
  const value=values[i],config=structuredClone(setup);let point='标称';
  if(value!==null){point=`${setup.sweep.target==='temperature'?'温度':setup.sweep.target}=${Number(value.toPrecision(6))}${setup.sweep.target==='temperature'?' °C':''}`;if(setup.sweep.target==='temperature')config.temperature=String(value);else config.variables.find(v=>v.name===setup.sweep.target)!.value=String(value);}
  const base=nominalGraph(input,config);
  for(const {analysis} of analyses){const graph=validateSchematic({...base,analysis}),compiled=compileSchematic(graph);if(compiled.errors.length)throw Error(`${point} / ${analysis.kind.toUpperCase()}：${compiled.errors.join('；')}`);jobs.push({id:`${i}-${analysis.kind}`,label:`${analysis.kind.toUpperCase()} · ${point}`,point,analysis:analysis.kind,graph,sweepValue:value});}
 }
 return{nominal,jobs};
}
export function resultMatchesCircuit(graph:Schematic,result:CircuitResult){try{return (result.noise?compileNoise({...graph,analysis:result.analysis},result.noise.config):compileSchematic({...graph,analysis:result.analysis})).netlist===result.netlist;}catch{return false;}}
export function boundedRuns(runs:WorkbenchRun[]){const out=runs.slice(0,8);const cells=()=>out.reduce((n,r)=>n+(r.result?.rows.length||0)*(r.result?.columns.length||0)+(r.result?.branchCurrents?.rows.length||0)*(r.result?.branchCurrents?.rows[0]?.length||0)+(r.result?.noise?.rows.length||0)*3+(r.result?.noise?.contributors.length||0)*5,0);while(out.length>1&&cells()>500000)out.pop();return out;}
export type TestbenchFile={format:'signal-lab-testbench';version:1;graph:Schematic;setup:ExperimentSetup};
export function validateTestbench(raw:unknown):TestbenchFile{const r=object(raw);if(r.format!=='signal-lab-testbench'||r.version!==1)throw Error('不支持的测试工程文件');const graph=validateSchematic(r.graph),setup=validateExperiment(r.setup);if(!setup.designKey)setup.designKey=schematicDesignKey(graph);nominalGraph(graph,setup);return{format:r.format,version:1,graph,setup};}
export function validateTestPresets(raw:unknown):ExperimentSetup[]{if(!Array.isArray(raw)||raw.length>8)throw Error('最多保存 8 个测试配置');return raw.map(validateExperiment);}
