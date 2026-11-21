import { useMemo } from 'react';
import { compileSchematic } from '../schematic';
import type { PvtBench } from '../workbenchPvt';
import type { MonteRule } from '../monteCarloConfig';

export function localVtoRule():MonteRule{return {id:crypto.randomUUID(),target:'@ALL',parameter:'vto',distribution:'normal',scope:'local',scale:'absolute',spread:'3m'};}
export function PvtMismatchRules({bench,update}:{bench:PvtBench;update:(v:Partial<PvtBench>)=>void}){
 const targets=useMemo(()=>compileSchematic(bench.graph).mosDevices.map(d=>d.path),[bench.graph]);
 const rules=bench.mismatchRules??[];
 const change=(i:number,v:Partial<MonteRule>)=>update({mismatchRules:rules.map((r,j)=>i===j?{...r,...v}:r)});
 const bounds=bench.limits??{lower:bench.configured?.output.lower??'',upper:bench.configured?.output.upper??''};
 return <fieldset className="pvt-mismatch-rules"><legend>本测试台的局部失配</legend>
 {rules.map((r,i)=><div className="pvt-fields" key={r.id}><label>MOS 实例<select value={r.target} onChange={e=>change(i,{target:e.target.value})}>{['@ALL','@NMOS','@PMOS',...targets].map(t=><option key={t}>{t}</option>)}</select></label>
 <label>参数<select value={r.parameter} onChange={e=>change(i,e.target.value==='vto'?{parameter:'vto',scale:'absolute',spread:'3m'}:{parameter:'kp',scale:'relative',spread:'2'})}><option value="vto">VTO / V</option><option value="kp">KP / %</option></select></label>
 <label>分布<select value={r.distribution} onChange={e=>change(i,{distribution:e.target.value as MonteRule['distribution']})}><option value="normal">正态</option><option value="uniform">均匀</option></select></label>
 <label>{r.distribution==='normal'?'标准差 σ':'半宽 ±'} / {r.parameter==='vto'?'V':'%'}<input value={r.spread} onChange={e=>change(i,{spread:e.target.value})}/></label>
 <button onClick={()=>update({mismatchRules:rules.filter((_,j)=>j!==i)})}>移除规则 {i+1}</button></div>)}
 <button disabled={rules.length>=16} onClick={()=>update({mismatchRules:[...rules,localVtoRule()]})}>添加局部失配规则</button>
 <div className="pvt-fields"><label>主指标下限<input value={bounds.lower} placeholder="不限" onChange={e=>update({limits:{...bounds,lower:e.target.value}})}/></label><label>主指标上限<input value={bounds.upper} placeholder="不限" onChange={e=>update({limits:{...bounds,upper:e.target.value}})}/></label></div>
 <small>主指标限值使用结果栏的单位。计算器表达式沿用保存的限值和窗口。</small>
 </fieldset>;
}

