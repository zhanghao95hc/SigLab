import { useEffect, useMemo, useRef, useState } from 'react';
import { inspectEncapsulation,encapsulateDevices,mergeCellLibrary,dependencyClosure,libraryFile,validateLibraryFile,cellAsSchematic } from '../schematicSubcircuits';
import type { PortChoice } from '../schematicSubcircuits';
import type { Device,Schematic,SubcircuitDefinition,PortSide } from '../schematic';
import { effectiveCell, pins, pinKey, symbolSize } from '../schematic';
import { pinPositions,wireRoute,routePath,labelAnchor } from '../schematicGeometry';
import { download } from '../storage';
import { DeviceSymbol, MosAnnotation } from './SchematicDeviceSymbol';
import { instanceUsage } from '../workbenchProject';
import type { WorkbenchCell } from '../workbenchProject';

type Props={mode:'manage'|'pack'|null;graph:Schematic;library:SubcircuitDefinition[];selected:string[];inspect:string|null;onClose:()=>void;onSelection:(ids:string[])=>void;onLibrary:(defs:SubcircuitDefinition[])=>void;onGraph:(graph:Schematic)=>void;onPlace:(def:SubcircuitDefinition)=>void;onMessage:(text:string)=>void;projectCells?:WorkbenchCell[];onSaveCopy?:(graph:Schematic)=>void;onPackage?:(graph:Schematic,defs:SubcircuitDefinition[])=>void;instance?:Device};
function Preview({cell,onEnter}:{cell:SubcircuitDefinition;onEnter:(instance:Device)=>void}){
 const positions=pinPositions(cell.devices),points=[...positions.values(),...cell.devices.map(d=>({x:d.x,y:d.y})),...cell.wires.flatMap(w=>wireRoute(w,positions))],xs=points.map(p=>p.x),ys=points.map(p=>p.y),x=Math.min(...xs)-100,y=Math.min(...ys)-80,w=Math.max(...xs)-x+140,h=Math.max(...ys)-y+100;
 const interactive=cell.devices.some(d=>d.kind==='X');
 return <svg className="sch-cell-preview" viewBox={`${x} ${y} ${w} ${h}`} role={interactive?'group':'img'} aria-label={`${cell.name} 内部原理图`}>
  <g>{cell.wires.map(w=><path key={w.id} d={routePath(wireRoute(w,positions))} className="sch-wire-line"/>)}</g>
  {cell.devices.map(d=>{
   const sub=d.kind==='X',size=sub?symbolSize(d):null;
   return <g key={d.id} transform={`translate(${d.x} ${d.y})`} className="sch-device" role={sub?'button':undefined} tabIndex={sub?0:undefined}
    aria-label={sub?`进入 ${d.id} ${d.symbol?.name}`:undefined} onClick={sub?()=>onEnter(d):undefined}
    onKeyDown={sub?e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();onEnter(d);}}:undefined}>
    {size&&<rect className="sch-device-hit" x={-size.width/2} y={-size.height/2} width={size.width} height={size.height}/>}
    <DeviceSymbol device={d}/><MosAnnotation device={d}/>
    <text className="sch-device-name" x={size?0:50} y={size?size.height/2+20:-15} textAnchor={size?'middle':'start'}>{d.id}</text>
   </g>;
  })}
  {(cell.labels||[]).filter(l=>!cell.ports.some(p=>pinKey(p.anchor)===pinKey(l.anchor))).map(l=>{const p=labelAnchor(l,cell,positions);return <text className="sch-cell-preview-label" key={l.id} x={p.x+l.dx} y={p.y+l.dy}>{l.name}</text>;})}
  {cell.ports.map(p=>{const d=cell.devices.find(d=>d.id===p.anchor.device)!,pin=pins(d).find(q=>q.pin===p.anchor.pin)!;return <g key={p.name}><circle cx={pin.x} cy={pin.y} r="7" className="sch-cell-port-marker"/><text className="sch-cell-preview-port" x={pin.x-12} y={pin.y-20}>{p.name}</text></g>;})}
 </svg>;
}
export function SubcircuitLibrary(p:Props){
 const [name,setName]=useState('MY_CELL'),[libraryName,setLibraryName]=useState('我的模拟库'),[description,setDescription]=useState(''),[shape,setShape]=useState<'box'|'opamp'>('box'),[replace,setReplace]=useState(true),[ports,setPorts]=useState<PortChoice[]>([]),[error,setError]=useState(''),[active,setActive]=useState<string|null>(null);
 const [importing,setImporting]=useState(false),[importStatus,setImportStatus]=useState('');
 const [trail,setTrail]=useState<Device[]>([]);
 const dialog=useRef<HTMLElement>(null),file=useRef<HTMLInputElement>(null),previous=useRef<Element|null>(null);
 const choices=useMemo(()=>inspectEncapsulation(p.graph,p.selected),[p.graph,p.selected]);
 useEffect(()=>{if(p.mode){previous.current=document.activeElement;setError('');setImportStatus('');setTrail([]);if(p.inspect)setActive(p.inspect);dialog.current?.focus();}else if(previous.current instanceof HTMLElement&&previous.current.isConnected)previous.current.focus({preventScroll:true});},[p.mode,p.inspect]);
 useEffect(()=>{if(!p.mode)return;const before=document.body.style.overflow;document.body.style.overflow='hidden';return()=>{document.body.style.overflow=before;};},[p.mode]);
 useEffect(()=>{if(p.mode==='pack')setPorts(choices.map(c=>({...c})));},[choices,p.mode]);
 if(!p.mode)return null;
 const combined=[...p.graph.definitions||[],...p.library.filter(d=>!p.graph.definitions?.some(c=>c.id===d.id))];
 const root=combined.find(d=>d.id===active)||combined[0], entered=trail.at(-1);
 const cell=entered?combined.find(d=>d.id===entered.cell):root;
 const instance=entered??(p.instance?.cell===root?.id?p.instance:undefined);
 let preview=cell;
 if(cell&&instance) { try { preview=effectiveCell(cell,instance); } catch { /* Draft values are shown in properties until validated. */ } }
 const groups=[...new Set(combined.map(d=>d.library))];
 const selected=p.graph.devices.filter(d=>p.selected.includes(d.id));
 function create(){try{
  const result=encapsulateDevices(p.graph,p.selected,{id:'cell_'+crypto.randomUUID().replaceAll('-','_'),name,library:libraryName,description,shape,ports,replace});
  const merged=mergeCellLibrary(p.library,result.bundle);
  if(p.onPackage)p.onPackage(result.graph,merged);
  else {p.onLibrary(merged);if(replace)p.onGraph(result.graph);}
  p.onSelection([]);p.onMessage(`已保存 ${libraryName}/${name}${replace?'，所选器件已替换为 symbol':'，可从左侧库中放置 symbol'}`);p.onClose();
 }catch(e){setError(e instanceof Error?e.message:'封装失败');}}
 async function importLibrary(f?:File){if(!f)return;setImporting(true);setError('');setImportStatus('正在读取并校验子电路库…');try{if(f.size>2097152)throw Error('库文件最多 2 MiB');const incoming=validateLibraryFile(JSON.parse(await f.text())),merged=mergeCellLibrary(p.library,incoming);p.onLibrary(merged);setActive(incoming.at(-1)?.id||null);setTrail([]);setImportStatus(`已导入 ${incoming.length} 个子电路定义。`);p.onMessage(`已导入 ${incoming.length} 个子电路定义，现有实例仍使用其内嵌快照。`);}catch(e){setError(e instanceof Error?e.message:'导入库失败');setImportStatus('导入失败，原库保留。');}finally{setImporting(false);}}
 function exportOne(d:SubcircuitDefinition){download(`${d.name}-library.json`,JSON.stringify(libraryFile(dependencyClosure([d.id],combined)),null,2),'application/json');}
 function selectCore(){const ids=p.graph.devices.filter(d=>d.kind==='NMOS'||d.kind==='PMOS').map(d=>d.id);for(const j of p.graph.devices.filter(d=>d.kind==='J')){const wires=p.graph.wires.filter(w=>w.a.device===j.id||w.b.device===j.id);if(wires.length&&wires.every(w=>ids.includes(w.a.device===j.id?w.b.device:w.a.device)))ids.push(j.id);}p.onSelection(ids);}
 return <div className="sch-cell-backdrop" onPointerDown={e=>{if(e.target===e.currentTarget)p.onClose();}}><section ref={dialog} className="sch-cell-dialog" role="dialog" aria-modal="true" aria-label={p.mode==='pack'?'封装子电路':'子电路库'} tabIndex={-1} onKeyDown={e=>{
  e.stopPropagation();if(e.key==='Escape'){e.preventDefault();p.onClose();}if(e.key==='Tab'){const items=Array.from(dialog.current?.querySelectorAll<HTMLElement>('button:not([disabled]),input:not([disabled]):not([hidden]),select,textarea,a[href]')||[]).filter(el=>el.getClientRects().length);if(e.shiftKey&&(document.activeElement===items[0]||document.activeElement===dialog.current)){e.preventDefault();items.at(-1)?.focus();}else if(!e.shiftKey&&document.activeElement===items.at(-1)){e.preventDefault();items[0]?.focus();}}
 }}><header><h2>{p.mode==='pack'?'封装子电路':'我的子电路库'}</h2><button aria-label="关闭子电路窗口" onClick={p.onClose}>关闭 ×</button></header>
 {error&&<p role="alert" className="sch-error">{error}</p>}
 {p.mode==='pack'?<>
  <p>选择器件、定义端口和 symbol 后保存。外部连接必须引出；激励源与负载通常留在顶层。Shift＋点击器件也可多选。</p>
  <div className="sch-pack-layout"><div className="sch-pack-devices"><h3>器件选择 · {selected.length} 个</h3><div className="button-row"><button onClick={selectCore}>选择 MOS 核心</button><button onClick={()=>p.onSelection(p.graph.devices.map(d=>d.id))}>全选</button><button onClick={()=>p.onSelection([])}>清空</button></div>{p.graph.devices.map(d=><label key={d.id}><input type="checkbox" aria-label={`封装选择 ${d.id}`} checked={p.selected.includes(d.id)} onChange={e=>p.onSelection(e.target.checked?[...p.selected,d.id]:p.selected.filter(id=>id!==d.id))}/><b>{d.id}</b><span>{d.kind==='X'?d.symbol?.name:d.kind}</span></label>)}</div>
  <div><div className="sch-cell-fields"><label>库名<input aria-label="子电路库名" value={libraryName} maxLength={40} onChange={e=>setLibraryName(e.target.value)}/></label><label>单元名（英文标识）<input aria-label="子电路单元名" value={name} maxLength={24} onChange={e=>setName(e.target.value)}/></label><label>Symbol<select aria-label="子电路 Symbol 类型" value={shape} onChange={e=>setShape(e.target.value as 'box'|'opamp')}><option value="box">通用矩形</option><option value="opamp">运放三角形</option></select></label></div><label>说明<textarea aria-label="子电路说明" value={description} maxLength={1000} onChange={e=>setDescription(e.target.value)}/></label>
   <h3>端口映射 · {ports.filter(c=>c.include).length} / 16</h3><div className="sch-measure-scroll"><table className="sch-port-editor"><thead><tr><th>引出</th><th>原网络</th><th>端口名</th><th>位置</th><th>顺序</th></tr></thead><tbody>{ports.map((c,i)=><tr key={c.net}><td><input type="checkbox" aria-label={`引出 ${c.net}`} checked={c.include} disabled={c.required} onChange={e=>setPorts(v=>v.map((p,k)=>k===i?{...p,include:e.target.checked}:p))}/></td><td>{c.net}<small>{c.required?'外部连接 / 开放端':'内部节点'}</small></td><td><input aria-label={`端口 ${c.net} 名称`} disabled={!c.include} value={c.name} onChange={e=>setPorts(v=>v.map((p,k)=>k===i?{...p,name:e.target.value}:p))}/></td><td><select aria-label={`端口 ${c.net} 位置`} disabled={!c.include} value={c.side} onChange={e=>setPorts(v=>v.map((p,k)=>k===i?{...p,side:e.target.value as PortSide}:p))}>{[['left','左'],['right','右'],['top','上'],['bottom','下']].map(([s,n])=><option key={s} value={s}>{n}</option>)}</select></td><td><button aria-label={`上移端口 ${c.net}`} disabled={i===0} onClick={()=>setPorts(v=>{const n=[...v];[n[i-1],n[i]]=[n[i],n[i-1]];return n;})}>↑</button><button aria-label={`下移端口 ${c.net}`} disabled={i===ports.length-1} onClick={()=>setPorts(v=>{const n=[...v];[n[i],n[i+1]]=[n[i+1],n[i]];return n;})}>↓</button></td></tr>)}</tbody></table></div>
   <label className="sch-check"><input type="checkbox" checked={replace} onChange={e=>setReplace(e.target.checked)}/>保存后将选中器件替换为 symbol（可撤销）</label><p>端口顺序用于 SPICE .SUBCKT 调用。内部普通 Label 只在单个实例内有效；地网络自动建议引出 VSS。</p><button disabled={!selected.length} className="sch-run" onClick={create}>保存子电路到库</button>
  </div></div>
 </>:<>
  <div className="button-row"><button onClick={()=>download('signal-lab-cell-library.json',JSON.stringify(libraryFile(p.library),null,2),'application/json')}>导出整个库</button><button disabled={importing} onClick={()=>file.current?.click()}>{importing?'正在校验…':'导入子电路库'}</button><input ref={file} hidden disabled={importing} type="file" accept=".json" aria-label="子电路库文件" onChange={e=>{void importLibrary(e.target.files?.[0]);e.target.value='';}}/></div>{importStatus&&<p role="status" className="sch-library-import-status">{importStatus}</p>}
  <p>当前电路自带定义快照，库的移除或另存不会改变已有实例。可将 symbol 再封装，最多 6 层；查看内部后可载入副本修改，再以新名字封装。</p>
  <div className="sch-library-layout">
   <div className="sch-cell-list" aria-label="库与子电路">
    {groups.map(group=><section key={group}><h3>{group}</h3>{combined.filter(d=>d.library===group).map(d=><button key={d.id} aria-pressed={root?.id===d.id} onClick={()=>{setActive(d.id);setTrail([]);}}>
     <strong>{d.library}/{d.name}</strong><span>{d.ports.length} 端口 · {d.devices.length} 个内部器件{!p.library.some(x=>x.id===d.id)?' · 仅在当前电路':''}</span>
    </button>)}</section>)}
   </div>
   <div>{cell&&preview?<>
    {root&&<nav className="wb-cell-trail" aria-label="子电路层次">
     <button disabled={!trail.length} onClick={()=>setTrail([])}>{p.instance?.cell===root.id?p.instance.id+' · ':''}{root.name}</button>
     {trail.map((item,i)=><button key={i} disabled={i===trail.length-1} onClick={()=>setTrail(trail.slice(0,i+1))}>{item.id} · {item.symbol?.name}</button>)}
     {trail.length>0&&<button onClick={()=>setTrail(trail.slice(0,-1))}>返回上一级</button>}
    </nav>}
    <h3>{cell.library}/{cell.name}</h3><p>{cell.description}</p>
    {instance&&<p>实例 {instance.id} · {Object.keys(instance.instanceValues??{}).length} 项参数覆盖。图中采用此实例的有效尺寸。</p>}
    <div className="button-row">
     <button onClick={()=>{p.onPlace(cell);p.onClose();}}>放置此 symbol</button>
     <button onClick={()=>exportOne(cell)}>导出此单元及依赖</button>
     {p.onSaveCopy&&<button onClick={()=>{try{p.onSaveCopy!(cellAsSchematic(preview,combined));p.onClose();}catch(e){setError((e as Error).message);}}}>另存为工程原理图</button>}
     <button onClick={()=>{p.onGraph(cellAsSchematic(preview,combined));p.onSelection([]);p.onMessage('已载入内部电路副本；可撤销返回原电路。修改后请以新单元名重新封装，已有实例不会自动变化。');p.onClose();}}>载入内部电路副本</button>
     <button disabled={!p.library.some(d=>d.id===cell.id)||p.library.some(d=>d.devices.some(x=>x.cell===cell.id))} onClick={()=>{try{p.onLibrary(p.library.filter(d=>d.id!==cell.id));setActive(null);setTrail([]);}catch(e){setError((e as Error).message);}}}>从库移除</button>
    </div>
    <Preview cell={preview} onEnter={d=>setTrail(v=>[...v,d])}/>
    <details className="wb-instance-usage"><summary>端口映射与引用影响</summary>
     <div className="sch-cell-port-list">{cell.ports.map((port,i)=><span key={port.name}>{i+1}. {port.name} → {port.anchor.device}.{port.anchor.pin}</span>)}</div>
     <p>已有实例引用各自的定义快照。需要改端口时，可另存原理图并以新单元名封装，再检查各调用点的连接。</p>
     <InstanceUsage cells={p.projectCells??[{id:'current',graph:p.graph}]} definition={cell}/>
    </details>
   </>:<p>尚无单元。先在画布中绘制电路，再选择“封装子电路”。</p>}</div>
  </div>
 </>}
 </section></div>;
}

function InstanceUsage({cells,definition}:{cells:{id:string;graph:Schematic}[];definition:SubcircuitDefinition}){
 const rows=instanceUsage(cells,definition);
 return <><p>{rows.length} 个实例引用此单元 ID。</p>{rows.length>0&&<ul className="wb-usage-list">{rows.map(row=><li key={row.id+':'+row.path}>{row.cell||'未命名电路'} · {row.path}{row.sameDefinition?'':' · 不同定义快照'}</li>)}</ul>}</>;
}
