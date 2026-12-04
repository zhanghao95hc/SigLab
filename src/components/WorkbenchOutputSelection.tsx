import { useState } from 'react';
import { ExternalLink, Plus, Trash2 } from 'lucide-react';
import { mosOpFields } from '../schematic';
import type { OutputSpec } from '../workbenchExperiment';
import { measureLabels, supportsTimingWindow } from '../workbenchExperiment';
import { defaultOutput, outputExpression } from '../workbenchWaveforms';
import { initialTimingTarget, timingSummary, WorkbenchTimingEditor } from './WorkbenchTimingEditor';
import '../workbench-output-selection.css';

type Props={outputs:OutputSpec[];nodes:string[];mosPaths:string[];sources:string[];disabled:boolean;onOutputs:(outputs:OutputSpec[])=>void;onShowPlot:()=>void;autoResults?:boolean;onAutoResults?:(enabled:boolean)=>void};
const colors=['#67d8cd','#e8b66f','#bdabf3','#82b9ee','#ea9eae','#aed27b'];
const choices=(all:string[],saved='')=>[...new Set([...all,...(saved?[saved]:[])])];

export function WorkbenchOutputSelection(p:Props){
 const [kind,setKind]=useState<OutputSpec['kind']>('voltage'),[positive,setPositive]=useState(''),[negative,setNegative]=useState('0');
 const [reference,setReference]=useState(''),[referenceNegative,setReferenceNegative]=useState('0'),[display,setDisplay]=useState<OutputSpec['display']>('mag');
 const [message,setMessage]=useState('');
 const nodes=choices(['0',...p.nodes]),signals=nodes.filter(n=>n!=='0');
 const candidates=kind==='mos'?p.mosPaths:kind==='current'?p.sources:signals;
 function add(){
  const node=positive||candidates[0];
  if(!node){setMessage('当前电路没有可用的'+(kind==='mos'?'MOS 实例':kind==='current'?'独立电压源':'信号节点')+'。');return;}
  if(kind==='gain'&&!reference){setMessage('请选择 AC 增益的输入参考节点。');return;}
  if((kind==='voltage'||kind==='gain')&&node===negative){setMessage('正负端应选择不同的节点。');return;}
  const output:OutputSpec={...defaultOutput(node,crypto.randomUUID()),kind,negative,reference:kind==='mos'?reference||'gm':kind==='gain'&&referenceNegative!=='0'?reference+','+referenceNegative:reference,display:kind==='mos'?'real':display,measure:kind==='gain'&&display==='db'?'bandwidth':'last'};
  output.label=outputExpression(output);p.onOutputs([...p.outputs,output]);setMessage('已加入观察列表；运行时随本次测试保存，结果浏览器按已启用的列表绘图。');
 }
 function patch(id:string,change:Partial<OutputSpec>){p.onOutputs(p.outputs.map(o=>o.id===id?{...o,...change}:o));}
 function measure(o:OutputSpec,next:OutputSpec['measure']){patch(o.id,{measure:next,target:initialTimingTarget(next),window:supportsTimingWindow(o.kind,next)?o.window:undefined});}
 return <section className="wb-observation-settings" aria-label="观察波形设置">
  <div className="wb-observation-heading"><div><h3>观察波形与测量</h3><p>先选择要看的信号，再运行分析。此列表与结果浏览器共用，并随测试工程和命名配置保存。</p></div><button onClick={p.onShowPlot}><ExternalLink size={15}/>打开结果浏览器</button></div>
  <div className="wb-observation-policy"><label><input type="checkbox" aria-label="运行后打开结果浏览器" checked={p.autoResults??true} disabled={!p.onAutoResults} onChange={e=>p.onAutoResults?.(e.target.checked)}/>运行后打开结果浏览器</label><span>{p.outputs.filter(o=>o.enabled).length} / {p.outputs.length} 项绘图 · 最多 12 项</span></div>
  <fieldset disabled={p.disabled} className="wb-observation-fieldset">
   <legend>添加待观察信号</legend>
   <div className="wb-observation-builder">
    <label>信号类型<select aria-label="观察输出类型" value={kind} onChange={e=>{setKind(e.target.value as OutputSpec['kind']);setPositive('');setReference('');}}><option value="voltage">节点 / 差分电压</option><option value="current">电压源电流</option><option value="gain">AC 电压增益</option><option value="mos">MOS 工作点参数</option></select></label>
    <label>{kind==='mos'?'MOS 实例路径':kind==='current'?'独立电压源':'正端节点'}<select aria-label="观察输出正端" value={positive} onChange={e=>setPositive(e.target.value)}><option value="">{candidates[0]?'默认 '+candidates[0]:'暂无可选信号'}</option>{candidates.map(n=><option key={n}>{n}</option>)}</select></label>
    {(kind==='voltage'||kind==='gain')&&<label>负端节点<select aria-label="观察输出负端" value={negative} onChange={e=>setNegative(e.target.value)}>{nodes.map(n=><option key={n}>{n}</option>)}</select></label>}
    {kind==='gain'&&<><label>输入参考正端<select aria-label="观察增益参考" value={reference} onChange={e=>setReference(e.target.value)}><option value="">选择输入节点</option>{signals.map(n=><option key={n}>{n}</option>)}</select></label><label>输入参考负端<select aria-label="观察增益参考负端" value={referenceNegative} onChange={e=>setReferenceNegative(e.target.value)}>{nodes.map(n=><option key={n}>{n}</option>)}</select></label></>}
    {kind==='mos'?<label>MOS 参数<select aria-label="观察 MOS 参数" value={reference||'gm'} onChange={e=>setReference(e.target.value)}>{mosOpFields.map(f=><option key={f}>{f}</option>)}</select></label>:<label>AC 表示<select aria-label="观察输出表示" value={display} onChange={e=>setDisplay(e.target.value as OutputSpec['display'])}><option value="real">实部</option><option value="mag">幅值</option><option value="db">dB</option><option value="phase">展开相位</option></select></label>}
    <button disabled={p.outputs.length>=12||!candidates.length} onClick={add}><Plus size={15}/>加入观察列表</button>
   </div>
   {!p.outputs.length?<p className="wb-muted">未指定显式输出时，结果窗口跟随默认电压探针。可在这里提前选择所需波形，无需先运行仿真。</p>:<>
    <div className="wb-observation-bulk"><button onClick={()=>p.onOutputs(p.outputs.map(o=>({...o,enabled:true})))}>全部绘图</button><button onClick={()=>p.onOutputs(p.outputs.map(o=>({...o,enabled:false})))}>全部隐藏</button></div>
    <div className="wb-observation-list" aria-label="待观察波形">{p.outputs.map((o,i)=><article key={o.id} className="wb-observation-item" data-observation-id={o.id}>
     <div className="wb-observation-row"><label className="wb-observation-enable"><input type="checkbox" aria-label={`观察波形 ${i+1} 绘图`} checked={o.enabled} onChange={e=>patch(o.id,{enabled:e.target.checked})}/><i style={{background:colors[i%colors.length]}}/><span>Plot</span></label><label>名称<input aria-label={`观察波形 ${i+1} 名称`} value={o.label} maxLength={80} onChange={e=>patch(o.id,{label:e.target.value})}/><code>{outputExpression(o)}</code></label><label>测量<select aria-label={`观察波形 ${i+1} 测量`} value={o.measure} onChange={e=>measure(o,e.target.value as OutputSpec['measure'])}>{Object.entries(measureLabels).filter(([id])=>(o.kind!=='mos'||id==='last')&&(!['rise','settling','settlingTarget','endError'].includes(id)||supportsTimingWindow(o.kind,id as OutputSpec['measure']))).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label><button aria-label={`删除观察波形 ${i+1}`} onClick={()=>p.onOutputs(p.outputs.filter(v=>v.id!==o.id))}><Trash2 size={15}/></button></div>
     <details className="wb-observation-detail"><summary>信号端点、显示与目标</summary><div className="wb-observation-targets"><label>{o.kind==='mos'?'MOS 实例':o.kind==='current'?'电压源':'正端节点'}<select aria-label={`观察波形 ${i+1} 正端`} value={o.positive} onChange={e=>patch(o.id,{positive:e.target.value})}>{choices(o.kind==='mos'?p.mosPaths:o.kind==='current'?p.sources:signals,o.positive).map(n=><option key={n}>{n}</option>)}</select></label>{(o.kind==='voltage'||o.kind==='gain')&&<label>负端节点<select aria-label={`观察波形 ${i+1} 负端`} value={o.negative} onChange={e=>patch(o.id,{negative:e.target.value})}>{choices(nodes,o.negative).map(n=><option key={n}>{n}</option>)}</select></label>}{o.kind==='gain'&&<label>输入参考节点 / 差分 a,b<input aria-label={`观察波形 ${i+1} 参考`} value={o.reference} onChange={e=>patch(o.id,{reference:e.target.value})}/></label>}{o.kind==='mos'?<label>MOS 参数<select aria-label={`观察波形 ${i+1} MOS 参数`} value={o.reference} onChange={e=>patch(o.id,{reference:e.target.value})}>{choices([...mosOpFields],o.reference).map(n=><option key={n}>{n}</option>)}</select></label>:<label>AC 表示<select aria-label={`观察波形 ${i+1} 表示`} value={o.display} onChange={e=>patch(o.id,{display:e.target.value as OutputSpec['display']})}><option value="real">实部</option><option value="mag">幅值</option><option value="db">dB</option><option value="phase">展开相位</option></select></label>}<label>目标下限<input aria-label={`观察波形 ${i+1} 下限`} value={o.lower} placeholder="不限制" onChange={e=>patch(o.id,{lower:e.target.value})}/></label><label>目标上限<input aria-label={`观察波形 ${i+1} 上限`} value={o.upper} placeholder="不限制" onChange={e=>patch(o.id,{upper:e.target.value})}/></label></div></details>
     {supportsTimingWindow(o.kind,o.measure)&&<details className="wb-timing-settings"><summary>测量窗口 · {timingSummary(o)}{o.target?' · 参考 '+o.target.value:''}</summary><WorkbenchTimingEditor key={JSON.stringify([o.measure,o.window,o.target])} spec={o} nodes={signals} onApply={change=>patch(o.id,change)}/></details>}
    </article>)}</div>
   </>}
  </fieldset>
  <p className="wb-muted">V(a,b)=Va−Vb。源电流以流入电压源正端为正。MOS 参数为直流工作点；TRAN/DC 为实数，幅值、dB 和相位表示用于 AC。</p>
  {message&&<p className="wb-message" role="status">{message}</p>}
 </section>;
}
