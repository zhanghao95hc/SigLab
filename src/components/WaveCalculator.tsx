import { formulaStyle } from '../signalStyle';
import { ScMeasurementRoles } from './ScMeasurementRoles';
import { measureScIntegrator } from '../schematicExamples';
import { timingEdges } from '../workbenchTiming';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Calculator, Crosshair, Play, Save, Trash2 } from 'lucide-react';
import { calculatorExamples, type CalculatorExample } from '../calculatorExamples';
import { gradeCalculation } from '../batchCalculations';
import { calcMetrics, validateCalculations, type CalcDefinition, type CalcMetric } from '../waveCalculationSpec';
import { evaluateCalculation, type CalcResult } from '../waveCalculator';
import { signalFormula, type Projection } from '../waveExpression';
import type { CircuitResult } from '../schematic';
import type { OutputSpec } from '../workbenchExperiment';
import type { ResolvedTimingWindow } from '../workbenchTiming';
import { formatMosValue as fmt } from '../schematicMos';
import { WavePlot } from './WorkbenchWavePlot';
import './wave-calculator.css';

type Props={
 onDerived?:(result:CalcResult)=>void;
 requestedCalculation?:{at:string;id:string;calculationId?:string};
 requestedDraft?:{id:string;formula:string;name:string;resultAt:string;analysis:CalcDefinition['analysis']};
 result:CircuitResult|null;definitions:CalcDefinition[];setDefinitions:(items:CalcDefinition[])=>void;readOnly:boolean;
 onExample:(id:CalculatorExample)=>void;busy:boolean;cursors:[number,number];range:[number,number];axisUnit:string;
 active:number;setActive:(i:number)=>void;onCursor:(x:number)=>void;onLocate:(win:ResolvedTimingWindow)=>void;
 onRange?:(start:number,stop:number)=>void;onFullRange:()=>void;onProbe:(kind:"V"|"I",name:string)=>void;probeDisabled:boolean;picking:boolean;onPick:(fn:((formula:string)=>void)|null)=>void;outputs:OutputSpec[];
};
const newDraft=(analysis:CalcDefinition['analysis']):CalcDefinition=>({id:crypto.randomUUID(),name:'',formula:'',analysis,projection:analysis==='ac'?'mag':'real',metric:'last',level:'0'});
function windowLabel(d:CalcDefinition){
 const w=d.window;
 if(!w)return '全程';
 if(w.mode==='range')return '固定 A–B';
 return w.trigger.node+' 第 '+w.occurrence+' 个'+(w.mode==='cycle'?'周期':'边沿');
}
export function WaveCalculator(p:Props){
 const {result,definitions}=p;
 const kind=result?.analysis.kind;
 const canMeasure=!!result&&!result.noise&&(kind==='ac'||kind==='dc'||kind==='tran');
 const matching=useMemo(()=>definitions.filter(d=>d.analysis===kind),[definitions,kind]);
 const [draft,setDraft]=useState<CalcDefinition>(()=>matching[0]??newDraft(kind==='ac'||kind==='dc'?kind:'tran'));
 const [windowMode,setWindowMode]=useState<'all'|'ab'|'saved'>(draft.window?'saved':'all');
 const [preview,setPreview]=useState<CalcResult|null>(null),[notice,setNotice]=useState(''),[selection,setSelection]=useState('');
 const editor=useRef<HTMLInputElement>(null),plot=useRef<HTMLDivElement>(null);
 const pendingCaret=useRef<number|null>(null);
 // Restore the caret as soon as React commits the insertion. A later animation
 // frame could steal focus after the user has moved to the measurement name.
 useLayoutEffect(()=>{
  const caret=pendingCaret.current;
  if(caret===null)return;
  pendingCaret.current=null;
  editor.current?.focus();
  editor.current?.setSelectionRange(caret,caret);
 },[draft]);
 useEffect(()=>{
  if(!p.requestedDraft||p.requestedDraft.resultAt!==result?.at)return;
  setDraft({...newDraft(p.requestedDraft.analysis),...p.requestedDraft});setPreview(null);setWindowMode('all');setNotice('已从选中的网络新建表达式。');
 },[p.requestedDraft,result?.at]);
 useEffect(()=>{if(p.requestedCalculation?.at!==result?.at||!p.requestedCalculation?.calculationId||!result)return;const d=definitions.find(d=>d.id===p.requestedCalculation!.calculationId);if(d)openResult(evaluateCalculation(result,d));},[p.requestedCalculation?.id,result?.at]);
 const saved=useMemo(()=>canMeasure?matching.map(d=>evaluateCalculation(result!,d)):[],[result,matching,canMeasure]);
 const figures=useMemo(()=>preview?[{id:preview.definition.id,label:preview.definition.name,...formulaStyle(preview.definition.formula),points:preview.points}]:[],[preview]);
 const sources=useMemo(()=>{
  const plotted=p.outputs.filter(o=>o.kind!=='mos'&&(o.kind!=='gain'||kind==='ac')).map(o=>[signalFormula(o),o.label]);
  const raw=[...(result?.nodes??[]).map(n=>'V('+n+')'),...(result?.branchCurrents?.sources??[]).map(n=>'I('+n+')')];
  return {plotted,raw};
 },[p.outputs,result,kind]);
 function patch(change:Partial<CalcDefinition>){setDraft(d=>({...d,...change}));setNotice('');}
 function insert(token:string,space=false){
  const input=editor.current;if(!input)return;
  const start=input.selectionStart??draft.formula.length,end=input.selectionEnd??start;
  const part=space?' '+token+' ':token;
  pendingCaret.current=start+part.length;
  setDraft(d=>({...d,formula:d.formula.slice(0,start)+part+d.formula.slice(end)}));
  setNotice('');
 }
 function show(value:CalcResult,scroll:boolean){
  setPreview(value);if(value.window)p.onLocate(value.window);
  p.onDerived?.(value);
  if(scroll)(plot.current?.ownerDocument.defaultView??window).requestAnimationFrame(()=>plot.current?.scrollIntoView({block:'nearest'}));
 }
 function evaluate(save:boolean){
  if(!canMeasure||!result)return;
  try{
   const window=windowMode==='all'?undefined:windowMode==='ab'?{mode:'range' as const,start:String(Math.min(...p.cursors)),stop:String(Math.max(...p.cursors))}:draft.window;
   const name=draft.name.trim()||draft.formula.trim().slice(0,80);
   const [d]=validateCalculations([{...draft,name,window}]);
   const v=evaluateCalculation(result,d);
   if(!v.points.length||!v.window)throw Error(v.message);
   if(save){
    const next=definitions.some(x=>x.id===d.id)?definitions.map(x=>x.id===d.id?d:x):[...definitions,d];
    p.setDefinitions(validateCalculations(next));setDraft(d);setWindowMode(d.window?'saved':'all');
   }
   show(v,false);setNotice(save?'已保存到当前测试和本次运行记录。':v.value===null?v.message:'已按所选窗口计算。');
  }catch(error){setPreview(null);setNotice((error as Error).message);}
 }
 function openResult(v:CalcResult){
  p.onPick(null);setDraft(v.definition);setWindowMode(v.definition.window?'saved':'all');setNotice('');show(v,true);
 }
 function fresh(){
  p.onPick(null);setDraft(newDraft(kind==='ac'||kind==='dc'?kind:'tran'));setWindowMode('all');setPreview(null);setNotice('');setSelection('');
 }
 const described=preview?.definition;
 return <section className="wb-calculator" aria-label="波形计算器">
  <header><h3><Calculator size={18}/>波形计算器</h3><span>{canMeasure?kind?.toUpperCase()+' · '+result!.rows.length+' 组样本':'选择一个实例或先运行 AC、DC、TRAN'}</span></header>
  <details className="calc-examples" open={!canMeasure||undefined}><summary>三个可运行的测量实例</summary><div>{(Object.entries(calculatorExamples) as [CalculatorExample,typeof calculatorExamples.rc][]).map(([id,e])=><article key={id}><strong>{e.title}</strong><p>{e.detail}</p><button disabled={p.busy} onClick={()=>p.onExample(id)} aria-label={'载入并运行 '+e.title}><Play size={13}/>载入并运行</button></article>)}</div></details>
  {canMeasure&&<><div className="calc-editor">
   <label className="calc-formula">表达式<input ref={editor} aria-label="计算器表达式" placeholder="例如 V(OUT) / V(IN)" maxLength={360} value={draft.formula} onChange={e=>patch({formula:e.target.value})}/></label>
   <div className="calc-toolbar"><select aria-label="可插入曲线" value={selection} onChange={e=>setSelection(e.target.value)}><option value="">选择一条曲线</option><optgroup label="已配置输出">{sources.plotted.map(([f,label],i)=><option key={i} value={f}>{label} · {f}</option>)}</optgroup>{matching.length>0&&<optgroup label="已保存表达式的原始曲线">{matching.map(d=><option key={d.id} value={'('+d.formula+')'}>{d.name}</option>)}</optgroup>}<optgroup label="原始波形">{sources.raw.map(f=><option key={f} value={f}>{f}</option>)}</optgroup></select><button disabled={!selection} onClick={()=>insert(selection)}>插入曲线</button>
    {['+','-','*','/','(',')'].map(op=><button key={op} aria-label={'插入 '+op} onClick={()=>insert(op,op!=='('&&op!==')')}>{op}</button>)}
    <button aria-pressed={p.picking} onClick={()=>{if(p.picking){p.onPick(null);return;}p.onPick(f=>insert(f));}}><Crosshair size={14}/>{p.picking?'取消图上取曲线':'从图上选曲线'}</button>
   </div>
   {p.picking&&<p role="status">点击下方输出图例或一条实线，将该曲线插入表达式。</p>}
   <div className="calc-fields">
   <label>测量<select aria-label="计算器测量" value={draft.metric} onChange={e=>{const metric=e.target.value as CalcMetric;patch({metric,reference:undefined,...(metric==='bandwidth'?{projection:'db'}:{})});}}>{Object.entries(calcMetrics).filter(([m])=>m==='last'||(kind==='ac'?m==='bandwidth':kind==='tran'&&m!=='bandwidth')).map(([v,t])=><option key={v} value={v}>{t}</option>)}</select></label>
   {kind==='ac'&&<label>AC 表示<select aria-label="计算器 AC 表示" value={draft.projection} disabled={draft.metric==='bandwidth'} onChange={e=>patch({projection:e.target.value as Projection})}><option value="real">实部</option><option value="mag">幅值</option><option value="db">幅度 dB</option><option value="phase">展开相位 °</option></select></label>}
   <label>测量窗口<select aria-label="计算器窗口" value={windowMode} onChange={e=>setWindowMode(e.target.value as typeof windowMode)}><option value="all">全程</option><option value="ab">取当前 A–B</option>{draft.window&&<option value="saved">{windowLabel(draft)} · 已保存</option>}</select></label>
   {['endError','rising','falling'].includes(draft.metric)&&<label>{draft.metric==='endError'?'参考终值':'交叉阈值'}{draft.reference?<span>前一相末输出 + 理想步进 <button onClick={()=>patch({reference:undefined,scRoles:undefined})}>改用固定值</button></span>:<input aria-label="计算器阈值或目标" value={draft.level} onChange={e=>patch({level:e.target.value})}/>}</label>}
   <label>验收下限<input aria-label="表达式验收下限" placeholder="不限" value={draft.lower??''} onChange={e=>patch({lower:e.target.value})}/></label>
   <label>验收上限<input aria-label="表达式验收上限" placeholder="不限" value={draft.upper??''} onChange={e=>patch({upper:e.target.value})}/></label>
   <label>名称<input aria-label="计算器名称" maxLength={80} value={draft.name} placeholder="以表达式命名" onChange={e=>patch({name:e.target.value})}/></label>
   </div><div className="calc-actions"><button onClick={()=>evaluate(false)}>计算并绘图</button><button disabled={p.readOnly} onClick={()=>evaluate(true)}><Save size={14}/>保存表达式</button><button onClick={fresh}>新建表达式</button></div>
   <small>支持 V(a,b)、I(源)、四则运算和工程数值，如 1mV。AC 先做复数运算，再转换显示单位。</small>
  </div>
  {p.readOnly&&<p>正在查看运行快照。回到匹配的当前测试即可保存表达式。</p>}
  {notice&&<p className="wb-message" role="status">{notice}</p>}
  {canMeasure&&kind==='tran'&&draft.metric==='endError'&&<ScMeasurementRoles key={draft.id} result={result!} initial={draft.scRoles} onApply={roles=>{
   const sample=measureScIntegrator(result!,roles)[1];
   const start=timingEdges(result!,{node:roles.integrateClock,direction:'rising',threshold:roles.integrateThreshold})[1];
   if(!sample||start===undefined)throw Error('未识别到两个完整积分相，请核对时钟、节点、电容路径和相末偏移。');
   patch({reference:'sc-step',scRoles:roles,formula:'V('+roles.output+')',window:{mode:'range',start:String(start),stop:String(sample.time)}});setWindowMode('saved');
  }}/>}
  {!!saved.length&&<div className="calc-saved"><h4>已保存的测量</h4>{saved.map(v=><div key={v.definition.id}><button className="calc-result" data-calculation={v.definition.id} data-value={v.value??undefined} onClick={()=>openResult(v)}><span><strong>{v.definition.name}</strong><code>{v.definition.formula}</code></span><span>{windowLabel(v.definition)} · {calcMetrics[v.definition.metric]}{(v.definition.lower||v.definition.upper)&&' · '+({pass:'通过',fail:'未通过',info:'未设限值',unavailable:'不可测'})[gradeCalculation(v.value,v.definition).status]}</span><b>{v.value===null?'不可用':fmt(v.value,v.metricUnit,6)} ↗</b></button><button disabled={p.readOnly} aria-label={'删除表达式 '+v.definition.name} onClick={()=>{p.setDefinitions(definitions.filter(x=>x.id!==v.definition.id));if(draft.id===v.definition.id)fresh();}}><Trash2 size={14}/></button></div>)}</div>}
  {(preview?.points.length||windowMode==='ab')?<div ref={plot} className="calc-evidence">
   <div className="calc-cursors" role="group" aria-label="计算器游标">{(['A','B'] as const).map((l,i)=><button key={l} aria-pressed={p.active===i} data-calc-cursor={l} data-position={p.cursors[i]} onClick={()=>p.setActive(i)}>移动 {l} · {fmt(p.cursors[i],p.axisUnit,6)}</button>)}<button onClick={p.onFullRange}>显示全程</button></div>
   {preview?.points.length?<><div className="calc-readout"><strong>{described!.name}</strong><code>{described!.formula}</code><output>{preview.value===null?'不可用':fmt(preview.value,preview.metricUnit,6)}</output></div>
   <WavePlot plotId="wb-calculator-plot" title="计算结果波形" traces={figures} unit={preview.unit} domain={p.range} log={kind==='ac'} cursors={p.cursors} active={p.active} onCursor={p.onCursor} onRange={p.onRange} focus="" xLabel={kind==='ac'?'频率 / Hz':kind==='tran'?'时间 / s':'扫描量 / '+p.axisUnit} axisUnit={p.axisUnit} annotation={preview.window?{id:described!.id,label:calcMetrics[described!.metric],window:preview.window,marker:preview.marker}:undefined}/>
   <div className="calc-operands"><small>操作数定位</small>{preview.operands.map(o=><button key={o.kind+o.name} disabled={p.probeDisabled} onClick={()=>p.onProbe(o.kind,o.name)}>{o.kind}({o.name})</button>)}</div>
   {preview.target!==undefined&&<small>相末参考值 · {fmt(preview.target,preview.unit,7)}</small>}
   {preview.message&&<small>{preview.message}</small>}</>:<p>在下方波形图上先后移动 A、B，再点击「计算并绘图」。</p>}
  </div>:preview?.message&&<p role="status">{preview.message}</p>}
  </>}
 </section>;
}

