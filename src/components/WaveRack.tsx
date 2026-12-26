import { useMemo,useState,useRef } from 'react';
import { ChevronLeft,ChevronRight,Eye,EyeOff,GripVertical,MoveVertical,RotateCcw,Save } from 'lucide-react';
import type { CircuitResult } from '../schematic';
import { parseEngineering } from '../schematic';
import type { ComputedOutput } from '../workbenchWaveforms';
import { sampleAt } from '../workbenchWaveforms';
import { formatMosValue as fmt } from '../schematicMos';
import type { ResolvedTimingWindow } from '../workbenchTiming';
import { adjacentSample,revealCoordinate,trackTemplatesKey,freshTracks,groupName,hasSram,readTemplates,traceKeys,trackGroup,validAxis } from '../waveTracks';
import type { TrackLayout,TrackTemplate } from '../waveTracks';
import { outputStyle } from '../signalStyle';
import { WavePlot,type Trace } from './WorkbenchWavePlot';

type Axis=[number,number];
const templateKey='signal-lab:'+trackTemplatesKey;
function templates(){return readTemplates(JSON.parse(localStorage.getItem(templateKey)??'[]'));}
export function useRack(){
 const [layout,setLayout]=useState(freshTracks);
 const [extras,setExtras]=useState<number[]>([]);
 const [editing,setEditing]=useState<number|null>(null);
 function reveal(key?:string){
  setLayout(l=>({...l,hidden:key?l.hidden.filter(k=>k!==key):[],solo:''}));
 }
 function reset(){setLayout(freshTracks());setExtras([]);setEditing(null);}
 return {layout,setLayout,extras,setExtras,editing,setEditing,reveal,reset};
}
type Rack=ReturnType<typeof useRack>;
type Props={
 rack:Rack;result:CircuitResult;domain:Axis;range:Axis;axisUnit:string;cursors:Axis;active:number;
 onActive:(i:number)=>void;onCursor:(x:number)=>void;onRange:(a:number,b:number)=>void;
 outputs:ComputedOutput[];previous:{label:string;outputs:ComputedOutput[]}[];focus:string;
 onFocus:(o:ComputedOutput)=>void;clear:()=>void;onPick?:(id:string)=>void;
 annotation?:{id:string;label:string;window:ResolvedTimingWindow;marker?:number};
};
type Channel={o:ComputedOutput;key:string;visible:boolean};
type Track={unit:string;id:string;channels:Channel[];traces:Trace[];title:string};

function AxisEditor({name,value,change}:{name:string;value?:Axis;change:(axis?:Axis)=>void}){
 const [error,setError]=useState('');
 return <details className="track-axis"><summary title="纵轴范围与偏移"><MoveVertical size={13}/> Y {value?'手动':'自动'}</summary>
  <form key={String(value)} onSubmit={e=>{
    e.preventDefault();
    try{
     const form=e.currentTarget;
     const read=(name:string)=>(form.elements.namedItem(name) as HTMLInputElement).value;
     const chart=form.closest('.track')!.querySelector<HTMLElement>('.wb-wave-plot')!;
     const offset=parseEngineering(read('offset')||'0');
     const a=[parseEngineering(read('min')||chart.dataset.yMin!)+offset,parseEngineering(read('max')||chart.dataset.yMax!)+offset];
     if(!validAxis(a))throw Error('下限须小于上限');
     change(a);setError('');form.closest('details')!.open=false;
    }catch(e){setError((e as Error).message);}
  }}>
   <label>下限<input aria-label={name+' 纵轴下限'} name="min" placeholder="当前下限" defaultValue={value?.[0]}/></label>
   <label>上限<input aria-label={name+' 纵轴上限'} name="max" placeholder="当前上限" defaultValue={value?.[1]}/></label>
   <label>轴偏移<input aria-label={name+' 纵轴偏移'} name="offset" placeholder="0"/></label>
   <button>应用纵轴</button><button type="button" onClick={e=>{change();setError('');e.currentTarget.closest('details')!.open=false;}}>自动适配</button>
   {error&&<span role="alert">{error}</span>}
  </form>
 </details>;
}

