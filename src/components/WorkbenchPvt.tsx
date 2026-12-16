import { useEffect, useMemo, useRef, useState } from 'react';
import { compileSchematic } from '../schematic';
import type { Schematic } from '../schematic';
import { nominalGraph } from '../workbenchExperiment';
import type { ExperimentSetup, WorkbenchRun } from '../workbenchExperiment';
import type { WorkbenchCell } from '../workbenchProject';
import { useSessionState } from '../useSessionState';
import type { useWorkbenchBatches } from '../useWorkbenchBatches';
import { WorkbenchBatchActions } from './WorkbenchBatchActions';
import { corners, foldedPvtPlan, pvtMaxJobs, pvtMetrics, pvtModelVersion, pvtWave, worstPvtRow } from '../workbenchPvt';
import type { PvtBench,PvtKind,PvtRow,PvtReport } from '../workbenchPvt';
import { WavePlot } from './WorkbenchWavePlot';
import { computeOutput,type ComputedOutput } from '../workbenchWaveforms';
import { Plot } from './Plot';

import { expressionVerdict } from '../batchCalculations';
import { BatchCalculationResults, BatchMeasurementEvidence } from './BatchCalculationResults';
import { PvtMismatchResults } from './PvtMismatchResults';
import { localVtoRule,PvtMismatchRules } from './PvtMismatchRules';
import { maxMismatchJobs } from '../pvtMismatch';
import { calculatorPvtExample,mismatchPvtExample } from '../calculatorBatchExamples';
import { defaultOutput } from '../workbenchWaveforms';
import { newPhysicalSampleSet,suggestedPhysicalMapping } from '../physicalSamples';
import type { PhysicalSampleSet } from '../physicalSamples';
import { PhysicalSamplesEditor } from './PhysicalSamplesEditor';
import { PhysicalJointResults } from './PhysicalJointResults';
type Props={onPrepareRun?:()=>void;presets:ExperimentSetup[];graph:Schematic;setup:ExperimentSetup;cells:WorkbenchCell[];cellId?:string;parallelism:number;managed:ReturnType<typeof useWorkbenchBatches>;selected:string;onSelect:(v:string)=>void};
type Artifact=WorkbenchRun & {netlist?:string};
const kindNames=Object.keys(pvtMetrics) as PvtKind[];
const states={stopped:'已停止',interrupted:'待恢复',waiting:'等待',running:'求解中',done:'完成',invalid:'不可测',failed:'求解失败'};
const display=(v:number)=>Number(v.toPrecision(6)).toString();
function draftExample(p=foldedPvtPlan()){
 return {...p,voltages:p.voltages.join(', '),temperatures:p.temperatures.join(', ')};
}
function values(text:string){return text.trim()?text.trim().split(/[,，\s]+/).map(Number):[];}
function BenchFields({bench,update,remove,mismatch,physical}:{mismatch:boolean;bench:PvtBench;update:(patch:Partial<PvtBench>)=>void;remove:()=>void;physical?:PhysicalSampleSet}){
 const nodes=useMemo(()=>compileSchematic(bench.graph).nodes,[bench.graph]);
 const sources=bench.graph.devices.filter(d=>d.kind==='V').map(d=>d.id);
 function selector(key:'source'|'supply'|'positive'|'negative',title:string,choices:string[]){
  return <label>{title}<select value={bench[key]} onChange={e=>update({[key]:e.target.value})}>{choices.map(c=><option key={c}>{c}</option>)}</select></label>;
 }
 const offset=bench.kind==='offset';
 return <details className="pvt-test"><summary>{bench.name} · {pvtMetrics[bench.kind].name} <small>{bench.graph.title}</small></summary>
  <div className="pvt-fields"><label>测试台名称<input value={bench.name} maxLength={80} onChange={e=>update({name:e.target.value})}/></label>
  {selector('supply','电源源名',sources)}
  {bench.configured?<><span>{bench.configured.analysis.kind.toUpperCase()} · {bench.configured.output.label}</span>
   <label>最差点方向<select value={bench.configured.order} onChange={e=>update({configured:{...bench.configured!,order:e.target.value as 'min'|'max'|'abs'}})}>
    <option value="min">最小值</option><option value="max">最大值</option><option value="abs">绝对值最大</option></select></label></>:<>
   {selector('source',offset?'差分扫描源':'单位输入源',sources)}
   {selector('positive','输出正端',nodes)}{selector('negative','输出负端',['0',...nodes])}
   {([['start',offset?'起始 / V':'起始 / Hz'],['stop',offset?'终止 / V':'终止 / Hz'],['resolution',offset?'步长 / V':'点数 / decade'],
    ...(bench.kind==='noise'?[['kfN','NMOS KF'],['kfP','PMOS KF']]:[])] as [keyof PvtBench,string][]).map(([key,title])=>
    <label key={key}>{title}<input value={String(bench[key])} onChange={e=>update({[key]:e.target.value})}/></label>)}</>}</div>
  {mismatch&&<PvtMismatchRules bench={bench} update={update} physical={physical}/>}
  {!!bench.calculations?.length&&<p>自动测量 · {bench.calculations.map(d=>d.name).join('、')}</p>}
  <button onClick={remove}>移除此测试台</button></details>;
}
function MatrixResults({report,inspect}:{report:PvtReport;inspect:(r:PvtRow)=>void}){
 const units=report.tests.map((t,i)=>pvtMetrics[t.kind].unit||report.rows.find(r=>r.bench===i&&r.unit)?.unit||'');
 const rows=new Map(report.rows.map(row=>[row.condition+'/'+row.bench,row]));
 return <>
  <div className="pvt-worst">{report.tests.map((t,i)=>{
   const worst=worstPvtRow(report,i),c=worst&&report.conditions[worst.condition],order=t.configured?.order??(t.kind==='gain'?'min':t.kind==='offset'?'abs':'max');
   return <button key={i} disabled={!worst} onClick={()=>worst&&inspect(worst)}>
    <small>{t.name} · {order==='min'?'最低':order==='abs'?'绝对值最大':'最高'}</small>
    <strong>{worst?display(worst.value!)+' '+units[i]:'暂无有效点'}</strong>
    {c&&<span>{c.corner} · {c.voltage} V · {c.temperature} °C ↗</span>}</button>;
  })}</div>
  <div className="pvt-table"><table aria-label="PVT 条件对比"><thead><tr><th>角</th><th>VDD / V</th><th>温度 / °C</th>
   {report.tests.map((b,i)=><th key={i}>{b.name}<small>{units[i]}</small></th>)}</tr></thead><tbody>
   {report.conditions.map((c,i)=><tr key={i}><th>{c.corner}</th><td>{c.voltage}</td><td>{c.temperature}</td>
    {report.tests.map((b,j)=>{const r=rows.get(i+'/'+j)!;return <td key={j}><button data-pvt-state={r.state} title={r.error??b.name} disabled={!r.runId} onClick={()=>inspect(r)}>
     {r.value===undefined?states[r.state]:display(r.value)}</button></td>;})}</tr>)}</tbody></table></div>
 </>;
}
function TimingEvidence({output}:{output:ComputedOutput}){
 const w=output.window!,pad=(w.stop-w.start)*.08;
 const [cursors,setCursors]=useState<[number,number]>([w.start,w.stop]),[active,setActive]=useState(0),[full,setFull]=useState(false);
 const lo=output.points[0].x,hi=output.points.at(-1)!.x;
 return <><div className="button-row"><button onClick={()=>setFull(!full)}>{full?'定位测量窗口':'显示全程'}</button>{['A','B'].map((name,i)=><button key={name} aria-pressed={active===i} onClick={()=>setActive(i)}>移动 {name}</button>)}</div>
 <WavePlot traces={[{points:output.points,label:output.spec.label,id:output.spec.id,color:'#67d8cd'}]} unit={output.unit} domain={full?[lo,hi]:[Math.max(lo,w.start-pad),Math.min(hi,w.stop+pad)]} log={false} cursors={cursors} active={active} onCursor={x=>setCursors(active===0?[x,cursors[1]]:[cursors[0],x])} title={output.spec.label} focus="" xLabel="时间 / s" measurement={output}/></>;
}
function Evidence({run,test,row,model,close,metric:metricId}:{run:Artifact;test:PvtReport['tests'][number];row:PvtRow;model:string;close:()=>void;metric?:string}){
 const [pane,setPane]=useState(run.result?'波形':'日志');
 const configured=test.configured,analysis=run.result?.analysis??configured?.analysis;
 const frequency=analysis?.kind==='ac',offset=test.kind==='offset';
 const points=useMemo(()=>run.result?pvtWave(run.result,test).flatMap(({x,y})=>y===null?[]:[{x:frequency?Math.log10(x):offset?x*1000:x,y}]):[],[run,test,frequency,offset]);
 const metric=pvtMetrics[test.kind],computed=useMemo(()=>run.result&&configured?computeOutput(run.result,configured.output):null,[run,configured]);
 const yLabel=computed?computed.expression+' / '+computed.unit:offset?'差分输出 / V':test.kind==='gain'?'增益 / dB':'噪声密度 / nV/√Hz';
 const xLabel=frequency?'频率 / Hz（对数）':offset?test.source+' / mV':analysis?.kind==='tran'?'时间 / s':analysis?.kind==='dc'?analysis.source+' 扫描值':'工作点';
 const calculation=test.calculations?.find(d=>d.id===metricId),measurement=row.calculations?.find(m=>m.id===metricId);
 if(calculation&&measurement&&run.result)return <><button onClick={close}>关闭回放</button><BatchMeasurementEvidence run={run} d={calculation} point={{label:run.point,metric:measurement,runId:run.id,state:row.state,verdict:measurement.status}}/></>;
 return <section className="pvt-evidence" aria-label="条件点归档"><header><div><h4>{run.label} · {run.point}</h4><small>{model} · {run.at} · {run.id}</small></div><button onClick={close}>关闭回放</button></header>
  <p>{test.circuit} · {test.supply} · {configured?configured.analysis.kind.toUpperCase()+' · '+configured.output.label:test.source+' → V('+test.positive+', '+test.negative+') · '+test.start+' 至 '+test.stop+(offset?' V':' Hz')+' · '+metric.name} {row.value===undefined?row.error:display(row.value)+' '+(row.unit??metric.unit)}</p>
  <div className="button-row">{['波形','网表','日志'].map(t=><button key={t} aria-pressed={pane===t} onClick={()=>setPane(t)}>{t}</button>)}</div>
  {pane==='波形'?(computed?.window&&computed.points.length?<TimingEvidence output={computed}/>:points.length?<Plot title={configured?configured.output.label:test.kind==='noise'?'输入参考噪声谱密度':offset?'差分输出过零曲线':'差分增益频响'}
   series={[{label:configured?configured.output.label:test.kind==='noise'?'输入参考噪声密度':offset?'差分输出':'差分增益',color:'#6ae3ce',points}]}
   xLabel={xLabel} formatX={frequency?n=>Number((10**n).toPrecision(3)).toString():undefined}
   yLabel={yLabel} marker={offset&&row.value!==undefined?{x:row.value,label:'输入失调'}:undefined}/>:<p>{computed?.value!=null?computed.expression+' = '+display(computed.value)+' '+computed.metricUnit:'本次求解没有可显示的波形。'}</p>):
   <pre tabIndex={0}>{pane==='网表'?run.result?.netlist??run.netlist??'未生成网表':run.result?.log??run.log??run.error}</pre>}
 </section>;
}

