import { useState } from 'react';
import type { OutputSpec } from '../workbenchExperiment';
import { validateTimingTarget, validateTimingWindow } from '../workbenchTiming';
import type { TimingEdge, TimingTarget, TimingWindow } from '../workbenchTiming';

type Mode = 'full' | TimingWindow['mode'];
type CycleEnd = Extract<TimingWindow,{mode:'cycle'}>['end'];
type Props = {
 spec: OutputSpec;
 nodes: string[];
 cursorTimes?: [number,number];
 stopTime?: number;
 startTime?:number;
 axisUnit?:string;
 signalUnit?:string;
 timeBased?:boolean;
 nodeUnits?:Record<string,string>;
 onApply: (patch: Pick<OutputSpec,'window'|'target'>) => void;
};

const modes: Record<Mode,string> = {full:'全程',range:'固定时间范围',edge:'触发边沿',cycle:'指定周期'};
const defaultTarget = {value:'0',band:'1m',hold:'100n'};

export function timingSummary(spec: OutputSpec) {
 const window=spec.window;
 if (!window) return '全程';
 if (window.mode==='range') return modes.range+' · '+window.start+' ～ '+window.stop+' s';
 return modes[window.mode]+' · '+window.trigger.node+' '+(window.trigger.direction==='rising'?'↑':'↓')+' 第 '+window.occurrence+(window.mode==='cycle'?' 周期':' 次');
}

export function initialTimingTarget(measure: OutputSpec['measure']): TimingTarget | undefined {
 if (measure==='endError') return {value:'0',band:'',hold:''};
 if (measure==='settlingTarget') return defaultTarget;
}

function EdgeFields({edge,nodes,onChange,units}:{edge:TimingEdge;nodes:string[];onChange:(value:TimingEdge)=>void;units?:Record<string,string>}) {
 return <>
  <label>节点<select aria-label="节点" value={edge.node} onChange={e=>onChange({...edge,node:e.target.value})}>
   <option value="">选择节点</option>
   {[...new Set([...nodes,...(edge.node?[edge.node]:[])])].map(node=><option key={node}>{node}</option>)}
  </select></label>
  <label>边沿<select aria-label="边沿" value={edge.direction} onChange={e=>onChange({...edge,direction:e.target.value as TimingEdge['direction']})}>
   <option value="rising">上升沿</option><option value="falling">下降沿</option>
  </select></label>
  <label>阈值 / {units?.[edge.node]??'V'}<input value={edge.threshold} onChange={e=>onChange({...edge,threshold:e.target.value})}/></label>
 </>;
}