function CursorPosition({active,x,unit,rows,domain,move}:{
 active:number;x:number;unit:string;rows:number[][];domain:Axis;move:(x:number)=>void;
}){
 const [draft,setDraft]=useState<string|null>(null),[error,setError]=useState('');
 const before=adjacentSample(rows,x,-1),after=adjacentSample(rows,x,1);
 function apply(value:number){
  if(value<domain[0]||value>domain[1]){
   setError('游标位置应在 '+fmt(domain[0],unit,8)+' 到 '+fmt(domain[1],unit,8)+' 之间。');
   return;
  }
  setDraft(null);setError('');move(value);
 }
 return <form className="rack-position" onSubmit={e=>{
  e.preventDefault();
  try{apply(draft===null?x:parseEngineering(draft.replace(/[µμ]/g,'u')));}
  catch{setError('请输入数值或工程计数法，例如 12.5u、1k、1meg。');}
 }}>
  <label><strong>{'ABCD'[active]}</strong>
   <input aria-label="精确游标位置" title="输入横轴坐标，支持 12.5u、1k 和 1meg" value={draft??String(x)}
    aria-invalid={!!error} onFocus={e=>e.target.select()} onChange={e=>{setDraft(e.target.value);setError('');}}
    onKeyDown={e=>{if(e.key==='Escape'){setDraft(null);setError('');}}}/>
   {unit}
  </label>
  <button type="submit">定位</button>
  <button type="button" title="前一采样点" aria-label="前一采样点" disabled={before===undefined} onClick={()=>apply(before!)}><ChevronLeft size={15}/></button>
  <button type="button" title="后一采样点" aria-label="后一采样点" disabled={after===undefined} onClick={()=>apply(after!)}><ChevronRight size={15}/></button>
  {error&&<span role="alert">{error}</span>}
 </form>;
}

