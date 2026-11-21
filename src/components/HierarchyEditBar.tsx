import { useEffect, useRef, useState } from 'react';
import { localPins, pinKey } from '../schematic';
import type { CellPort, Device, SubcircuitDefinition, Terminal } from '../schematic';
import { refKey } from '../hierarchyEdit';
import type { CellDraft, InstanceRef } from '../hierarchyEdit';

type Props={
 trail:string[]; source:SubcircuitDefinition; instance:Device; draft:CellDraft; dirty:boolean;
 onPort:(name:string,anchor:Terminal)=>void; onReturn:()=>void;
 choices:()=>InstanceRef[]; current:{root:string;path:string}; onSave:(refs:InstanceRef[])=>void;
};

export function HierarchyEditBar(p:Props){
 const [prompt,setPrompt]=useState<'save'|'discard'|null>(null);
 const [choices,setChoices]=useState<InstanceRef[]>([]), [extra,setExtra]=useState<string[]>([]);
 const [scope,setScope]=useState<'one'|'selected'>('one'),[error,setError]=useState('');
 const dialog=useRef<HTMLDialogElement>(null);
 useEffect(()=>{if(prompt)dialog.current?.showModal();},[prompt]);
 const currentKey=refKey(p.current);
 const selected=choices.filter(ref=>refKey(ref)===currentKey||scope==='selected'&&extra.includes(refKey(ref)));
 const ports=p.draft.graph.devices.flatMap(d=>localPins(d).map(pin=>({device:d.id,pin:pin.pin})));
 const overrides=Object.entries(p.instance.instanceValues??{});
 function beginSave(){
  try{setChoices(p.choices());setExtra([]);setScope('one');setError('');setPrompt('save');}
  catch(err){setError((err as Error).message);}
 }
 function remap(port:CellPort,key:string){
  const pin=ports.find(t=>pinKey(t)===key);
  if(pin)p.onPort(port.name,pin);
 }
 return <section className="wb-hierarchy-bar" aria-label="层次原位编辑">
  <div className="wb-hierarchy-path" aria-label="当前实例路径">{p.trail.join(' / ')}</div>
  <div className="wb-hierarchy-heading"><strong>{p.source.library} / {p.source.name}</strong>
   <span>{p.dirty?'有未保存的修改':'正在编辑定义默认值'}</span>
   <button onClick={()=>p.dirty?setPrompt('discard'):p.onReturn()}>返回上层</button>
   <button className="sch-run" disabled={!p.dirty} onClick={beginSave}>保存并返回…</button>
  </div>
  {overrides.length>0&&<p>当前实例的覆盖值优先于定义默认值。{overrides.map(([key,value])=>key+' = '+value).join('，')}</p>}
  <details><summary>端口连接 · {p.draft.ports.length}</summary><div className="wb-hierarchy-ports">{p.draft.ports.map(port=>{
   const value=pinKey(port.anchor);
   return <label key={port.name}>{port.name}<select aria-label={'端口 '+port.name+' 内部引脚'} value={value} onChange={e=>remap(port,e.target.value)}>
    {!ports.some(t=>pinKey(t)===value)&&<option value={value}>{value}（已移除）</option>}
    {ports.map(t=><option key={pinKey(t)}>{pinKey(t)}</option>)}
   </select></label>;
  })}</div></details>
  {error&&!prompt&&<p className="sch-error" role="alert">{error}</p>}
  {prompt&&<dialog className="wb-project-dialog wb-hierarchy-dialog" ref={dialog} aria-label={prompt==='save'?'保存子电路修改':'放弃子电路修改'} onKeyDown={e=>e.stopPropagation()} onCancel={e=>{e.preventDefault();setPrompt(null);}}>
   {prompt==='discard'?<><h2>放弃这一层的修改？</h2><p>{p.trail.join(' / ')}</p><div className="button-row"><button autoFocus onClick={()=>setPrompt(null)}>继续编辑</button><button onClick={p.onReturn}>放弃修改并返回</button></div></>:<>
    <h2>保存子电路修改</h2><p>所选实例将引用同一个新版本。实例参数覆盖继续生效。</p>
    <fieldset><legend>更新范围</legend>
     <label><input type="radio" name="hierarchy-scope" checked={scope==='one'} onChange={()=>setScope('one')}/>仅替换当前实例</label>
     <label><input type="radio" name="hierarchy-scope" disabled={choices.length<=1} checked={scope==='selected'} onChange={()=>setScope('selected')}/>同时更新选定的其他实例</label>
    </fieldset>
    <ul>{choices.filter(ref=>scope==='selected'||refKey(ref)===currentKey).map(ref=>{
     const key=refKey(ref),current=key===currentKey;
     return <li key={key}><label><input type="checkbox" disabled={current} checked={current||extra.includes(key)} onChange={e=>setExtra(old=>e.target.checked?[...old,key]:old.filter(s=>s!==key))}/>
      {ref.title}{choices.some(other=>other.title===ref.title&&other.root!==ref.root)?' ['+ref.root+']':''} / {ref.path}{current?'（当前）':''}</label>{Object.keys(ref.overrides).length>0&&<small>实例覆盖　{Object.entries(ref.overrides).map(([k,v])=>k+'='+v).join('，')}</small>}</li>;
    })}</ul>
    {error&&<p className="sch-error" role="alert">{error}</p>}
    <div className="button-row"><button onClick={()=>setPrompt(null)}>继续编辑</button><button className="sch-run" disabled={!selected.length} onClick={()=>{try{p.onSave(selected);}catch(err){setError((err as Error).message);}}}>保存并返回上层（{selected.length} 个实例）</button></div>
   </>}
  </dialog>}
 </section>;
}