export default function WorkbenchPvt({onPrepareRun,graph,setup,cells,presets,cellId,parallelism,managed,selected,onSelect}:Props){
 const [draft,setDraft]=useSessionState('@pvt-draft-'+(cellId??'legacy'),draftExample);
 const [analysisIndex,setAnalysisIndex]=useState(0),[outputIndex,setOutputIndex]=useState(0);
 const [source,setSource]=useState(0),[kind,setKind]=useState<PvtKind>('gain'),[error,setError]=useState(''),[pending,setPending]=useState(false);
 const [replay,setReplay]=useState<{batchId:string;run:Artifact;row:PvtRow;metric?:string}|null>(null),[reading,setReading]=useState(false);
 const token=useRef(0),busy=useRef(false),evidence=useRef<HTMLDivElement>(null);
 const batches=managed.batches.filter(b=>b.kind==='pvt'),batch=batches.find(b=>b.id===selected)??batches[0];
 useEffect(()=>{token.current++;setReplay(null);setReading(false);return()=>{token.current++;};},[batch?.id]);
 const sources=[{title:'当前图纸 · '+graph.title,graph,setup},...presets.map(s=>({title:graph.title+' / '+s.name,graph,setup:s})),...cells.filter(c=>c.id!==cellId).flatMap(cell=>[cell.setup,...cell.tests??[]].map(s=>({title:cell.graph.title+' / '+s.name,graph:cell.id===cellId?graph:cell.graph,setup:s})))];
 const chosenSource=sources[source]??sources[0];
 const activeAnalyses=chosenSource.setup.analyses.filter(a=>a.enabled),activeOutputs=chosenSource.setup.outputs.filter(o=>o.enabled);
 const voltages=values(draft.voltages),temperatures=values(draft.temperatures);
 const conditions=draft.corners.length*voltages.length*temperatures.length,fixtures=conditions*draft.benches.length,count=fixtures*(draft.sampling?.count??1),maxJobs=draft.sampling?maxMismatchJobs:pvtMaxJobs;
 const sourceRules=chosenSource.setup.monteCarlo?.rules.filter(r=>r.scope==='local'&&r.parameter!=='variable');
 const rulesForNewBench=()=>sourceRules?.length?structuredClone(sourceRules):[localVtoRule()];
 function updatePhysical(set:PhysicalSampleSet){setDraft(d=>({...d,physicalSamples:set,benches:d.benches.map(b=>({...b,physicalMapping:suggestedPhysicalMapping(set,b.graph,b.physicalMapping)}))}));}
 function sharedExample(){
  const plan=foldedPvtPlan(),set=newPhysicalSampleSet(plan.benches[0].graph);
  plan.name='折叠运放 · 同物理样本增益/噪声/失调';plan.corners=['TT','SS'];plan.voltages=[3.3];plan.temperatures=[27];plan.sampling={count:8,seed:7};plan.physicalSamples=set;
  plan.benches=plan.benches.map(b=>({...b,physicalMapping:suggestedPhysicalMapping(set,b.graph),limits:b.kind==='gain'?{lower:'40',upper:''}:b.kind==='noise'?{lower:'',upper:'100'}:{lower:'-5',upper:'5'}}));
  setDraft(draftExample(plan));setError('');
 }
 function add(){
  try{
   const chosen=chosenSource,g=nominalGraph(chosen.graph,chosen.setup);
   const templates=foldedPvtPlan().benches,basis=templates.find(b=>b.kind===kind)??templates[0];
   const nodes=compileSchematic(g).nodes,vs=g.devices.filter(d=>d.kind==='V');
   if(kind==='configured'){
    const a=activeAnalyses[analysisIndex],out=activeOutputs[outputIndex],v=vs.find(s=>s.id.toUpperCase()==='VDD')??vs[0];
    const calculations=chosen.setup.calculations?.filter(d=>d.analysis===a?.analysis.kind)??[];
    if(!v||!a||(!out&&!calculations.length))throw Error('请启用分析并保存表达式或测量输出，并为图纸放置独立电源');
    const output=out??defaultOutput(nodes.at(-1)!);
    const bench:PvtBench={...basis,kind,mismatchRules:rulesForNewBench(),name:(chosen.setup.name+' · '+(out?.label??'表达式')).slice(0,80),graph:g,supply:v.id,calculations,configured:{analysis:structuredClone(a.analysis),output:structuredClone(output),order:'min'}};
    setDraft(d=>({...d,benches:[...d.benches,{...bench,...(d.physicalSamples&&{physicalMapping:suggestedPhysicalMapping(d.physicalSamples,bench.graph)})}]}));setError('');return;
   }
   if(vs.length<2||!nodes.length)throw Error('该图纸需要独立电源、测试输入电压源和输出节点');
   const supply=vs.find(s=>s.id.toUpperCase()==='VDD')??vs[0],noise=chosen.setup.noise;
   const src=vs.find(s=>s!==supply&&(s.id===(kind==='noise'?noise?.source:undefined)||s.id==='VOS'))??vs.find(s=>s!==supply)!;
   const analysis=chosen.setup.analyses.find(a=>a.analysis.kind===(kind==='offset'?'dc':'ac'))?.analysis;
   const output=chosen.setup.outputs.find(o=>nodes.includes(o.positive)&&o.enabled);
   const bench={...basis,graph:g,name:g.title.slice(0,40)+' · '+pvtMetrics[kind].name,supply:supply.id,source:src.id,positive:output?.positive??nodes.at(-1)!,negative:output?.negative||'0'};
   if(analysis)Object.assign(bench,{start:analysis.start,stop:analysis.stop,resolution:kind==='offset'?analysis.step:analysis.points});
   if(kind==='noise'&&noise)Object.assign(bench,{source:noise.source,positive:noise.positive,negative:noise.negative,start:noise.start,stop:noise.stop,resolution:noise.points,kfN:noise.kfN,kfP:noise.kfP});
   const analysisKind=kind==='offset'?'dc':kind==='gain'?'ac':undefined;
   const calculations=chosen.setup.calculations?.filter(d=>d.analysis===analysisKind);
   setDraft(d=>({...d,benches:[...d.benches,{...bench,calculations,mismatchRules:rulesForNewBench(),...(d.physicalSamples&&{physicalMapping:suggestedPhysicalMapping(d.physicalSamples,bench.graph)})}]}));setError('');
  }catch(e){setError((e as Error).message);}
 }
 async function action(fn:()=>Promise<unknown>){
  if(busy.current)return;busy.current=true;setPending(true);setError('');
  try{await fn();}catch(e){setError((e as Error).message);}finally{busy.current=false;setPending(false);}
 }
 async function inspect(row:PvtRow,metric?:string){
  if(!batch||!row.runId)return;
  const request=++token.current;setReading(true);setReplay(null);setError('');
  try{const run=await managed.run(batch.id,row.runId);if(request===token.current){setReplay({batchId:batch.id,run,row,metric});requestAnimationFrame(()=>evidence.current?.scrollIntoView({block:'nearest'}));}}
  catch(e){if(request===token.current)setError((e as Error).message);}
  finally{if(request===token.current)setReading(false);}
 }
 const validAxis=(a:number[],lo:number,hi:number)=>a.length>0&&a.every(n=>Number.isFinite(n)&&n>=lo&&n<=hi)&&new Set(a).size===a.length;
 const valid=validAxis(voltages,0,100)&&validAxis(temperatures,-55,150);
 return <section className="wb-pvt" aria-label="多测试台 PVT 条件矩阵"><h3>多测试台 PVT 条件矩阵</h3>
  <div className="pvt-fields"><label>矩阵名称<input value={draft.name} maxLength={80} onChange={e=>setDraft({...draft,name:e.target.value})}/></label>
   <label>电源电压 / V<input value={draft.voltages} onChange={e=>setDraft({...draft,voltages:e.target.value})}/></label>
   <label>温度 / °C<input value={draft.temperatures} onChange={e=>setDraft({...draft,temperatures:e.target.value})}/></label></div>
  <fieldset className="pvt-corners"><legend>工艺角 · NMOS / PMOS</legend>{corners.map(c=><label key={c}><input type="checkbox" checked={draft.corners.includes(c)} onChange={e=>setDraft({...draft,corners:corners.filter(corner=>corner===c?e.target.checked:draft.corners.includes(corner))})}/>{c}</label>)}</fieldset>
  <details><summary>{pvtModelVersion} · 模型与偏置约定</summary><p>教学 LEVEL=1 模型。相对图纸中的 KP 与 |VTO|，S 档分别乘 0.85 和增加 25 mV，F 档分别乘 1.15 和减去 25 mV。T 档使用图纸值。指定电源以矩阵电压作为直流供电，其余独立偏置保持各测试台的设定。</p>
  <p>折叠运放预设统一将输入管 M1 加宽 1%。高侧 VBP、VBPC 相对 VDD 保持固定压差，其余偏置以地为参考。失调保留 DC 差分输出唯一零点的符号。增益取扫频起点，噪声取指定频带内的输入参考 RMS。预设 KF 为 0，可在噪声测试台中调整。</p></details>
  <label><input type="checkbox" checked={!!draft.sampling} onChange={e=>{const enabled=e.target.checked;setDraft(d=>({...d,sampling:enabled?{count:12,seed:7}:undefined,physicalSamples:enabled?d.physicalSamples:undefined,benches:d.benches.map(b=>enabled&&!b.mismatchRules?.length?{...b,mismatchRules:[localVtoRule()]}:b)}));}}/> 每个 PVT 条件运行失配蒙特卡洛</label>
  {draft.sampling&&<><div className="pvt-fields"><label>每条件样本数<input type="number" min="2" max="1000" value={draft.sampling.count} onChange={e=>setDraft({...draft,sampling:{...draft.sampling!,count:Number(e.target.value)}})}/></label><label>失配种子<input type="number" min="0" max="4294967295" value={draft.sampling.seed} onChange={e=>setDraft({...draft,sampling:{...draft.sampling!,seed:Number(e.target.value)}})}/></label></div><p>先设定工艺角、VDD 和温度，再对选中的 MOS 实例独立抽样。同一测试台在各条件下复用同编号的标准化抽样，可配对比较。展开测试台可修改器件和失配幅度。</p></>}
  {draft.sampling&&<><label><input type="checkbox" checked={!!draft.physicalSamples} onChange={e=>{if(!e.target.checked){setDraft(d=>({...d,physicalSamples:undefined}));return;}try{updatePhysical(newPhysicalSampleSet(draft.benches[0].graph));setError('');}catch(e){setError((e as Error).message);}}}/> 跨测试台共用物理样本</label>{draft.physicalSamples&&<PhysicalSamplesEditor set={draft.physicalSamples} onChange={updatePhysical}/>}</>}
  <h4>参与矩阵的测试台</h4>{draft.benches.map((b,i)=><BenchFields key={i} physical={draft.physicalSamples} mismatch={!!draft.sampling} bench={b} update={patch=>setDraft(d=>({...d,benches:d.benches.map((v,j)=>j===i?{...v,...patch}:v)}))} remove={()=>setDraft(d=>({...d,benches:d.benches.filter((_,j)=>j!==i)}))}/>)}
  <div className="pvt-fields"><label>图纸与配置<select value={source} onChange={e=>{setSource(Number(e.target.value));setOutputIndex(0);setAnalysisIndex(0);}}>{sources.map((s,i)=><option key={i} value={i}>{s.title}</option>)}</select></label>
  <label>测试类型<select value={kind} onChange={e=>setKind(e.target.value as PvtKind)}>{kindNames.map(k=><option key={k} value={k}>{pvtMetrics[k].name}</option>)}</select></label>
  {kind==='configured'&&<><label>启用的分析<select value={analysisIndex} onChange={e=>setAnalysisIndex(Number(e.target.value))}>{activeAnalyses.map((a,i)=><option key={i} value={i}>{a.analysis.kind.toUpperCase()}</option>)}</select></label>
   <small>同时验收该分析的 {chosenSource.setup.calculations?.filter(d=>d.analysis===activeAnalyses[analysisIndex]?.analysis.kind).length??0} 个已保存表达式</small><label>启用的测量<select value={outputIndex} onChange={e=>setOutputIndex(Number(e.target.value))}>{activeOutputs.map((o,i)=><option key={i} value={i}>{o.label}</option>)}</select></label></>}
  <button disabled={draft.benches.length>=8} onClick={add}>加入测试台</button><button onClick={()=>{setDraft(draftExample());setError('');}}>载入折叠运放示例</button><button onClick={()=>{setDraft(draftExample(calculatorPvtExample()));setError('');}}>载入 SRAM 与积分器表达式矩阵</button><button onClick={()=>{setDraft(draftExample(mismatchPvtExample()));setError('');}}>载入 SRAM 与积分器 PVT × 失配示例</button><button onClick={()=>{setDraft(draftExample(mismatchPvtExample(4)));setError('');}}>四样本初筛 · SRAM 与积分器</button></div>
  <button onClick={sharedExample}>载入共享物理样本 · 折叠运放三指标</button>
  <p>{conditions} 个条件 × {draft.benches.length} 个测试台{draft.sampling?' × '+draft.sampling.count+' 个样本':''} = <strong>{count} 次求解</strong> · 并行 {parallelism} · 每批上限 {maxJobs}</p>
  {!valid&&<p role="alert">电压和温度请分别输入互异数值，以逗号或空格分隔。电压范围 0–100 V，温度 −55 至 150 °C。</p>}
  <button className="sch-run" disabled={pending||!valid||!count||fixtures>pvtMaxJobs||count>maxJobs||!!draft.sampling&&(!Number.isInteger(draft.sampling.count)||draft.sampling.count<2||draft.sampling.count>1000||!Number.isInteger(draft.sampling.seed)||draft.sampling.seed<0||draft.sampling.seed>0xffffffff)} onClick={()=>void action(async()=>{onPrepareRun?.();const b=await managed.startPvt({...draft,voltages,temperatures},parallelism);onSelect(b.id);})}>运行 PVT 矩阵</button>
  {error&&<p role="alert">{error}</p>}
  {batch&&<section className="pvt-results"><h4>按条件对比</h4><label>归档矩阵<select value={batch.id} onChange={e=>onSelect(e.target.value)}>{batches.map(b=><option key={b.id} value={b.id}>{b.name} · {new Date(b.at).toLocaleString()}</option>)}</select></label>
   <WorkbenchBatchActions batch={batch} disabled={pending} failed={batch.failed} unfinished={batch.unfinished} onStop={()=>void action(()=>managed.stop(batch.id))} onRetry={mode=>void action(()=>{onPrepareRun?.();return managed.retryPvt(batch.id,mode,parallelism);})}/>
   <p>{batch.report.modelVersion} · 已获得有效指标 {batch.report.rows.filter(r=>r.state==='done').length}/{batch.total} 项。{batch.report.sampling?'样本编号、种子和参数随原始运行归档。':'各测试台按有效点独立选取最差条件。'}</p>
   {batch.report.sampling?<><PhysicalJointResults key={batch.id} report={batch.report} inspect={(r,m)=>void inspect(r,m)}/><PvtMismatchResults key={batch.id} report={batch.report} canAppend={!pending&&!batch.unfinished&&batch.state!=='running'&&batch.state!=='stopping'} append={targets=>{onPrepareRun?.();return managed.appendPvt(batch.id,targets,parallelism);}} read={id=>managed.run(batch.id,id)} primary={(run,row,close)=><Evidence run={run} test={batch.report.tests[row.bench]} model={batch.report.modelVersion} row={row} close={close}/>}/>
   {batch.report.physicalSamples&&<div ref={evidence}>{reading&&<p role="status">正在读取该物理样本…</p>}{replay?.batchId===batch.id&&<Evidence key={replay.run.id} metric={replay.metric} run={replay.run} test={batch.report.tests[replay.row.bench]} model={batch.report.modelVersion} row={replay.row} close={()=>setReplay(null)}/>}</div>}</>:<>
   {batch.report.tests.map((test,i)=>test.calculations?.length?<BatchCalculationResults key={batch.id+'/'+i} title={test.name+' · 表达式验收'} definitions={test.calculations} points={d=>batch.report.rows.filter(r=>r.bench===i).map(r=>{const c=batch.report.conditions[r.condition];return {verdict:expressionVerdict(test.calculations??[],r.calculations),label:c.corner+' · '+c.voltage+' V · '+c.temperature+' °C',runId:r.runId,metric:r.calculations?.find(m=>m.id===d.id),state:states[r.state]};})} hasRun={id=>batch.runIds.includes(id)} read={id=>managed.run(batch.id,id)}/>:null)}
   <MatrixResults report={batch.report} inspect={r=>void inspect(r)}/>
   <div ref={evidence}>{reading&&<p role="status">正在读取该条件的求解记录…</p>}{replay?.batchId===batch.id&&<Evidence key={replay.run.id} run={replay.run} test={batch.report.tests[replay.row.bench]} model={batch.report.modelVersion} row={replay.row} close={()=>setReplay(null)}/>}</div></>}</section>}
 </section>;
}
