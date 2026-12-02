import { useState } from 'react';
import { useStoredSessionState } from '../useSessionState';
import { physicalSampleLibraryKey, validatePhysicalSampleLibrary, validatePhysicalSampleSet } from '../physicalSamples';
import type { PhysicalSampleSet } from '../physicalSamples';

export function PhysicalSamplesEditor({set,onChange}:{set:PhysicalSampleSet;onChange:(set:PhysicalSampleSet)=>void}){
 const [library,setLibrary]=useStoredSessionState('@physical-sample-library',physicalSampleLibraryKey,[] as PhysicalSampleSet[],validatePhysicalSampleLibrary);
 const [selected,setSelected]=useState(''),[notice,setNotice]=useState('');
 function save(){
  try{
   const checked=validatePhysicalSampleSet(set),existing=library.some(s=>s.id===checked.id);
   if(!existing&&library.length>=24)throw Error('物理样本库最多保存 24 个样本集');
   setLibrary([...library.filter(s=>s.id!==checked.id),structuredClone(checked)]);setSelected(checked.id);setNotice('已保存物理样本集及稳定器件标识。');
  }catch(e){setNotice((e as Error).message);}
 }
 return <fieldset className="physical-sample-editor"><legend>跨测试台共享的物理样本集</legend>
  <div className="pvt-fields"><label>样本集名称<input aria-label="物理样本集名称" value={set.name} maxLength={100} onChange={e=>onChange({...set,name:e.target.value})}/></label>
   <button onClick={save}>保存到物理样本库</button>
   <label>已保存样本集<select aria-label="物理样本库" value={selected} onChange={e=>setSelected(e.target.value)}><option value="">选择样本集</option>{library.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
   <button disabled={!library.some(s=>s.id===selected)} onClick={()=>{const chosen=library.find(s=>s.id===selected);if(chosen){onChange(structuredClone(chosen));setNotice('已载入样本集，请核对各测试台的物理器件映射。');}}}>载入物理样本集</button>
  </div>
  <p>种子和样本编号决定一组物理器件的扰动。各测试台映射到同一物理器件后使用相同 VTO 和 KP；图纸实例名和独立规则编号不参与共享抽样。</p>
  <details><summary>检查物理器件与扰动规则 · {set.devices.length} 个器件</summary><div className="pvt-table"><table aria-label="共享物理器件规则"><thead><tr><th>物理标识</th><th>类型</th><th>分布</th><th>VTO · V</th><th>KP · %</th></tr></thead><tbody>
   {set.devices.map((d,i)=><tr key={d.key}><th>{d.key}</th><td>{d.kind}</td><td><select aria-label={d.key+' 共享分布'} value={d.distribution} onChange={e=>onChange({...set,devices:set.devices.map((v,j)=>j===i?{...v,distribution:e.target.value as typeof d.distribution}:v)})}><option value="normal">正态 σ</option><option value="uniform">均匀半宽</option></select></td>
    <td><input aria-label={d.key+' 共享 VTO'} value={d.vtoSpread} onChange={e=>onChange({...set,devices:set.devices.map((v,j)=>j===i?{...v,vtoSpread:e.target.value}:v)})}/></td>
    <td><input aria-label={d.key+' 共享 KP'} value={d.kpSpread} onChange={e=>onChange({...set,devices:set.devices.map((v,j)=>j===i?{...v,kpSpread:e.target.value}:v)})}/></td></tr>)}
  </tbody></table></div></details>
  <small>样本集编号 {set.id}。当前规则为教学失配幅度；物理映射检查类型、W/L、nf、m 与标称模型值。</small>
  {notice&&<p role="status">{notice}</p>}
 </fieldset>;
}
