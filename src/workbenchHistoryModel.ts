import { readAttemptEvidence } from './attemptEvidence.ts';
import { validateSimulationProvenance } from './simulationProvenance.ts';
import { validateCalculations } from './waveCalculationSpec.ts';
import { validateNoiseData } from './noise.ts';
import { compileSchematic, mosOpFields, validateSchematic } from './schematic.ts';
import type { CircuitResult, Schematic } from './schematic.ts';
import { boundedRuns, defaultExperiment, schematicDesignKey, validateExperiment } from './workbenchExperiment.ts';
import type { ExperimentSetup, WorkbenchRun } from './workbenchExperiment.ts';

export type WorkbenchHistory={version:1;runs:WorkbenchRun[];activeId:string|null;referenceId:string|null};
export const emptyWorkbenchHistory=():WorkbenchHistory=>({version:1,runs:[],activeId:null,referenceId:null});
const object=(v:unknown)=>{if(!v||typeof v!=='object'||Array.isArray(v))throw Error('工作台历史格式无效');return v as Record<string,unknown>;};
const str=(v:unknown,max=100)=>{if(typeof v!=='string'||v.length>max)throw Error('工作台历史文本无效');return v;};
const finite=(v:unknown)=>typeof v==='number'&&Number.isFinite(v);
export function validateCircuitResult(raw:unknown):CircuitResult{
 const r=object(raw),snapshot=validateSchematic(r.snapshot),c=compileSchematic(snapshot),at=str(r.at);if(!Number.isFinite(Date.parse(at))||r.engine!=='ngspice'||!Number.isInteger(r.originalPoints)||Number(r.originalPoints)<1||Number(r.originalPoints)>500000)throw Error('仿真历史标识无效');
 if(!Array.isArray(r.nodes)||JSON.stringify(r.nodes)!==JSON.stringify(c.nodes)||Object.entries(snapshot.analysis).some(([key,value])=>object(r.analysis)[key]!==value))throw Error('历史网表、分析或节点与快照不一致');
 const width=1+c.nodes.length*(snapshot.analysis.kind==='ac'?2:1);
 const table=(v:unknown,columns:number)=>{if(!Array.isArray(v)||!v.length||v.length>500000||v.some(row=>!Array.isArray(row)||row.length!==columns||row.some(n=>!finite(n))))throw Error('仿真历史数据表无效');return v as number[][];};
 const rows=table(r.rows,width);if(rows.length!==r.originalPoints||!Array.isArray(r.columns)||r.columns.length!==width||r.columns.some(v=>typeof v!=='string'||v.length>100))throw Error('仿真历史行列不匹配');
 const op=object(r.operatingPoint);if(c.nodes.some(n=>!finite(op[n]))||Object.values(op).some(v=>!finite(v)))throw Error('历史工作点无效');
 if(!Array.isArray(r.mosOperatingPoints)||r.mosOperatingPoints.length>512)throw Error('历史 MOS 数量无效');
 const physical=new Map(c.mosDevices.map(p=>[p.path,p])),seen=new Set<string>();
 const mos=r.mosOperatingPoints.map(v=>{const p=object(v),values=object(p.values),path=str(p.path,200),device=physical.get(path);if(!device||seen.has(path)||p.spiceName!==device.spiceName||mosOpFields.some(k=>!finite(values[k])))throw Error('历史 MOS 工作点无效');seen.add(path);return{path,spiceName:device.spiceName,device:device.device,values:Object.fromEntries(mosOpFields.map(k=>[k,values[k]]))};});
 if(mos.length!==physical.size)throw Error('历史 MOS 工作点不完整');
 let branchCurrents:CircuitResult['branchCurrents'];
 if(r.branchCurrents!==undefined){const b=object(r.branchCurrents);if(!Array.isArray(b.sources)||JSON.stringify(b.sources)!==JSON.stringify(c.currentSources.map(s=>s.id)))throw Error('历史源电流实例无效');const br=table(b.rows,1+b.sources.length*(snapshot.analysis.kind==='ac'?2:1)),bp=object(b.operatingPoint);if(br.length!==rows.length||br.some((row,i)=>row[0]!==rows[i][0])||b.sources.some(s=>!finite(bp[s])))throw Error('历史源电流与电压不对齐');branchCurrents={sources:b.sources,rows:br,operatingPoint:bp as Record<string,number>};}
 return{...(r.provenance===undefined?{}:{provenance:validateSimulationProvenance(r.provenance)}),at,engine:'ngspice',snapshot,analysis:snapshot.analysis,netlist:str(r.netlist,1048576),log:str(r.log,1048576),nodes:c.nodes,columns:r.columns,rows,originalPoints:rows.length,operatingPoint:op as Record<string,number>,mosOperatingPoints:mos as CircuitResult['mosOperatingPoints'],...(r.noise===undefined?{}:{noise:validateNoiseData(r.noise,snapshot)}),...(branchCurrents?{branchCurrents}:{})};
}
export function validateWorkbenchHistory(raw:unknown):WorkbenchHistory{
 const h=object(raw);if(h.version!==1||!Array.isArray(h.runs)||h.runs.length>8)throw Error('工作台历史最多 8 条');const ids=new Set<string>();
 const runs=h.runs.map(v=>{const r=object(v),id=str(r.id),at=str(r.at);if(!id||ids.has(id)||!Number.isFinite(Date.parse(at))||!['done','failed'].includes(String(r.state)))throw Error('历史运行标识无效');ids.add(id);const run:WorkbenchRun={id,at,label:str(r.label,200),point:str(r.point,100),state:r.state as WorkbenchRun['state']};if(run.state==='done')run.result=validateCircuitResult(r.result);else{Object.assign(run,readAttemptEvidence(r));run.error=str(r.error,2000);run.log=str(r.log??'',1048576);}if(r.calculatorNotes!==undefined){
  const notes=object(r.calculatorNotes);
  if(!run.result||typeof notes.at!=='number'||!Number.isSafeInteger(notes.at)||notes.at<0)throw Error('运行快照的计算器记录无效');
  run.calculatorNotes={at:notes.at,definitions:validateCalculations(notes.definitions)};
 }if(r.setup!==undefined)run.setup=validateExperiment(r.setup);if(r.buildId!==undefined)run.buildId=str(r.buildId);if(r.courseVersion!==undefined)run.courseVersion=str(r.courseVersion);
 const provenance=r.provenance===undefined?run.result?.provenance:r.provenance;
 if(provenance!==undefined){
  run.provenance=validateSimulationProvenance(provenance);
  // The waveform and specifications views read the protocol from the result.
  if(run.result&&!run.result.provenance)run.result.provenance=run.provenance;
 }
 return run;});
 const bounded=boundedRuns(runs),active=h.activeId===null?null:str(h.activeId),reference=h.referenceId===null?null:str(h.referenceId);
 if(active!==null&&!ids.has(active)||reference!==null&&!runs.some(r=>r.id===reference&&r.result))throw Error('历史选择指向不存在的运行');
 return{version:1,runs:bounded,activeId:bounded.some(r=>r.id===active)?active:null,referenceId:bounded.some(r=>r.id===reference)?reference:null};
}
export function runTestbench(run:WorkbenchRun):{graph:CircuitResult['snapshot'];setup:ExperimentSetup}{
 if(!run.result)throw Error('失败记录没有可恢复的成功电路');const bench=singlePointTestbench(run.result.snapshot,run.label,run.setup);
 if(run.calculatorNotes)bench.setup.calculations=structuredClone(run.calculatorNotes.definitions);
 return bench;
}
export function singlePointTestbench(snapshot:Schematic,label:string,storedSetup?:ExperimentSetup){
 const graph=structuredClone(snapshot),setup=storedSetup?structuredClone(storedSetup):defaultExperiment(graph);
 setup.designKey=schematicDesignKey(graph);setup.name=label.slice(0,93)+' · 单点复现';setup.temperature=String(graph.temperatureC??27);setup.sweep.enabled=false;if(setup.monteCarlo)setup.monteCarlo.enabled=false;
 setup.analyses=setup.analyses.map(a=>({enabled:a.analysis.kind===graph.analysis.kind,analysis:a.analysis.kind===graph.analysis.kind?{...graph.analysis}:a.analysis}));
 setup.variables=setup.variables.map(v=>{
  const target=v.targets[0]||'',dot=target.indexOf('.'),field=target.slice(dot+1);
  const device=graph.devices.find(d=>d.id===target.slice(0,dot));
  const value=device?.kind==='X'?device.instanceValues?.[field]:device?.values[field];
  if(value===undefined)throw Error('历史变量绑定与快照不一致');
  return{...v,value};
 });
 return{graph,setup};
}
