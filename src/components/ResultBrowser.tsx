import { useEffect,useRef,useState } from 'react';
import { observeElementWidth } from '../observeElementWidth';
import { Activity,Calculator,ChartNoAxesCombined,ChartColumn,TerminalSquare,ExternalLink,PanelBottomClose,X,Search,Focus } from 'lucide-react';
import type { ReactNode } from 'react';
import type { WorkbenchRun,OutputSpec } from '../workbenchExperiment';
import type { CircuitResult } from '../schematic';
import { formatMosValue as fmt } from '../schematicMos';
import '../result-browser.css';

export type ResultView='plot'|'calculator'|'spectrum'|'statistics'|'batches'|'logs';
const tools=[{id:'plot',label:'Plot 波形',Icon:Activity},{id:'calculator',label:'计算器',Icon:Calculator},{id:'spectrum',label:'FFT / 频谱',Icon:ChartNoAxesCombined},{id:'statistics',label:'幅值分布',Icon:ChartColumn},{id:'batches',label:'批次统计',Icon:ChartColumn},{id:'logs',label:'网表与日志',Icon:TerminalSquare}] as const;
type Props={mode:'closed'|'popup'|'embedded';blocked:boolean;view:ResultView;onView:(view:ResultView)=>void;onClose:()=>void;onPopup:()=>void;onEmbed:()=>void;onMain:()=>void;busy:boolean;failure:string;result:CircuitResult|null;runs:WorkbenchRun[];activeId?:string|null;onRun:(run:WorkbenchRun)=>void;follow:boolean;onFollow:(value:boolean)=>void;outputs:OutputSpec[];onSignal:(kind:'voltage'|'current'|'mos',node:string)=>void;children:ReactNode};
export function ResultBrowser(p:Props){
 const surface=useRef<HTMLElement>(null),[compact,setCompact]=useState(window.innerWidth<720);
 const [search,setSearch]=useState(''),[treeChoice,setTreeChoice]=useState<boolean|null>(null);
 const tree=treeChoice??!compact;
 useEffect(()=>observeElementWidth(surface.current,width=>setCompact(width<720)),[]);
 const result=p.result,contains=(s:string)=>s.toLowerCase().includes(search.toLowerCase());
 const voltages=result?.nodes.filter(contains)??[],currents=result?.branchCurrents?.sources.filter(contains)??[],mos=result?.mosOperatingPoints.filter(m=>contains(m.path))??[];
 return <section ref={surface} className="result-browser-shell" aria-label="结果浏览器" hidden={p.mode==='closed'} onKeyDown={e=>e.stopPropagation()}>
  <header className="rb-header"><div className="rb-brand"><Activity size={20}/><div><strong>Result Browser <span>结果浏览器</span></strong><small>Signal Lab · {result?.snapshot.title??'等待仿真结果'}</small></div></div><div className="rb-window-actions"><button onClick={()=>setTreeChoice(!tree)} aria-expanded={tree}>结果树</button><button onClick={p.onMain}><Focus size={14}/>返回电路</button>{p.mode==='popup'?<button onClick={p.onEmbed}><PanelBottomClose size={14}/>内嵌显示</button>:<button onClick={p.onPopup}><ExternalLink size={14}/>独立窗口</button>}<button onClick={p.onClose} aria-label="关闭结果浏览器"><X size={17}/></button></div></header>
  {p.blocked&&<p className="rb-notice" role="status">浏览器未打开独立窗口，当前以内嵌窗口显示。可点击“独立窗口”重试。</p>}
  <div className="rb-context"><span className={p.busy?'rb-busy':''}>{p.busy?'● 仿真运行中':p.failure?'● 本次求解失败':result?'● 结果就绪':'○ 等待结果'}</span><span>{result?result.analysis.kind.toUpperCase()+' · '+result.originalPoints+' 原始点 · '+new Date(result.at).toLocaleString('zh-CN'):'配置观察波形并运行分析'}</span><label><input type="checkbox" checked={p.follow} onChange={e=>p.onFollow(e.target.checked)}/>跟随最新结果</label></div>
  {p.failure&&<p className="rb-notice" role="alert">{p.failure}{result?' · 波形保留上次成功结果。':''}</p>}
  <div className={'rb-body '+(tree?'':'is-tree-hidden')}>
   <aside className="rb-tree" aria-label="结果与信号树" hidden={!tree}>
    <h3>运行记录 <small>{p.runs.length}</small></h3><div className="rb-runs">{p.runs.map(run=><button key={run.id} aria-pressed={run.id===p.activeId} data-result-run={run.id} onClick={()=>p.onRun(run)}><span className={run.result?'rb-run-ok':'rb-run-failed'}>{run.result?'●':'×'}</span><span><strong>{run.label}</strong><small>{run.point} · {new Date(run.at).toLocaleTimeString('zh-CN')}</small></span></button>)}{!p.runs.length&&<p>运行完成后在这里浏览记录。</p>}</div>
    <h3>本次原始信号</h3><label className="rb-search"><Search size={14}/><input aria-label="搜索结果信号" placeholder="筛选节点 / 器件…" value={search} onChange={e=>setSearch(e.target.value)}/></label>
    <p className="rb-tree-note">点击信号添加到图中。历史运行的临时探针不会改写原规格。</p>
    <details open><summary>电压 <span>{voltages.length}</span></summary><div className="rb-signals">{voltages.map(node=><button key={node} onClick={()=>p.onSignal('voltage',node)} aria-label={'绘制 V('+node+')'}><i className={p.outputs.some(o=>o.kind==='voltage'&&o.positive===node&&o.enabled)?'is-plotted':''}/><span>V({node})</span></button>)}</div></details>
    {!!currents.length&&<details><summary>源电流 <span>{currents.length}</span></summary><div className="rb-signals">{currents.map(node=><button key={node} onClick={()=>p.onSignal('current',node)}>I({node})</button>)}</div></details>}
    {!!mos.length&&<details><summary>MOS 工作点 <span>{mos.length}</span></summary><div className="rb-signals">{mos.map(device=><button key={device.path} onClick={()=>p.onSignal('mos',device.path)} title="加入 gm 工作点读数"><span>{device.path}</span><small>gm {fmt(device.values.gm,'S')}</small></button>)}</div></details>}
   </aside>
   <main className="rb-main"><nav className="rb-tools" aria-label="结果分析工具">{tools.map(({id,label,Icon})=><button key={id} aria-pressed={p.view===id} onClick={()=>p.onView(id)}><Icon size={15}/>{label}</button>)}</nav><div className="rb-content">{p.children}</div></main>
  </div>
 </section>;
}
