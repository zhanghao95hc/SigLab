import { useId,useState } from 'react';
import { defaultScIntegratorRoles,validateScIntegratorRoles } from '../measurementRoles';
import type { ScIntegratorRoles } from '../measurementRoles';
import type { CircuitResult } from '../schematic';

const names={output:'输出节点',input:'采样输入',common:'共模参考',sampleClock:'采样相时钟',integrateClock:'积分相时钟',samplingCap:'采样电容路径',feedbackCap:'反馈电容路径'} as const;
export function ScMeasurementRoles({result,initial,onApply}:{result:CircuitResult;initial?:ScIntegratorRoles;onApply:(roles:ScIntegratorRoles)=>void}){
 const [roles,setRoles]=useState(initial??defaultScIntegratorRoles),[error,setError]=useState('');
 const list=useId();
 return <details className="calc-role-bindings"><summary>绑定开关电容积分器测量角色</summary>
  <p>绑定实际信号名和电容实例路径，封装后可使用 XINT.CS 等层次路径。按此绑定设置第二个积分相的窗口和前一相末步进参考。</p>
  <datalist id={list}>{result.nodes.map(node=><option key={node} value={node}/>)}</datalist>
  <div className="calc-fields">{Object.entries(names).map(([key,label])=><label key={key}>{label}<input aria-label={'积分器角色 '+label} list={key.endsWith('Cap')?undefined:list} value={roles[key as keyof typeof names]} onChange={e=>setRoles(v=>({...v,[key]:e.target.value}))}/></label>)}
   <label>采样相阈值<input aria-label="积分器采样相阈值" value={roles.sampleThreshold} onChange={e=>setRoles(v=>({...v,sampleThreshold:e.target.value}))}/></label>
   <label>积分相阈值<input aria-label="积分器积分相阈值" value={roles.integrateThreshold} onChange={e=>setRoles(v=>({...v,integrateThreshold:e.target.value}))}/></label>
   <label>距相末偏移<select aria-label="积分器相末偏移模式" value={roles.marginMode} onChange={e=>setRoles(v=>({...v,marginMode:e.target.value as ScIntegratorRoles['marginMode'],margin:e.target.value==='time'?'50n':'.01'}))}><option value="time">固定时间 / s</option><option value="fraction">本相持续时间的比例</option></select></label>
   <label>偏移量<input aria-label="积分器相末偏移量" value={roles.margin} onChange={e=>setRoles(v=>({...v,margin:e.target.value}))}/></label>
  </div>
  <button onClick={()=>{try{onApply(validateScIntegratorRoles(roles));setError('');}catch(e){setError((e as Error).message);}}}>应用角色并设置积分相窗口</button>
  {error&&<p role="alert">{error}</p>}
 </details>;
}
