import { WavePlot, type Trace } from './WorkbenchWavePlot';
import { WaveCalculator } from './WaveCalculator';
import { signalFormula } from '../waveExpression';
import type { CalcDefinition } from '../waveCalculationSpec';
import type { CalculatorExample } from '../calculatorExamples';
import { NoiseResults } from './NoiseResults';
import { lazy,memo,Suspense,type ReactNode,useEffect, useMemo,useRef, useState } from 'react';
import { Crosshair, Download, Plus, RotateCcw, Trash2 } from 'lucide-react';
import type { CircuitResult } from '../schematic';
import type { OutputSpec, WorkbenchRun } from '../workbenchExperiment';
import { measureLabels, schematicDesignKey, supportsTimingWindow } from '../workbenchExperiment';
import { computeOutput, defaultOutput, outputCsv, outputExpression, sampleAt } from '../workbenchWaveforms';
import type { ComputedOutput } from '../workbenchWaveforms';
import { formatMosValue as fmt } from '../schematicMos';
import { mosOpFields, parseEngineering } from '../schematic';
import { download as downloadFile } from '../storage';
import { initialTimingTarget, timingSummary, WorkbenchTimingEditor } from './WorkbenchTimingEditor';
import type { ResolvedTimingWindow } from '../workbenchTiming';
import { SignalSpectrum } from './SignalSpectrum';
import { evaluateCalculation,type CalcResult } from '../waveCalculator';
const ResultStatistics=lazy(()=>import('./ResultStatistics').then(m=>({default:m.ResultStatistics})));
// Leave analysis controls mounted to retain their drafts. While hidden, ignore
// cursor and zoom updates for the same result and catch up on the next reveal.
const AnalysisContent=memo(function AnalysisContent({children}:{children:ReactNode;visible:boolean;result:Props['result']}){
 return children;
},(previous,next)=>!next.visible&&previous.result===next.result);
const colors=['#67d8cd','#e8b66f','#84adff','#bdabf3','#ec95bd','#a8d77b'];
const windowText=(window:ResolvedTimingWindow)=>fmt(window.start,'s',6)+' ～ '+fmt(window.stop,'s',6);
type Props={requestedDraft?:{id:string;formula:string;name:string;resultAt:string;analysis:"ac"|"dc"|"tran"};requestedFocus?:{at:string;id:string};requestedLocation?:{at:string;id:string;outputId?:string;calculationId?:string;window?:ResolvedTimingWindow;marker?:number};panel:'calculator'|'plot'|'spectrum'|'statistics'|null;calculatorOpened:boolean;onPanel:(pane:'calculator'|'plot')=>void;calculations:CalcDefinition[];onCalculations:(v:CalcDefinition[])=>void;onExample:(id:CalculatorExample)=>void;busy:boolean;frozenSpecs?:boolean;onLiveSpecs?:()=>void;outputsOpen?:boolean;onOutputsOpen?:(v:boolean)=>void;configurationMismatch?:boolean;result:CircuitResult|null;outputs:OutputSpec[];onOutputs:(v:OutputSpec[])=>void;nodes:string[];sources:string[];mosPaths?:string[];onMos?:(path:string,jump?:boolean)=>void;probeNode?:string;onProbe:(node:string,negative?:string,jump?:boolean)=>void;onLocateSource?:(id:string)=>void;reference?:CircuitResult;referenceLabel?:string;history?:WorkbenchRun[];stale:boolean};
export function WorkbenchWaveforms(p:Props){
 const surface=useRef<HTMLElement>(null);function download(name:string,content:string,type:string){downloadFile(name,content,type,surface.current?.ownerDocument);}
 const [spectrumRange,setSpectrumRange]=useState<'all'|'view'|'cursors'|'measurement'>('view');
 const [analysisVisited,setAnalysisVisited]=useState({spectrum:false,statistics:false});
 useEffect(()=>{if(p.panel==='spectrum'||p.panel==='statistics'){const panel=p.panel;setAnalysisVisited(v=>v[panel]?v:{...v,[panel]:true});}},[p.panel]);
 const [analysisChoice,setAnalysisChoice]=useState(''),[derivedPreview,setDerivedPreview]=useState<{at:string;result:CalcResult}|null>(null);
 const [pick,setPick]=useState<((formula:string)=>void)|null>(null);
 useEffect(()=>{if(p.panel!=='plot')setPick(null);},[p.panel]);
 const [spectrumOpen,setSpectrumOpen]=useState(false);
 const [family,setFamily]=useState(false),[viewKey,setViewKey]=useState('');
 const [kind,setKind]=useState<OutputSpec['kind']>('voltage'),[positive,setPositive]=useState(''),[negative,setNegative]=useState('0'),[reference,setReference]=useState(''),[referenceNeg,setReferenceNeg]=useState('0'),[display,setDisplay]=useState<OutputSpec['display']>('mag');
 const [message,setMessage]=useState(''),[focus,setFocus]=useState(''),[active,setActive]=useState(0),[storedCursors,setCursors]=useState<[number,number]>([.25,.75]),[storedRange,setRange]=useState<[number,number]>([0,1]),[rangeText,setRangeText]=useState(['0','1']);
 const result=p.result,ac=result?.analysis.kind==='ac',axisUnit=ac?'Hz':result?.analysis.kind==='tran'?'s':result?.snapshot.devices.find(d=>d.id===result.analysis.source)?.kind==='I'?'A':'V';
 const specs=useMemo(()=>p.outputs.length?p.outputs:p.probeNode?[defaultOutput(p.probeNode)]:[],[p.outputs,p.probeNode]);
 const computed=useMemo(()=>result?specs.map(s=>computeOutput(result,s)):[],[result,specs]);
 const analyzing=analysisVisited.spectrum||analysisVisited.statistics||p.panel==='spectrum'||p.panel==='statistics';
 const derived=useMemo(()=>analyzing&&result?p.calculations.filter(d=>d.analysis===result.analysis.kind).map(d=>evaluateCalculation(result,d)):[],[analyzing,result,p.calculations]);
 const analysisSignals=useMemo(()=>{
  const signals=computed.filter(o=>o.spec.enabled&&o.spec.kind!=='mos').map(o=>({id:o.spec.id,label:o.spec.label,unit:o.unit,points:o.points,window:o.window,expression:o.expression}));
  const calculations=derivedPreview&&derivedPreview.at===result?.at?[...derived.filter(d=>d.definition.id!==derivedPreview.result.definition.id),derivedPreview.result]:derived;
  for(const calc of calculations)if(calc.points.length){const temporary=!p.calculations.some(d=>JSON.stringify(d)===JSON.stringify(calc.definition));signals.push({id:'calc:'+calc.definition.id,label:(temporary?'临时计算 · ':'')+calc.definition.name+' · '+calc.definition.formula,unit:calc.unit,points:calc.points,window:calc.window,expression:calc.definition.formula});}
  return signals;
 },[computed,derived,derivedPreview,result?.at,p.calculations]);
 const fftSignal=analysisSignals.find(s=>s.id===analysisChoice)??analysisSignals.find(s=>s.id===focus)??analysisSignals[0];
 const spectralOutput=computed.find(o=>o.spec.kind!=='mos'&&o.points.length>=64&&(focus?o.spec.id===focus:o.spec.enabled));
 const toneSource=result?.snapshot.devices.filter(d=>d.kind==='V'&&d.values.wave==='SIN')??[];
 const spectralFrequency=toneSource.length===1?parseEngineering(toneSource[0].values.frequency):undefined;
 const designKey=useMemo(()=>result&&(family||p.reference)?schematicDesignKey(result.snapshot):null,[result,family,p.reference]);
 const compatible=useMemo(()=>!!result&&!!p.reference&&result.analysis.kind===p.reference.analysis.kind
  &&(result.analysis.kind!=='dc'||result.analysis.source===p.reference.analysis.source)
  &&designKey===schematicDesignKey(p.reference.snapshot),[result,p.reference,designKey]);
 const references=useMemo(()=>{
  if(!result)return [];
  if(!family)return p.reference&&compatible?[{label:p.referenceLabel||p.reference.at,result:p.reference}]:[];
  const matches:{label:string;result:CircuitResult}[]=[];
  for(const run of p.history||[]){
   const other=run.result;
   if(!other||other.analysis.kind!==result.analysis.kind)continue;
   if(other.at===result.at&&other.netlist===result.netlist)continue;
   if(result.analysis.kind==='dc'&&other.analysis.source!==result.analysis.source)continue;
   if(schematicDesignKey(other.snapshot)!==designKey)continue;
   matches.push({label:run.label,result:other});
   if(matches.length===4)break;
  }
  return matches;
 },[family,p.history,p.reference,p.referenceLabel,compatible,result,designKey]);
 const previous=useMemo(()=>references.map(r=>({label:r.label,outputs:specs.map(s=>computeOutput(r.result,s))})),[references,specs]);
 const domain=useMemo<[number,number]>(()=>{if(!result?.rows.length)return[0,1];const a=result.rows[0][0],b=result.rows.at(-1)![0];return a===b?[a,a+1]:[Math.min(a,b),Math.max(a,b)];},[result]);
 const resultKey=(result?.at||'')+'|'+(result?.netlist||''),freshCursor=(n:number)=>ac?10**(Math.log10(domain[0])+(Math.log10(domain[1])-Math.log10(domain[0]))*n):domain[0]+(domain[1]-domain[0])*n;
 const range=viewKey===resultKey?storedRange:domain,cursors:[number,number]=viewKey===resultKey?storedCursors:[freshCursor(.25),freshCursor(.75)];
 useEffect(()=>{setPick(null);setViewKey(resultKey);setRange(domain);setRangeText(domain.map(String));setCursors([freshCursor(.25),freshCursor(.75)]);setFocus('');},[resultKey,domain,ac]);
 const groups=useMemo(()=>{const map=new Map<string,{output:ComputedOutput;index:number}[]>();computed.forEach((output,index)=>{if((output.spec.enabled||focus===output.spec.id&&!!output.window)&&output.spec.kind!=='mos'&&output.points.length){const list=map.get(output.unit)||[];list.push({output,index});map.set(output.unit,list);}});return [...map];},[computed,focus]);
 const groupedTraces=useMemo(()=>groups.map(([unit,entries])=>{const traces:Trace[]=entries.map(({output,index})=>({id:output.spec.id,label:output.spec.label,color:colors[index%colors.length],points:output.points}));previous.forEach((ref,k)=>entries.forEach(({output,index})=>{const old=ref.outputs.find(o=>o.spec.id===output.spec.id);if(old&&old.unit===unit&&old.points.length)traces.push({id:`ref-${k}-`+output.spec.id,label:ref.label+' · '+output.spec.label,color:family?colors[(k+1)%colors.length]:colors[index%colors.length],points:old.points,dashed:true,dash:['6 4','2 3','10 3 2 3'][index%3]});}));return{unit,traces};}),[groups,previous,family]);
 const mosPaths=[...new Set([...(p.mosPaths||[]),...(result?.mosOperatingPoints.map(m=>m.path)||[])])];
 const nodes=[...new Set(['0',...p.nodes,...result?.nodes||[]])],sources=[...new Set([...p.sources,...result?.branchCurrents?.sources||[]])];
 function pickTrace(id:string){
  const spec=specs.find(s=>s.id===id);
  if(pick&&spec&&spec.kind!=='mos'){pick(signalFormula(spec));setPick(null);p.onPanel('calculator');return true;}
  return false;
 }
 function focusOutput(spec:OutputSpec){
  setFocus(focus===spec.id?'':spec.id);
  if(p.stale||p.configurationMismatch)return;
  if(spec.kind==='voltage'||spec.kind==='gain')p.onProbe(spec.positive,spec.negative);
  if(spec.kind==='mos')p.onMos?.(spec.positive);
 }
 function edit(id:string,patch:Partial<OutputSpec>){p.onOutputs(specs.map(s=>s.id===id?{...s,...patch}:s));}
 function editMeasure(spec:OutputSpec,measure:OutputSpec['measure']){
  edit(spec.id,{measure,target:initialTimingTarget(measure),window:supportsTimingWindow(spec.kind,measure)?spec.window:undefined});
 }
 function add(){if(p.outputs.length>=12)return;const node=positive||(kind==='mos'?mosPaths[0]:kind==='current'?sources[0]:p.probeNode||nodes.find(n=>n!=='0'))||'';if(!node)return setMessage('请选择有效的节点或电压源。');if(kind==='gain'&&!reference)return setMessage('请选择 AC 增益的输入参考节点。');const spec:OutputSpec={...defaultOutput(node,crypto.randomUUID()),kind,negative,reference:kind==='gain'&&referenceNeg!=='0'?reference+','+referenceNeg:kind==='mos'?reference||'gm':reference,display:kind==='mos'?'real':display,measure:kind==='gain'&&display==='db'?'bandwidth':'last'};spec.label=outputExpression(spec);p.onOutputs([...p.outputs,spec]);setMessage('输出已添加；测量直接使用本次原始求解数据，无需重跑。');}
 const updateCursor=(v:number)=>setCursors(old=>active===0?[v,old[1]]:[old[0],v]);
 const normalized=(v:number)=>ac?(Math.log10(v)-Math.log10(domain[0]))/(Math.log10(domain[1])-Math.log10(domain[0])):(v-domain[0])/(domain[1]-domain[0]);
 const fromFraction=(v:number)=>ac?10**(Math.log10(domain[0])+v*(Math.log10(domain[1])-Math.log10(domain[0]))):domain[0]+v*(domain[1]-domain[0]);
 function setWindow(a:number,b:number){if(!Number.isFinite(a)||!Number.isFinite(b)||a>=b||a<domain[0]||b>domain[1]){setMessage('横轴范围应位于本次求解窗口内，且起点小于终点。');return;}setRange([a,b]);setRangeText([String(a),String(b)]);setMessage('已调整显示横轴；指标继续按各自的测量窗口计算。');}
 function viewWindow(a:number,b:number){
  if(!Number.isFinite(a)||!Number.isFinite(b)||a>=b||ac&&(a<=0||b<=0))return;
  const tr=(x:number)=>ac?Math.log10(x):x,iv=(x:number)=>ac?10**x:x;
  const min=tr(domain[0]),max=tr(domain[1]);let lo=tr(a),hi=tr(b);
  if(hi-lo>=max-min){setWindow(...domain);return;}if(lo<min){hi+=min-lo;lo=min;}if(hi>max){lo-=hi-max;hi=max;}
  setWindow(Math.max(domain[0],iv(lo)),Math.min(domain[1],iv(hi)));
 }
 function zoomMeasurement(output:ComputedOutput){
  const w=output.window!;
  const padding=(w.stop-w.start)*.09;
  setFocus(output.spec.id);
  setWindow(Math.max(domain[0],w.start-padding),Math.min(domain[1],w.stop+padding));
  (surface.current?.ownerDocument.defaultView??window).requestAnimationFrame(()=>surface.current?.ownerDocument.getElementById('wb-plot-'+output.unit)?.scrollIntoView({block:'nearest'}));
 }
 function locateCalculation(w:ResolvedTimingWindow){
  const a=normalized(w.start),b=normalized(w.stop),margin=(b-a)*.08;
  const left=a<=margin?domain[0]:fromFraction(a-margin),right=b+margin>=1?domain[1]:fromFraction(b+margin);
  setCursors([w.start,w.stop]);setRange([left,right]);setRangeText([String(left),String(right)]);
 }
 useEffect(()=>{if(p.requestedFocus?.at===result?.at&&p.requestedFocus)setFocus(p.requestedFocus.id);},[p.requestedFocus,result?.at]);
 useEffect(()=>{const request=p.requestedLocation;if(!request||request.at!==result?.at)return;if(request.outputId)setFocus(request.outputId);if(request.window)locateCalculation(request.window);},[p.requestedLocation,result?.at]);
 const fftRange=spectrumRange==='view'?range:spectrumRange==='cursors'?[Math.min(...cursors),Math.max(...cursors)]:spectrumRange==='measurement'&&fftSignal?.window?[fftSignal.window.start,fftSignal.window.stop]:domain;
 return <section ref={surface} hidden={!p.panel} className="sch-panel wb-waveforms" id="workbench-waveforms" data-tool={p.panel} aria-label={p.panel==='calculator'?'计算器工作区':'波形与指标'}>
  {(analysisVisited.statistics||p.panel==='statistics')&&<div hidden={p.panel!=='statistics'}><AnalysisContent result={result} visible={p.panel==='statistics'}><Suspense fallback={<p>载入幅值分布…</p>}><ResultStatistics curves={analysisSignals} window={[Math.min(...cursors),Math.max(...cursors)]} axisUnit={axisUnit}/></Suspense></AnalysisContent></div>}
  {(analysisVisited.spectrum||p.panel==='spectrum')&&<section hidden={p.panel!=='spectrum'} aria-label="结果频谱分析"><AnalysisContent result={result} visible={p.panel==='spectrum'}><h2 className="rb-analysis-heading">FFT 与失真分析</h2><div className="rb-signal-toolbar"><label>分析信号<select aria-label="频谱分析信号" value={fftSignal?.id??''} onChange={e=>setAnalysisChoice(e.target.value)}><option value="">选择时间波形</option>{analysisSignals.filter(o=>o.points.length>=64).map(o=><option key={o.id} value={o.id}>{o.label}</option>)}</select></label><label>分析范围<select aria-label="频谱分析范围" value={spectrumRange} onChange={e=>setSpectrumRange(e.target.value as typeof spectrumRange)}><option value="view">当前显示范围</option><option value="all">本次全程</option><option value="cursors">A–B 游标</option><option value="measurement" disabled={!fftSignal?.window}>该输出测量窗口</option></select></label></div>{result?.analysis.kind==='tran'&&fftSignal?<SignalSpectrum key={resultKey+'|fft|'+fftSignal.id} points={fftSignal.points} start={fftRange[0]} stop={fftRange[1]} fundamental={spectralFrequency} unit={fftSignal.unit} xUnit="s" sourceLabel={result.snapshot.title+' · '+result.at+' · '+fftSignal.expression}/>:<p className="rb-empty">请选择至少 64 个原始时间点的 TRAN 波形。AC 是频率响应，DC/OP 没有时间序列，不做时间 FFT。</p>}</AnalysisContent></section>}
  {p.calculatorOpened&&<div className="wb-calc-tool" hidden={p.panel!=='calculator'}><WaveCalculator onDerived={value=>{if(result)setDerivedPreview({at:result.at,result:value});}} requestedDraft={p.requestedDraft} requestedCalculation={p.requestedLocation?.calculationId?p.requestedLocation:undefined} key={resultKey} result={result} definitions={p.calculations} setDefinitions={p.onCalculations} readOnly={!!p.configurationMismatch||!!p.frozenSpecs||!!(result&&p.stale)} onExample={p.onExample} busy={p.busy} cursors={cursors} range={range} axisUnit={axisUnit} active={active} setActive={setActive} onCursor={updateCursor} onLocate={locateCalculation} onRange={viewWindow} onFullRange={()=>setWindow(...domain)} onProbe={(kind,name)=>kind==="V"?p.onProbe(name,"0",true):p.onLocateSource?.(name)} probeDisabled={p.stale||!!p.configurationMismatch} picking={!!pick} onPick={fn=>{setPick(()=>fn);if(fn)p.onPanel('plot');}} outputs={specs}/></div>}
  {p.panel==='plot'&&<>
  <header className="wb-section-header"><div><span className="sch-eyebrow">WAVEFORM / OUTPUTS</span><h2>波形与指标</h2><p>配置波形和指标；每个 TRAN 输出可单独设定测量窗口。</p></div>{result&&<div className="wb-run-actions"><button onClick={()=>download('workbench-outputs.csv',outputCsv(computed),'text/csv;charset=utf-8')}><Download size={15}/>导出输出完整 CSV</button>{result.branchCurrents&&<button onClick={()=>download('workbench-source-currents.csv',[[ac?'frequency_Hz':result.analysis.kind==='tran'?'time_s':result.analysis.kind==='dc'?`${result.analysis.source}_sweep`:'op',...result.branchCurrents!.sources.flatMap(s=>ac?[`${s}_real_A`,`${s}_imag_A`]:[`${s}_A`])].join(','),...result.branchCurrents!.rows.map(r=>r.join(','))].join('\n'),'text/csv;charset=utf-8')}>导出源电流原始 CSV</button>}</div>}</header>
  {p.frozenSpecs&&<div className="wb-result-context" role="status"><strong>正在回看运行时的输出和目标</strong><button onClick={p.onLiveSpecs}>返回当前输出配置</button></div>}
  {p.configurationMismatch&&!p.frozenSpecs&&<p className="wb-config-warning" role="status">电路已更换，旧输出配置已暂停。请先在仿真控制台新建测试或核对后沿用配置。</p>}
  {pick&&<p className="wb-pick-notice" role="status">点选图例或曲线，插入计算器表达式。<button onClick={()=>{setPick(null);p.onPanel('calculator');}}>取消取曲线</button></p>}
  <button className="wb-collapse-outputs" aria-expanded={p.outputsOpen!==false} aria-controls="workbench-output-editor" onClick={()=>p.onOutputsOpen?.(p.outputsOpen===false)}>{p.outputsOpen===false?'展开输出配置':'折叠输出配置'} · {specs.length} 项</button><fieldset id="workbench-output-editor" hidden={p.outputsOpen===false} disabled={p.configurationMismatch||p.frozenSpecs} className="wb-output-fieldset"><div className="wb-output-builder"><label>输出类型<select aria-label="新增输出类型" value={kind} onChange={e=>{setKind(e.target.value as OutputSpec['kind']);setPositive('');setReference('');}}><option value="voltage">电压 / 差分电压</option><option value="current">电压源电流</option><option value="gain">AC 电压增益</option><option value="mos">MOS 工作点参数</option></select></label><label>{kind==='mos'?'MOS 实例路径':kind==='current'?'电压源':'正端节点'}<select aria-label="新增输出正端" value={positive} onChange={e=>setPositive(e.target.value)}><option value="">{kind==='mos'?'选择 MOS':kind==='current'?'选择电压源':'使用当前探针'}</option>{(kind==='mos'?mosPaths:kind==='current'?sources:nodes).map(n=><option key={n}>{n}</option>)}</select></label>{kind!=='current'&&kind!=='mos'&&<label>负端节点<select aria-label="新增输出负端" value={negative} onChange={e=>setNegative(e.target.value)}>{nodes.map(n=><option key={n}>{n}</option>)}</select></label>}{kind==='gain'&&<><label>输入参考正端<select aria-label="新增增益参考" value={reference} onChange={e=>setReference(e.target.value)}><option value="">选择输入节点</option>{nodes.filter(n=>n!=='0').map(n=><option key={n}>{n}</option>)}</select></label><label>输入参考负端<select aria-label="新增增益参考负端" value={referenceNeg} onChange={e=>setReferenceNeg(e.target.value)}>{nodes.map(n=><option key={n}>{n}</option>)}</select></label></>}{kind==='mos'&&<label>MOS 参数<select aria-label="新增 MOS 参数" value={reference||'gm'} onChange={e=>setReference(e.target.value)}>{mosOpFields.map(f=><option key={f}>{f}</option>)}</select></label>}<label>AC 表示<select aria-label="新增输出表示" disabled={kind==='mos'} value={display} onChange={e=>setDisplay(e.target.value as OutputSpec['display'])}><option value="real">实部</option><option value="mag">幅值</option><option value="db">dB</option><option value="phase">展开相位</option></select></label><button disabled={p.outputs.length>=12} onClick={add}><Plus size={15}/>添加输出</button></div>
  {!p.outputs.length&&<p className="wb-muted">当前自动跟随快捷电压探针。添加输出后使用显式列表，最多 12 项。</p>}
  <p className="wb-muted">V(a,b)=Va−Vb；AC 增益使用复数相除。源电流以流入电压源正端为正，电源向电路供电时通常为负。MOS 参数来自分析前 OP；不随时间或游标变化。TRAN/DC 显示实数；幅值、dB 与展开相位只用于 AC。</p>
  {specs.length>0&&<div className="wb-output-list" aria-label="输出配置">{specs.map((s,i)=><div className="wb-output-item" key={s.id}><div className="wb-output-row"><label className="wb-inline-check"><input type="checkbox" aria-label={`绘制输出 ${i+1}`} checked={s.enabled} onChange={e=>edit(s.id,{enabled:e.target.checked})}/><i style={{background:colors[i%colors.length]}}/></label><label>输出名称<input aria-label={`输出 ${i+1} 名称`} value={s.label} maxLength={80} onChange={e=>edit(s.id,{label:e.target.value})}/><small>{outputExpression(s)}</small></label><label>测量<select aria-label={`输出 ${i+1} 测量`} value={s.measure} onChange={e=>editMeasure(s,e.target.value as OutputSpec['measure'])}>{Object.entries(measureLabels).filter(([id])=>(s.kind!=='mos'||id==='last')&&(!['rise','settling','settlingTarget','endError'].includes(id)||supportsTimingWindow(s.kind,id as OutputSpec['measure']))).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label><label>目标下限<input aria-label={`输出 ${i+1} 下限`} placeholder="不限制" value={s.lower} onChange={e=>edit(s.id,{lower:e.target.value})}/></label><label>目标上限<input aria-label={`输出 ${i+1} 上限`} placeholder="不限制" value={s.upper} onChange={e=>edit(s.id,{upper:e.target.value})}/></label><button aria-label={`删除输出 ${i+1}`} onClick={()=>p.onOutputs(specs.filter(v=>v.id!==s.id))}><Trash2 size={15}/></button></div>{supportsTimingWindow(s.kind,s.measure)&&<details className="wb-timing-settings"><summary>测量窗口 · {timingSummary(s)}{s.target?' · 参考 '+s.target.value:''}</summary><WorkbenchTimingEditor key={JSON.stringify([s.measure,s.window,s.target])} spec={s} nodes={nodes.filter(n=>n!=='0')} cursorTimes={axisUnit==='s'?cursors:undefined} stopTime={axisUnit==='s'?domain[1]:undefined} onApply={patch=>{edit(s.id,patch);setMessage('已应用 '+s.label+' 的测量设置。');}}/></details>}</div>)}</div>}
  </fieldset>
  {!result?<p className="wb-empty">配置输出后运行分析。波形与指标将使用实际 ngspice 数据。</p>:<>
   <div className="wb-result-context"><strong>{result.analysis.kind.toUpperCase()} · {result.originalPoints} 原始点 · {result.snapshot.temperatureC??27} °C</strong><span>{new Date(result.at).toLocaleString('zh-CN')}</span>{p.stale&&<b>当前显示历史电路快照</b>}</div>
   {result.noise&&<NoiseResults data={result.noise}/>}
   {result.analysis.kind!=='op'&&<>   <div className="wb-trace-legend" role="group" aria-label="波形输出图例">{computed.filter(o=>o.spec.enabled).map((o,i)=><button key={o.spec.id} aria-pressed={focus===o.spec.id} onClick={()=>{if(!pickTrace(o.spec.id))focusOutput(o.spec);}}><i style={{background:colors[computed.indexOf(o)%colors.length]}}/>{o.spec.label}</button>)}{focus&&<button onClick={()=>setFocus('')}>显示全部</button>}</div>
   {groupedTraces.map(({unit,traces})=><WavePlot key={unit} onPick={pick?id=>pickTrace(id):undefined} traces={traces} unit={unit} axisUnit={axisUnit} domain={range} log={ac} cursors={cursors} onCursor={updateCursor} onRange={viewWindow} active={active} title={`多输出波形 · ${unit}`} focus={focus} annotation={p.requestedLocation?.at===result.at&&(p.requestedLocation.window||p.requestedLocation.marker!==undefined)?{id:p.requestedLocation.id,label:'原批次测量',window:p.requestedLocation.window??{start:p.requestedLocation.marker!,stop:p.requestedLocation.marker!},marker:p.requestedLocation.marker}:undefined} measurement={computed.find(o=>o.unit===unit&&o.window&&(focus?o.spec.id===focus:o.spec.enabled))} xLabel={ac?'频率 / Hz':result.analysis.kind==='tran'?'时间 / s':`扫描 ${result.analysis.source} / ${axisUnit}`}/>)}
</>}
   <label className="wb-inline-check"><input type="checkbox" aria-label="叠加同类历史曲线族" checked={family} onChange={e=>setFamily(e.target.checked)}/>叠加最近 4 条同类历史曲线族</label>
   {family?<p className="wb-message">已叠加 {references.length} 条同类历史快照。虚线为历史数据；指标表只判断当前选中快照。</p>:p.reference&&<p className="wb-message">对照：{p.referenceLabel||p.reference.at}。{compatible?'虚线为对照，保持同单位与同类横轴。':'电路结构、分析类型或 DC 扫描源不同，未叠加。'}</p>}
   {!!references.length&&<details className="wb-family-legend"><summary>对照曲线名称与颜色</summary><div>{groupedTraces.flatMap(g=>g.traces.filter(t=>t.dashed)).map(t=><span key={t.id}><i style={{borderColor:t.color}}/>{t.label}</span>)}</div></details>}
   <div className="wb-measure-table"><table aria-label="输出测量与目标判定"><thead><tr><th>输出</th><th>测量</th><th>结果</th><th>目标范围</th><th>判定</th></tr></thead><tbody>{computed.map(o=><tr key={o.spec.id} data-output-status={o.status} data-output-id={o.spec.id}><td><button className="wb-output-focus" onClick={()=>focusOutput(o.spec)}>{o.spec.label}</button><small>{o.expression}</small>
     <button className="wb-cross-probe" disabled={p.stale||p.configurationMismatch} title={p.stale?'历史快照与当前电路不一致':o.expression}
      aria-label={'定位原理图 '+o.spec.label} onClick={()=>{
       if(o.spec.kind==='mos')p.onMos?.(o.spec.positive,true);
       else if(o.spec.kind==='current')p.onLocateSource?.(o.spec.positive);
       else p.onProbe(o.spec.positive,o.spec.negative,true);
      }}>定位原理图</button>{o.spec.kind==='gain'&&<button disabled={p.stale||p.configurationMismatch} onClick={()=>{const [plus,minus]=o.spec.reference.split(',');p.onProbe(plus,minus,true);}}>定位参考端</button>}</td><td>{measureLabels[o.spec.measure]}{o.window&&<div className="wb-measure-window" data-window-start={o.window.start} data-window-stop={o.window.stop}><span>{windowText(o.window)}</span><button onClick={()=>zoomMeasurement(o)}>放大测量窗口</button></div>}{o.message&&<small>{o.message}</small>}</td><td data-metric-value={o.value??undefined}>{fmt(o.value,o.metricUnit)}</td><td>{o.spec.lower||'不限'} ～ {o.spec.upper||'不限'} {o.metricUnit}</td><td>{({pass:'通过',fail:'未通过',info:'未设目标',unavailable:'未达到 / 不可用'})[o.status]}</td></tr>)}</tbody></table></div>
   {result.analysis.kind!=='op'&&<><div className="wb-axis-controls"><label>显示起点 / {axisUnit}<input aria-label="波形显示起点" value={rangeText[0]} onChange={e=>setRangeText([e.target.value,rangeText[1]])}/></label><label>显示终点 / {axisUnit}<input aria-label="波形显示终点" value={rangeText[1]} onChange={e=>setRangeText([rangeText[0],e.target.value])}/></label><button onClick={()=>{try{setWindow(parseEngineering(rangeText[0]),parseEngineering(rangeText[1]));}catch(e){setMessage((e as Error).message);}}}>应用横轴范围</button><button onClick={()=>setWindow(Math.min(...cursors),Math.max(...cursors))}>放大到 A–B</button><button onClick={()=>setWindow(...domain)}><RotateCcw size={14}/>复位横轴</button></div>
   <div className="wb-cursor-controls" role="group" aria-label="双游标控制"><div>{[0,1].map(i=><button key={i} aria-pressed={active===i} onClick={()=>setActive(i)}><Crosshair size={14}/>点击图形移动 {i===0?'A':'B'}</button>)}</div>{cursors.map((cursor,i)=><label key={i}>游标 {i===0?'A':'B'} · {fmt(cursor,axisUnit)}<input type="range" min="0" max="1000" step="1" aria-label={`波形游标 ${i===0?'A':'B'}`} value={Math.round(Math.max(0,Math.min(1,normalized(cursor)))*1000)} onChange={e=>{const value=fromFraction(Number(e.target.value)/1000);setCursors(old=>i===0?[value,old[1]]:[old[0],value]);}}/></label>)}<output aria-label="游标横轴差值">ΔX = {fmt(cursors[1]-cursors[0],axisUnit)}{axisUnit==='s'&&cursors[1]!==cursors[0]?` · 1/|Δt|=${fmt(1/Math.abs(cursors[1]-cursors[0]),'Hz')}`:''}</output></div>
   <div className="wb-cursor-table"><table aria-label="双游标读数"><thead><tr><th>输出</th><th>A</th><th>B</th><th>B−A</th></tr></thead><tbody>{computed.filter(o=>o.spec.enabled&&o.spec.kind!=='mos').map(o=>{const a=sampleAt(o.points,cursors[0],ac),b=sampleAt(o.points,cursors[1],ac);return <tr key={o.spec.id}><td>{o.spec.label}</td><td>{fmt(a,o.unit)}</td><td>{fmt(b,o.unit)}</td><td>{fmt(a===null||b===null?null:b-a,o.unit)}</td></tr>;})}</tbody></table></div>
   <p className="wb-muted">指标使用各自测量窗口内的原始样本，边界线性插值；波形 CSV 导出全程。显示曲线按桶保留极值后抽稀。A/B 读数为相邻样本插值，AC 按 log f 插值；横轴缩放不改变指标的测量窗口。相位为连续展开值，不等同于环路相位裕度。</p></>}
   {result.analysis.kind==='tran'&&spectralOutput&&<details className="wb-timing-settings" onToggle={e=>setSpectrumOpen(e.currentTarget.open)}><summary>FFT 与失真分析 · {spectralOutput.spec.label}</summary>{spectrumOpen&&<SignalSpectrum key={resultKey+'|'+spectralOutput.spec.id} points={spectralOutput.points}
    start={spectralOutput.window?.start??domain[0]} stop={spectralOutput.window?.stop??domain[1]} fundamental={spectralFrequency} unit={spectralOutput.unit} xUnit="s" sourceLabel={result.snapshot.title+' · '+result.at+' · '+spectralOutput.expression}/>}</details>}
  </>}
  {message&&<p role="status" className="wb-message">{message}</p>}</>}
 </section>;
}
