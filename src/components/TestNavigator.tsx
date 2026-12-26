import { Activity, ListChecks, SlidersHorizontal, Layers, History, ChartNoAxesCombined, Radio, Waypoints, Dices, FolderOpen, ScanLine } from 'lucide-react';
import { useRef } from 'react';
import type { ExperimentSetup } from '../workbenchExperiment';
import { batchOnly, testKinds } from '../testManager';

const groups=[
 ['测试设置',[['分析',Activity],['观察波形',ChartNoAxesCombined],['噪声分析',Radio],['设计变量',SlidersHorizontal]]],
 ['条件与批次',[['参数扫描',ScanLine],['PVT 条件矩阵',Layers],['蒙特卡洛',Dices]]],
 ['管理与结果',[['测试工程',FolderOpen],['规格对照',ListChecks],['扫描结果',Waypoints],['运行历史',History]]],
] as const;
export function TestNavigator({tab,change,counts,presets,current,load,busy,designKey}:{
 tab:string;change:(key:string)=>void;counts:Record<string,number>;presets:ExperimentSetup[];
 current:ExperimentSetup;load:(s:ExperimentSetup)=>void;busy:boolean;designKey:string;
}){
 const nav=useRef<HTMLDivElement>(null);
 return <aside className="test-navigator" aria-label="测试管理器">
  <div ref={nav} className="wb-tabs" role="tablist" aria-label="仿真控制台内容"
   onKeyDown={e=>{
    const tabs=Array.from(nav.current!.querySelectorAll<HTMLButtonElement>('[role=tab]'));
    const i=tabs.indexOf(e.target as HTMLButtonElement);
    const to=({ArrowDown:i+1,ArrowRight:i+1,ArrowUp:i-1,ArrowLeft:i-1,Home:0,End:tabs.length-1} as Record<string,number>)[e.key];
    if(to===undefined||i<0)return;
    e.preventDefault();const next=tabs[(to+tabs.length)%tabs.length];next.click();next.focus();
   }}>
   {groups.map(([group,items])=><div className="test-group" role="presentation" key={group}>
    <b aria-hidden="true">{group}</b>
    {items.map(([name,Icon])=><button key={name} role="tab" aria-selected={tab===name} tabIndex={tab===name?0:-1}
     aria-label={name==='运行历史'&&counts[name]?name+' · '+counts[name]:name} onClick={()=>change(name)}><Icon size={15}/>{name}{!!counts[name]&&<small aria-hidden="true">{counts[name]}</small>}</button>)}
   </div>)}
  </div>
  {!!presets.length&&<div className="test-library"><b>已保存测试</b>{presets.map(s=>
   <button key={s.name} disabled={busy||s.designKey!==designKey} title={s.designKey===designKey?'载入 '+s.name:'其他电路的测试'}
    aria-pressed={s.name===current.name&&s.designKey===designKey} onClick={()=>load(s)}>
    <span>{s.name}</span><small>{s.designKey!==designKey?'其他电路':batchOnly(s)?s.sweep.enabled?'参数扫描':'蒙特卡洛':testKinds(s).join(' / ')}</small>
   </button>)}</div>}
 </aside>;
}
