import { useState } from 'react';
import { cellPortChanges } from '../schematicSubcircuits';
import type { SubcircuitDefinition } from '../schematic';

export function InstanceVersion({id,definition,choices,onReplace}:{id:string;definition:SubcircuitDefinition;choices:SubcircuitDefinition[];onReplace:(next:SubcircuitDefinition)=>void}) {
 const [target,setTarget]=useState(''), [error,setError]=useState('');
 const next=choices.find(cell=>cell.id===target);
 const ports=next?cellPortChanges(definition,next):null;
 if(!choices.length)return null;
 return <details className="wb-instance-parameters"><summary>替换此实例的单元版本</summary>
  <label>目标定义<select aria-label={id+' 目标子电路定义'} value={target} onChange={e=>{setTarget(e.target.value);setError('');}}>
   <option value="">选择库中的单元</option>{choices.map(cell=><option key={cell.id} value={cell.id}>{cell.library}/{cell.name}</option>)}
  </select></label>
  {next&&ports&&(ports.missing.length||ports.added.length?<p>缺少端口 {ports.missing.join('、')||'—'} · 新增端口 {ports.added.join('、')||'—'}。请放置新 symbol 并重新连线。</p>:
   <><p>影响当前原理图的 {id}。沿用端口名称和原连线，实例覆盖值仍须通过新定义校验。</p><button onClick={()=>{try{onReplace(next);setError('');}catch(err){setError((err as Error).message);}}}>确认替换 {id}</button></>)}
  {error&&<p className="sch-error" role="alert">{error}</p>}
 </details>;
}
