import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { PanelRightClose, PanelRightOpen, X } from 'lucide-react';
import type { Device, MosOperatingPoint } from '../schematic';
import { formatMosValue as fmt, mosDimensions, mosPerformance } from '../schematicMos';
import { download } from '../storage';
import '../mos-operating-point.css';

export type MosWindowResult={at:string;analysis:{kind:string};mosOperatingPoints:MosOperatingPoint[];point?:{kind:'op'|'tran';timeSeconds:number}};
type Props={path:string;result:MosWindowResult|null;stale:boolean;busy:boolean;failed:boolean;pendingDevice?:Device;onRun?:()=>void;errorMessage?:string;log?:string|null;onSelect:(path:string)=>void;onClose:()=>void};
const fields=[['gm','跨导','S'],['gds','输出电导','S'],['gmbs','体跨导','S'],['id','漏极电流 D→S','A'],['vgs','栅源电压','V'],['vds','漏源电压','V'],['vbs','体源电压','V'],['von','阈值 VTH','V'],['vdsat','饱和电压 VDSAT','V']] as const;

export function MosOperatingPointWindow(p:Props){
 const owner=useId(),onClose=useRef(p.onClose);onClose.current=p.onClose;
 const [host]=useState(()=>{const dialogs=document.querySelectorAll<HTMLDialogElement>('dialog[open]');return dialogs.length?dialogs[dialogs.length-1]:document.body;});
 const panel=useRef<HTMLElement>(null),close=useRef<HTMLButtonElement>(null),grab=useRef<{x:number;y:number;left:number;top:number}|null>(null);
 const [position,setPosition]=useState<{left:number;top:number}|null>(null);
 const [docked,setDocked]=useState(false);
 const points=p.result?.mosOperatingPoints||[],op: MosOperatingPoint|undefined=points.find(d=>d.path===p.path),perf=op?mosPerformance(op):null,dim=op?mosDimensions(op.device):p.pendingDevice?mosDimensions(p.pendingDevice):null;
 function clamp(left:number,top:number){const r=panel.current?.getBoundingClientRect();return{left:Math.max(8,Math.min(left,document.documentElement.clientWidth-(r?.width||420)-8)),top:Math.max(8,Math.min(top,window.innerHeight-(r?.height||500)-8))};}
 useEffect(()=>{const previous=document.activeElement;close.current?.focus({preventScroll:true});return()=>{if(!document.querySelector('.sch-mos-window')&&previous?.isConnected&&'focus' in previous)(previous as HTMLElement).focus({preventScroll:true});};},[]);
 useEffect(()=>{
  const other=(e:Event)=>{if((e as CustomEvent<string>).detail!==owner)onClose.current();};
  window.dispatchEvent(new CustomEvent('signal-lab:mos-window-open',{detail:owner}));window.addEventListener('signal-lab:mos-window-open',other);
  return()=>window.removeEventListener('signal-lab:mos-window-open',other);
 },[owner]);
 useEffect(()=>{if(!p.busy&&document.activeElement===document.body)close.current?.focus({preventScroll:true});},[p.busy]);
 useEffect(()=>{const resize=()=>setPosition(old=>old?clamp(old.left,old.top):old);window.addEventListener('resize',resize);return()=>window.removeEventListener('resize',resize);},[]);
 useEffect(()=>{if(!docked)return;host.classList.add('has-mos-inspector');return()=>host.classList.remove('has-mos-inspector');},[docked,host]);
 return createPortal(<section ref={panel} className={`sch-mos-window ${docked?'is-docked':''}`} style={{padding:0,margin:0,...(!docked&&position?{left:position.left,top:position.top,right:'auto',bottom:'auto',maxHeight:`calc(100dvh - ${position.top+8}px)`}:{})}} role="dialog" aria-label="MOS 工作点" onKeyDown={e=>{if(e.key!=='Escape')e.stopPropagation();}}>
  <header className="sch-mos-window-handle" onPointerDown={e=>{if(docked||e.button!==0||(e.target as HTMLElement).closest('button'))return;const r=panel.current!.getBoundingClientRect();grab.current={x:e.clientX,y:e.clientY,left:r.left,top:r.top};e.currentTarget.setPointerCapture(e.pointerId);e.preventDefault();}} onPointerMove={e=>{if(grab.current){const g=grab.current;setPosition(clamp(g.left+e.clientX-g.x,g.top+e.clientY-g.y));}}} onPointerUp={()=>{grab.current=null;}} onPointerCancel={()=>{grab.current=null;}}><div><span className="sch-eyebrow">DEVICE / {p.result?.point?.kind==='tran'?'TRANSIENT SNAPSHOT':'DC OPERATING POINT'}</span><h2>{op?.device.kind||p.pendingDevice?.kind||'MOS'} · {p.path}</h2></div><div className="sch-mos-window-actions"><button className="sch-mos-dock-toggle" aria-label={docked?'恢复 MOS 浮窗':'停靠 MOS 侧栏'} aria-pressed={docked} title={docked?'恢复可拖动浮窗':'停靠右侧，为电路保留空间'} onClick={()=>{setDocked(v=>!v);setPosition(null);}}>{docked?<PanelRightClose size={18}/>:<PanelRightOpen size={18}/>}</button><button ref={close} aria-label="关闭 MOS 工作点" onClick={p.onClose}><X size={18}/></button></div></header>
  <div className="sch-mos-window-body">
   {p.busy&&<p role="status" className="sch-warning">正在求解，完成后更新本图工作点。{p.result?'当前显示上次成功的结果。':''}</p>}
   {p.failed&&!p.busy&&<p role="status" className="sch-warning">最近一次仿真失败；{p.result?'当前保留上次成功的工作点，请查看日志。':'请检查偏置与日志后重试。'}</p>}
   {p.stale&&<p role="status" className="sch-warning">电路已修改 · 上次工作点。以下尺寸和数值来自上次快照，请重新运行。</p>}
   {p.errorMessage&&<p role="alert" className="sch-error">{p.errorMessage}</p>}
   {!op?<><p className="sch-mos-empty">{p.result?'本次成功结果中没有该 MOS 的工作点，请运行当前电路。':'先运行对应 SPICE，再点击 MOS 读取真实工作点。'}</p>{dim&&<p>当前参考尺寸：W={fmt(dim.w,'m')}，L={fmt(dim.l,'m')}，nf={dim.nf}，m={dim.m}。gm 等参数等待引擎求解。</p>}</>:<>
    <label>选择实例中的 MOS<select aria-label="工作点 MOS 实例" value={op.path} onChange={e=>p.onSelect(e.target.value)}>{points.map(d=><option key={d.path} value={d.path}>{d.path} · {d.device.kind}</option>)}</select></label>
    <p className="sch-mos-meta">ngspice · {p.result!.point?.kind==='tran'?`TRAN 末点 t=${fmt(p.result!.point.timeSeconds,'s')}`:`${p.result!.analysis.kind.toUpperCase()} 初始 DC 偏置点`} · {new Date(p.result!.at).toLocaleString('zh-CN',{hour12:false})}</p>
    <div className="sch-mos-region"><strong>{perf!.region}</strong><span>LEVEL=1 判定</span></div>
    <dl className="sch-mos-headlines" aria-label="MOS 关键指标"><div data-mos-metric="gm"><dt>gm · 跨导</dt><dd>{fmt(op.values.gm,'S')}</dd></div><div data-mos-metric="id"><dt>ID · 漏极电流</dt><dd>{fmt(op.values.id,'A')}</dd></div><div data-mos-metric="margin"><dt>饱和余量</dt><dd>{fmt(perf!.margin,'V')}</dd></div></dl>
    <h3 className="sch-mos-group-title">器件尺寸</h3><div className="sch-mos-dimensions"><span>W / L（每指）<b>{dim?`${fmt(dim.w,'m')} / ${fmt(dim.l,'m')}`:'—'}</b></span><span>每指 W/L<b>{dim?Number(dim.ratio.toPrecision(4)):'—'}</b></span><span>finger · nf<b>{dim?.nf}</b></span><span>multiple · m<b>{dim?.m}</b></span></div>
    <h3 className="sch-mos-group-title">小信号参数</h3><dl className="sch-mos-metrics">{fields.filter(([key])=>key==='gds'||key==='gmbs').map(([key,label,unit])=><div key={key} data-mos-metric={key}><dt><b>{key}</b><span>{label}</span></dt><dd>{fmt(op.values[key],unit)}</dd></div>)}<div><dt><b>rₒ</b><span>1 / gds</span></dt><dd>{fmt(perf!.ro,'Ω')}</dd></div><div><dt><b>gm / |ID|</b><span>跨导效率</span></dt><dd>{fmt(perf!.gmId,'V⁻¹')}</dd></div><div><dt><b>|gm / gds|</b><span>本征增益</span></dt><dd>{fmt(perf!.intrinsicGain,'V/V')}</dd></div></dl>
    <h3 className="sch-mos-group-title">端电压与阈值</h3><dl className="sch-mos-metrics">{fields.filter(([key])=>!['gm','id','gds','gmbs'].includes(key)).map(([key,label,unit])=><div key={key} data-mos-metric={key}><dt><b>{key==='von'?'VTH':key==='vdsat'?'VDSAT':key}</b><span>{label}</span></dt><dd>{fmt(op.values[key],unit)}</dd></div>)}<div><dt><b>VOV</b><span>正向过驱动</span></dt><dd>{fmt(perf!.overdrive,'V')}</dd></div></dl>
    <p className="sch-mos-meta">端电压为 G−S、D−S、B−S；ID 以流入 D 端为正，正常 PMOS 为负。gm、gds、ID 已含 nf 与 m 的影响。{perf!.region==='反向工作'?'反向工作需交换 D/S 分析，不在此标注饱和余量。':'饱和余量只在正向导通时显示。'}</p>
    <details><summary>尺寸约定与结果含义</summary><p>W 为单指宽度，等效 W = W × nf，原生 SPICE M = m。总等效宽度 {dim?fmt(dim.totalWidth,'m'):'—'}。nf 的实现是宽度等效，不模拟扩散共享、栅电阻或版图寄生。</p><p>{p.result!.point?.kind==='tran'?'本次取完整 TRAN 求解末点的器件状态与同一时刻端电压，后续 DC 扫描不会覆盖它。':'这是独立 OP 命令得到的偏置点，不是 DC 扫描末点。'}此窗口不随波形游标更新。截止区采用长沟道模型，不包含真实亚阈值特性；rₒ 与本征增益不包含外接负载。</p></details>
    <button onClick={()=>download('mos-operating-points.csv',['path,kind,W_per_finger_m,L_m,nf,m,id_A,gm_S,gds_S,gmbs_S,vgs_V,vds_V,vbs_V,vth_V,vdsat_V,point_kind,time_s,at',...points.map(d=>{const g=mosDimensions(d.device)!;return[d.path,d.device.kind,g.w,g.l,g.nf,g.m,d.values.id,d.values.gm,d.values.gds,d.values.gmbs,d.values.vgs,d.values.vds,d.values.vbs,d.values.von,d.values.vdsat,p.result?.point?.kind||'op',p.result?.point?.timeSeconds??0,p.result?.at].join(',');})].join('\n'),'text/csv')}>导出全部 MOS 工作点 CSV</button>
   </>}
   {p.onRun&&<button disabled={p.busy} onClick={p.onRun}>{p.busy?'正在求解本图…':op?'重新运行本图 SPICE':'运行本图 SPICE · 读取工作点'}</button>}
   {p.log&&<details className="sch-mos-run-log" open={p.failed}><summary>本次 SPICE 仿真日志</summary><pre>{p.log}</pre></details>}
  </div>
 </section>,host);
}