export function WaveRack(p:Props){
 const {result,focus,outputs,previous,range,domain,rack}=p;
 const {layout:l,setLayout,editing,setEditing,extras,setExtras}=rack;
 const [saved,setSaved]=useState(()=>{try{return templates();}catch{return [];}});
 const [name,setName]=useState(''),[message,setMessage]=useState('');
 const [drag,setDrag]=useState(''),[over,setOver]=useState('');
 const from=useRef('');
 const sram=hasSram(result),log=result.analysis.kind==='ac';
 const tracks=useMemo(()=>{
  const map=new Map<string,Track>();
  const keys=traceKeys(outputs);
  const selected=outputs.map((o,i)=>({o,key:keys[i]})).filter(({o})=>o.spec.kind!=='mos'&&o.points.length&&(o.spec.enabled||o.spec.id===focus&&o.window));
  const solo=selected.some(({key})=>key===l.solo)?l.solo:'';
  for(const {o,key} of selected){
   const {spec,unit}=o;
   const id=trackGroup(spec,unit,l,sram,key);
   let track=map.get(id);
   if(!track){
    track={unit,id,title:groupName(id),channels:[],traces:[]};
    map.set(id,track);
   }
   const visible=solo?solo===key:!l.hidden.includes(key);
   track.channels.push({o,key,visible});
   if(!visible)continue;
   const style=outputStyle(spec);
   track.traces.push({id:spec.id,label:spec.label,points:o.points,...style});
   previous.forEach((ref,i)=>{
    const old=ref.outputs.find(r=>r.spec.id===spec.id);
    if(old&&old.unit===unit&&old.points.length)track!.traces.push({id:'ref-'+i+'-'+spec.id,label:ref.label+' · '+spec.label,
     color:style.color,dashed:true,dash:['6 5','2 4','10 4 2 4','12 6'][i%4],points:old.points});
   });
  }
  const rows=[...map.values()];
  if(sram&&l.mode==='auto')rows.sort((a,b)=>a.title.localeCompare(b.title));
  for(const row of rows)if(row.title.startsWith('[')||row.title.startsWith('@'))row.title=row.channels[0].o.spec.label;
  return rows;
 },[outputs,previous,l.moves,l.mode,l.hidden,l.solo,focus,sram]);
 const cursors=[...p.cursors,...extras],active=editing??p.active;
 function move(key:string,dest:string){
  const track=tracks.find(row=>row.id===dest);
  const source=tracks.find(row=>row.channels.some(c=>c.key===key));
  if(!source||track&&track.unit!==source.unit){setMessage('不同单位的信号需分轨显示。');return;}
  setLayout({...l,moves:{...l.moves,[key]:track?groupName(track.id):'@'+crypto.randomUUID()}});
  setMessage('');
 }
 function save(remove=false){
  try{
   const title=name.trim();if(!title)throw Error('请输入布局名称');
   const other=templates().filter(t=>t.name!==title||t.analysis!==result.analysis.kind);
   const next=remove?other:[{name:title,analysis:result.analysis.kind,layout:l,range},...other];
   if(next.length>20)throw Error('最多保存 20 个布局，请先删除旧布局');
   localStorage.setItem(templateKey,JSON.stringify(readTemplates(next)));
   setSaved(next);setMessage(remove?'布局已删除':'已保存布局 · '+title);
  }catch(e){setMessage((e as Error).message);}
 }
 function axis(id:string,value?:Axis){
  const axes={...l.axes};if(value)axes[id]=value;else delete axes[id];
  setLayout({...l,axes});
 }
 function cursor(x:number){
  if(editing===null)p.onCursor(x);
  else setExtras(extras.map((v,i)=>i===editing-2?x:v));
 }
 function position(x:number){
  cursor(x);
  const next=revealCoordinate(x,range,domain,log);
  if(next!==range)p.onRange(...next);
 }
 const current=tracks.flatMap(row=>row.channels.filter(c=>c.visible).map(c=>c.o));
 const refs=tracks.flatMap(row=>row.traces.filter(t=>t.dashed));
 return <section className="wave-rack" aria-label="多轨波形">
  <div className="rack-toolbar">
   <select aria-label="波形分轨" value={l.mode} onChange={e=>{setLayout({...freshTracks(),mode:e.target.value as TrackLayout['mode']});p.clear();}}>
    <option value="auto">{sram?'SRAM 时序分轨':'自动分轨'}</option><option value="units">同单位叠加</option><option value="separate">每个信号独立</option>
   </select>
   <div className="rack-cursors">{cursors.map((v,i)=><button key={i} aria-pressed={active===i} title={fmt(v,p.axisUnit,7)} aria-label={'激活游标 '+'ABCD'[i]} onClick={()=>{setEditing(i<2?null:i);if(i<2)p.onActive(i);}}>{'ABCD'[i]}</button>)}
    {extras.length<2&&<button aria-label="添加游标" onClick={()=>{setEditing(2+extras.length);const f=extras.length?.67:.33;setExtras([...extras,log?10**(Math.log10(range[0])*(1-f)+Math.log10(range[1])*f):range[0]*(1-f)+range[1]*f]);}}>＋</button>}
    {!!extras.length&&<button aria-label="移除末尾游标" onClick={()=>{setEditing(null);setExtras(extras.slice(0,-1));}}>−</button>}
   </div>
   <CursorPosition key={active+'|'+cursors[active]} active={active} x={cursors[active]} unit={p.axisUnit} rows={result.rows} domain={domain} move={position}/>
   <button onClick={()=>{p.onRange(...domain);setLayout({...l,axes:{}});}}><RotateCcw size={13}/>适配全部</button>
   <button onClick={()=>{rack.reveal();p.clear();}}>显示全部</button>
   <details className="rack-templates"><summary><Save size={13}/>布局模板</summary>
    <div><input aria-label="布局名称" placeholder="布局名称" maxLength={50} value={name} onChange={e=>setName(e.target.value)}/>
    <button onClick={()=>save()}>保存布局</button>
    <select aria-label="加载波形布局" value="" onChange={e=>{
     const found=saved.find(t=>t.analysis===result.analysis.kind&&t.name===e.target.value);if(!found)return;
     setLayout(found.layout);setName(found.name);p.clear();
     const [a,b]=found.range;
     if(a>=domain[0]&&b<=domain[1])p.onRange(a,b);else p.onRange(...domain);
     setMessage('已加载布局 · '+found.name);
    }}><option value="">加载布局…</option>{saved.filter(t=>t.analysis===result.analysis.kind).map(t=><option key={t.name}>{t.name}</option>)}</select>
    <button disabled={!saved.some(t=>t.name===name&&t.analysis===result.analysis.kind)} onClick={()=>save(true)}>删除布局</button>
    <small>按分析类型保存分轨、可见性、坐标范围。同名覆盖，测量与游标保持独立。</small></div>
   </details>
  </div>
  {message&&<p role="status" className="wb-message">{message}</p>}
  <p className="rack-hint">滚轮缩放 X · Shift + 滚轮缩放 Y · 右键框选 X/Y · Alt 拖动平移 · 双击轴复位 · 拖动图例换轨</p>
  {sram&&<small>自动补充原始信号，Q00 / QB00 对应第 0 行第 0 列。仅改变显示，验收仍按观察配置。</small>}
  {!current.length&&<p className="rack-empty" role="status">{tracks.length?'所有波形都已隐藏。点击“显示全部”恢复曲线。':'当前分析没有可绘制的波形。请从结果树选择信号或检查输出配置。'}</p>}
  {tracks.map((row,i)=>{
   const selected=row.channels.find(c=>c.o.spec.id===focus);
   const title='轨道 '+(i+1);
   const win=selected?.o.window?selected.o:row.channels.find(c=>c.visible&&c.o.window)?.o;
   return <section className="track" data-track={i+1} data-drop={over===row.id} key={row.id}
    onDragOver={e=>{if(drag){e.preventDefault();setOver(row.id);}}} onDragLeave={e=>{if(!(e.relatedTarget as Node|null)?.nodeType||!e.currentTarget.contains(e.relatedTarget as Node))setOver('');}}
    onDrop={e=>{e.preventDefault();move(from.current,row.id);setDrag('');setOver('');}}>
    <div className="track-head"><strong>{String(i+1).padStart(2,'0')} · {row.title.replace(/^\d{2} /,'')}</strong>
     <div className="wb-trace-legend" role="group" aria-label={title+'波形输出图例'}>{row.channels.map(({key,o,visible})=>{
      const {spec}=o,style=outputStyle(spec);
      return <div className="trace-chip" data-hidden={!visible} key={spec.id} draggable
       onDragStart={e=>{e.dataTransfer.setData('text/plain',key);from.current=key;setDrag(key);}} onDragEnd={()=>{setDrag('');setOver('');}}>
       <button aria-pressed={focus===spec.id} onClick={()=>p.onPick?p.onPick(spec.id):p.onFocus(o)}>
        <GripVertical size={12}/><svg width="24" height="8" aria-hidden="true" style={{flex:"none"}}><path d="M0 4H24" stroke={style.color} strokeWidth="2" strokeDasharray={style.dash}/></svg>{spec.label}</button>
       <button aria-label={(visible?'隐藏 ':'显示 ')+spec.label} title={visible?'隐藏曲线':'显示曲线'} onClick={()=>{
        setLayout({...l,solo:'',hidden:visible?[...new Set([...l.hidden,key])]:l.hidden.filter(k=>k!==key)});p.clear();
       }}>{visible?<Eye size={13}/>:<EyeOff size={13}/>}</button>
       <button aria-label={'独显 '+spec.label} aria-pressed={l.solo===key} title="独显或恢复" onClick={()=>{p.clear();setLayout({...l,solo:l.solo===key?'':key});}}>S</button>
       <select aria-label={'移动轨道 '+spec.label} title="移动到同单位轨道" value={row.id} onChange={e=>move(key,e.target.value)}>
        {tracks.map((r,j)=>r.unit===row.unit&&<option key={r.id} value={r.id}>轨道 {j+1}</option>)}
        {row.channels.length>1&&<option value="">新轨道</option>}
       </select>
      </div>;
     })}</div>
     {!!row.traces.length&&<AxisEditor name={title} value={l.axes[row.id]} change={v=>axis(row.id,v)}/>}
    </div>
    {!!row.traces.length&&<WavePlot plotId={'wb-track-'+i} onPick={p.onPick} traces={row.traces} unit={row.unit}
     axisUnit={p.axisUnit} domain={range} log={log} cursors={cursors} onCursor={cursor} active={active}
     onYRange={v=>axis(row.id,v)} yRange={l.axes[row.id]} onFitX={()=>p.onRange(...domain)}
     compact={tracks.length>1} onRange={p.onRange} title={'多输出波形 · '+row.unit}
     focus={selected?focus:''} annotation={!focus||selected?p.annotation:undefined} measurement={win}
     xLabel={log?'频率 / Hz':result.analysis.kind==='tran'?'时间 / s':'扫描 '+result.analysis.source+' / '+p.axisUnit}/>}
   </section>;
  })}
  {!!refs.length&&<details className="wb-family-legend"><summary>对照曲线名称与颜色</summary><div>{refs.map(t=><span key={t.id}><i style={{borderColor:t.color}}/>{t.label}</span>)}</div></details>}
  <div className="wb-cursor-table"><table aria-label="双游标读数" data-cursors={cursors.length}><thead><tr><th>输出</th>{cursors.map((_,i)=><th key={i} data-active={i===active}>{'ABCD'[i]}</th>)}
   {cursors.slice(1).map((_,i)=><th key={i}>{'BCD'[i]}−A</th>)}</tr></thead>
   <tbody>{[{label:'横轴',unit:p.axisUnit,values:cursors},...current.map(o=>({label:o.spec.label,unit:o.unit,values:cursors.map(x=>sampleAt(o.points,x,log))}))].map(({label,unit,values},i)=>
    <tr key={i}><td>{label}</td>{[...values,...values.slice(1).map(v=>v===null||values[0]===null?null:v-values[0])].map((v,j)=><td key={j} data-active={j===active} title={v===null?'没有有效样本':v+' '+unit}>{fmt(v,unit,6)}</td>)}</tr>)}</tbody>
  </table></div>
 </section>;
}
