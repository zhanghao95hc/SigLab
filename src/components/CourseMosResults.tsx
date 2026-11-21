import { useState } from 'react';
import type { CourseMosSnapshot } from '../courseMos';
import { formatMosValue as fmt,mosDimensions,mosPerformance } from '../schematicMos';
import { MosOperatingPointWindow } from './MosOperatingPointWindow';

export function CourseMosResults({snapshot,stale=false,busy=false,failed=false}:{snapshot?:CourseMosSnapshot;stale?:boolean;busy?:boolean;failed?:boolean}){
 const [active,setActive]=useState<string|null>(null);
 if(!snapshot?.mosOperatingPoints.length)return null;
 return <><details className="course-mos-results"><summary>MOS 参数与工作点 · {snapshot.mosOperatingPoints.length} 个器件</summary><p>{snapshot.point.kind==='op'?'独立 OP 的初始 DC 偏置点':`完整 TRAN 末点 t=${fmt(snapshot.point.timeSeconds,'s')}`} · 点击 MOS 名称打开浮窗。{stale?'电路参数已修改，以下尺寸与读数均来自上次快照。':''}</p>{snapshot.mosOperatingPoints.some(d=>d.path==='MHUP')&&<p>网表包含 6T 单元和 5 只 VTC 复制管；这里统一显示 TRAN 末点。之后的独立 DC 扫描用于生成蝴蝶图，不会覆盖这些器件状态。</p>}<div className="table-scroll"><table aria-label="课程 MOS 参数与工作点"><thead><tr>{['MOS','类型','W / L（µm）','nf','m','gm','ID（D→S）','工作区'].map(c=><th key={c}>{c}</th>)}</tr></thead><tbody>{snapshot.mosOperatingPoints.map(d=>{const g=mosDimensions(d.device)!;return <tr key={d.path}><td><button onClick={()=>setActive(d.path)}>{d.path}</button></td><td>{d.device.kind}</td><td>{Number((g.w*1e6).toPrecision(4))} / {Number((g.l*1e6).toPrecision(4))}</td><td>{g.nf}</td><td>{g.m}</td><td>{fmt(d.values.gm,'S')}</td><td>{fmt(d.values.id,'A')}</td><td>{mosPerformance(d).region}</td></tr>;})}</tbody></table></div></details>{active&&<MosOperatingPointWindow path={active} result={{...snapshot,analysis:{kind:snapshot.point.kind}}} stale={stale} busy={busy} failed={failed} onSelect={setActive} onClose={()=>setActive(null)}/>}</>;
}