export function WorkbenchTimingEditor({spec,nodes,cursorTimes,stopTime,startTime=0,axisUnit='s',signalUnit,timeBased=true,nodeUnits,onApply}:Props) {
 const saved=spec.window, triggered=saved?.mode==='cycle'||saved?.mode==='edge'?saved:undefined;
 const defaultEdge:TimingEdge={node:spec.kind==='voltage'&&nodes.includes(spec.positive)?spec.positive:nodes[0]??'',direction:'rising',threshold:'0.9'};
 const [mode,setMode]=useState<Mode>(saved?.mode??'full');
 const [start,setStart]=useState(saved?.start??'0');
 const [stop,setStop]=useState(saved?.stop??'0');
 const [trigger,setTrigger]=useState(triggered?.trigger??defaultEdge);
 const [occurrence,setOccurrence]=useState(String(triggered?.occurrence??1));
 const [searchFrom,setSearchFrom]=useState(triggered?.searchFrom??'0');
 const [end,setEnd]=useState<CycleEnd>(saved?.mode==='cycle'?saved.end:'next');
 const [endTrigger,setEndTrigger]=useState(saved?.mode==='cycle'&&saved.endTrigger?saved.endTrigger:defaultEdge);
 const [target,setTarget]=useState(spec.target??defaultTarget);
 const [error,setError]=useState('');
 const isTarget=spec.measure==='settlingTarget'||spec.measure==='endError';
 function changeMode(next: Mode) {
  setMode(next);setError('');
  if(next===saved?.mode){setStart(saved.start);setStop(saved.stop);return;}
  setStart(next==='range'?String(startTime):'0');
  setStop(next==='cycle'?'0':next==='range'&&stopTime?String(stopTime):'1u');
 }
 function apply() {
  try {
   const common={mode,start,stop,trigger,searchFrom,occurrence:Number(occurrence),end,endTrigger};
   const window=mode==='full'?undefined:validateTimingWindow(common,!timeBased);
   const savedTarget=spec.measure==='settlingTarget'||spec.measure==='endError'?validateTimingTarget(target,spec.measure):undefined;
   onApply({window,target:savedTarget});setError('');
  } catch (e) { setError((e as Error).message); }
 }
 return <div className="wb-timing-editor">
  <div className="wb-timing-grid">
   <label>窗口类型<select aria-label="窗口类型" value={mode} onChange={e=>changeMode(e.target.value as Mode)}>
    {Object.entries(modes).filter(([id])=>timeBased||id==='full'||id==='range').map(([id,label])=><option key={id} value={id}>{label}</option>)}
   </select></label>
   {mode!=='full'&&<>
    <label>{mode==='range'?'起点':'起点偏移'} / {axisUnit}<input value={start} onChange={e=>setStart(e.target.value)} placeholder="0"/></label>
    <label>{mode==='range'?'终点':'终点偏移'} / {axisUnit}<input value={stop} onChange={e=>setStop(e.target.value)} placeholder="1u"/></label>
   </>}
  </div>
  {(mode==='edge'||mode==='cycle')&&<>
   <div role="group" aria-label="起始触发" className="wb-timing-grid">
    <EdgeFields edge={trigger} nodes={nodes} onChange={setTrigger} units={nodeUnits}/>
    <label>{mode==='cycle'?'周期序号':'边沿序号'}<input inputMode="numeric" value={occurrence} onChange={e=>setOccurrence(e.target.value)}/></label>
    <label>从何时开始搜索 / {axisUnit}<input value={searchFrom} onChange={e=>setSearchFrom(e.target.value)}/></label>
   </div>
   {mode==='cycle'&&<div role="group" aria-label="周期终止" className="wb-timing-grid">
    <label>终止条件<select aria-label="终止条件" value={end} onChange={e=>setEnd(e.target.value as CycleEnd)}>
     <option value="next">下一同向边沿</option><option value="opposite">同一节点的反向边沿</option><option value="event">周期内另一个节点事件</option>
    </select></label>
    {end==='event'&&<EdgeFields edge={endTrigger} nodes={nodes} onChange={setEndTrigger} units={nodeUnits}/>}
   </div>}
   <p className="wb-muted">{mode==='edge'?'从搜索起点数到指定边沿。两个偏移都相对于该边沿。':'从搜索起点数到指定周期。起点可推迟，终点可提前；另一个节点事件须出现在下一周期开始之前。'}</p>
  </>}
  {isTarget&&<div className="wb-timing-grid">
   <label>参考终值 / {signalUnit??(spec.kind==='current'?'A':'V')}<input value={target.value} onChange={e=>setTarget({...target,value:e.target.value})}/></label>
   {spec.measure==='settlingTarget'&&<>
    <label>容差半宽 / {signalUnit??(spec.kind==='current'?'A':'V')}<input value={target.band} onChange={e=>setTarget({...target,band:e.target.value})}/></label>
    <label>最短保持时间 / {axisUnit}<input value={target.hold} onChange={e=>setTarget({...target,hold:e.target.value})}/></label>
   </>}
  </div>}
  <div className="wb-timing-actions">
   <button onClick={apply}>应用测量设置</button>
   {cursorTimes&&cursorTimes[0]!==cursorTimes[1]&&<button onClick={()=>{setMode('range');setStart(String(Math.min(...cursorTimes)));setStop(String(Math.max(...cursorTimes)));setError('');}}>从 A/B 填入时间范围</button>}
   <small>{timeBased?'工程单位可填 50p、10n、1u':'扫描范围按原始横轴填写'}</small>
  </div>
  {error&&<p role="alert" className="sch-error">{error}</p>}
 </div>;
}
