import { useEffect,useMemo,useState } from 'react';
import { deviceNames,localPins,pinKey } from '../schematic';
import type { ConnectionMarker,Schematic,Terminal } from '../schematic';

import { dcTitles } from '../schematicDcPaths';
import type { DcFinding } from '../schematicDcPaths';

type Props = {
 dcFindings:DcFinding[];
 inCell:boolean;
 graph:Schematic;
 pinNodes:Record<string,string>;
 errors:string[];
 markers:ConnectionMarker[];
 onDevice:(id:string)=>void;
 onPin:(pin:Terminal)=>void;
 onNet:(name:string)=>void;
 onCheckMode:(enabled:boolean)=>void;
};

export function SchematicNavigator({graph,pinNodes,errors,markers,dcFindings,inCell,onDevice,onPin,onNet,onCheckMode}:Props){
 const [pane,setPane]=useState<'objects'|'checks'>('objects');
 const [open,setOpen]=useState(false);
 useEffect(()=>onCheckMode(open&&pane==='checks'),[open,pane,onCheckMode]);
 const [query,setQuery]=useState('');
 const [only,setOnly]=useState('all');
 const nets=useMemo(()=>{
  const result=new Map<string,Terminal[]>();
  for(const device of graph.devices)for(const {pin} of localPins(device)){
   const anchor={device:device.id,pin},name=pinNodes[pinKey(anchor)];
   if(!name)continue;
   const group=result.get(name)??[];
   group.push(anchor);result.set(name,group);
  }
  return [...result].sort(([left],[right])=>left.localeCompare(right,undefined,{numeric:true}));
 },[graph.devices,pinNodes]);
 const needle=query.trim().toLowerCase();
 const matches=(value:string)=>value.toLowerCase().includes(needle);
 const devices=only==='nets'?[]:graph.devices.filter(d=>matches([d.id,d.kind,d.symbol?.name,deviceNames[d.kind]].join(' ')));
 const networks=only==='devices'?[]:nets.filter(([name,pins])=>matches(name)||pins.some(p=>matches(pinKey(p))));
 const definite=dcFindings.filter(f=>f.kind!=='conditional'), conditional=dcFindings.filter(f=>f.kind==='conditional');
 const count=errors.length+definite.length;
 function dcRow(f:DcFinding){
  const title=f.kind==='capacitive-only'&&!inCell?'仅经电容接地':dcTitles[f.kind];
  const target=f.anchors[0],gateNames=f.gates.join('、');
  return <div className="sch-nav-issue sch-dc-issue" key={f.node} data-dc-kind={f.kind}>
   <button className="sch-issue-link" onClick={()=>onPin(target)}>{title} · {f.node} → {pinKey(target)}</button>
   {f.needsSwitchOrBias&&<small>电容所在路径还要经过受控器件，连通状态取决于偏置。</small>}
   {gateNames&&<small>{f.kind==='capacitive-only'?'同网浮空栅极':'同网栅极'} {gateNames}</small>}
   {f.anchors.length>1&&<details><summary>同网引脚 · {f.anchors.length}</summary>
    {f.anchors.map(p=><button key={pinKey(p)} onClick={()=>onPin(p)}>{pinKey(p)}</button>)}</details>}
  </div>;
 }
 return <details className="sch-navigator" onToggle={event=>setOpen(event.currentTarget.open)}>
  <summary>对象导航与电路检查 <span>{count?count+' 项待检查':conditional.length?conditional.length+' 个条件通路':'检查通过'}</span></summary>
  <div className="sch-nav-tabs"><button aria-pressed={pane==='objects'} onClick={()=>setPane('objects')}>查找对象</button><button aria-pressed={pane==='checks'} onClick={()=>setPane('checks')}>检查标记 · {count}</button></div>
  {pane==='objects'?<>
   <div className="sch-nav-search"><input type="search" aria-label="查找器件、网络或引脚" placeholder="器件、网络或引脚，如 SBL、MN1:g" value={query} onChange={e=>setQuery(e.target.value)}/>
   <select aria-label="对象类型" value={only} onChange={e=>setOnly(e.target.value)}><option value="all">全部</option><option value="devices">器件</option><option value="nets">网络</option></select></div>
   <div className="sch-nav-list">{devices.map(d=><button key={'device-'+d.id} onClick={()=>onDevice(d.id)}>{d.id} <small>{d.symbol?.name??deviceNames[d.kind]}</small></button>)}
    {networks.map(([name,pins])=><div key={'net-'+name} className="sch-nav-net"><button aria-label={'定位网络 '+name} onClick={()=>onNet(name)}>{name} <small>网络</small></button>{needle&&pins.some(p=>matches(pinKey(p)))?
     pins.filter(p=>matches(pinKey(p))).map(p=><button key={pinKey(p)} onClick={()=>onPin(p)}>{pinKey(p)}</button>):
     <details><summary>{pins.length} 个引脚</summary>{pins.map(p=><button key={pinKey(p)} onClick={()=>onPin(p)}>{pinKey(p)}</button>)}</details>}</div>)}
    {!devices.length&&!networks.length&&<p>没有匹配的器件或网络。</p>}</div>
  </>:<div className="sch-nav-list sch-checks">
   {!errors.length&&!definite.length&&<p>本层通过连线与直流参考检查。</p>}
   {errors.map(message=>{
    const marker=markers.find(m=>m.message===message),first=marker?.anchors[0];
    if(first&&marker?.kind==='unconnected')return <div className="sch-nav-issue" key={message} data-check-type="unconnected">
     <button className="sch-issue-link" aria-label={'定位 '+pinKey(first)} onClick={()=>onPin(first)}>未连接引脚 · {pinKey(first)}</button></div>;
    return <div className="sch-nav-issue" key={message} data-check-type={marker?.kind??'connectivity'}>
     {first?<button className="sch-issue-link" onClick={()=>onPin(first)}>{message}</button>:<strong>{message}</strong>}
     {marker?.anchors.map(p=><button key={pinKey(p)} onClick={()=>onPin(p)}>定位 {pinKey(p)}</button>)}</div>;
   })}
   {definite.map(dcRow)}
   {conditional.length>0&&<details className="sch-conditional"><summary>依赖工作状态的网络 · {conditional.length}</summary>
    <p>这些网络经 MOS 沟道、体结或受控开关可达参考端。请结合偏置、时钟相位和工作点判断。</p>{conditional.map(dcRow)}</details>}
   <p className="sch-check-note">按本层网络检查，并沿子电路端口追踪。电容在直流下开路，理想电流源不提供电压参考。{inCell?'本层外部端口暂作参考边界，可返回上层检查实际驱动。':''}</p>
  </div>}
 </details>;
}
