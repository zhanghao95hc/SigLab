import { useMemo, useState } from 'react';
import { ArrowRight, Download } from 'lucide-react';
import type { LessonFixture, LoopFixture } from '../foldedFixtureCatalog';
import { performanceBenchNetlist } from '../foldedPerformance';
import type { PerformanceBench, PerformanceBenchResult } from '../foldedPerformance';
import { circuitConnections, newDevice } from '../schematic';
import type { Device, Schematic } from '../schematic';
import { download } from '../storage';
import { DeviceSymbol } from './SchematicDeviceSymbol';
import { PerformanceCircuit, fixtureDeviceValue } from './PerformanceCircuit';
import { PerformanceLoopSymbolDiagram, PerformanceSymbolDiagram } from './PerformanceSymbolDiagram';

function Branch({device,nodes,active=false}:{device:Device;nodes:Record<string,string>;active?:boolean}){
 return <div className={'perf-branch'+(active?' is-focus':'')} data-fixture-device={device.id}>
  <strong>{device.id}</strong><svg viewBox="0 0 208 61" aria-hidden="true"><path d="M12 31H76 M132 31H196"/><circle cx="12" cy="31" r="2"/><circle cx="196" cy="31" r="2"/><g transform="translate(104 31) scale(.7)"><DeviceSymbol device={{...device,rotation:270}}/></g><text x="9" y="17">{nodes.p}</text><text x="199" y="17" textAnchor="end">{nodes.n}</text></svg>
  <code>{fixtureDeviceValue(device)}</code>
  {device.kind==='S'&&<small>控制：{nodes.cp} − {nodes.cn}</small>}
 </div>;
}
const fixed=['VDD','VSS','CLP','CLN','VICM','VOS','RBIP','RBIN','VSP','VSM','RINP','RINM','RFP','RFM'];
function FixtureBranches({graph,focus}:{graph:Schematic;focus:string[]}){
 const {pinNodes}=useMemo(()=>circuitConnections(graph),[graph]);
 const ids=[...new Set([...focus,...fixed])],byId=new Map(graph.devices.map(d=>[d.id,d]));
 return <div className="perf-branches">{ids.map(id=>{const d=byId.get(id);return d&&['V','I','R','C','L','S'].includes(d.kind)&&<Branch key={id} device={d} active={focus.includes(id)} nodes={Object.fromEntries(['p','n','cp','cn'].map(p=>[p,pinNodes[id+':'+p]]))}/>;})}</div>;
}
function analysisLabel(bench:PerformanceBench){
 const a=bench.graph.analysis,n=bench.noise;
 if(n)return `NOISE V(${n.positive},${n.negative}) · 参考源 ${n.source} · ${n.start}–${n.stop} Hz · ${n.points} 点/dec · KF(N/P) ${n.kfN}/${n.kfP}`;
 if(a.kind==='dc')return `DC 扫描 ${a.source} · ${a.start}–${a.stop} V · 步长 ${a.step} V`;
 if(a.kind==='ac')return `AC · ${a.start}–${a.stop} Hz · ${a.points} 点/dec`;
 if(a.kind==='tran')return `TRAN · ${a.duration} s · 最大步长 ${a.maxStep} s`;
 return 'OP · 直流工作点';
}
export function PerformanceBenchPanel({bench,result,onExperiment}:{bench:LessonFixture;result?:PerformanceBenchResult;onExperiment?:()=>void}){
 const [netlistOpen,setNetlistOpen]=useState(false);
 const compiled=useMemo(()=>{try{return {netlist:result?.netlist??performanceBenchNetlist(bench),error:''};}catch(e){return{netlist:'',error:(e as Error).message};}},[bench,result]);
 const {graph}=bench;
 return <section className="perf-bench-sheet" aria-label={result?'本轮仿真电路':'运行前仿真电路'} data-fixture-id={bench.id}>
  <header><div><span className="sch-eyebrow">{result?'SOLVED SNAPSHOT':bench.mode?'SPICE TESTBENCH':'REFERENCE TESTBENCH'}</span><h4>{bench.name}</h4></div><span className="perf-bench-status">{result?'本轮已求解':bench.mode?'可在性能测试台运行':'参考夹具 · 可导出'}</span></header>
  <p className="perf-bench-analysis">{analysisLabel(bench)} · TEMP {graph.temperatureC??27} °C</p>
  <p><b>测量端口：</b>{bench.observe}</p>
  {bench.note&&<p className="perf-wave-note">{bench.note}</p>}
  <div className="perf-bench-actions button-row">
   <PerformanceCircuit key={bench.id} graph={graph} focus={bench.focus} point={result&&{at:result.at,analysis:graph.analysis,mosOperatingPoints:result.mosOperatingPoints}}/>
   <button disabled={!compiled.netlist} onClick={()=>download('folded-'+bench.id+'.cir',compiled.netlist,'text/plain')}><Download size={14}/>下载本图 SPICE 网表</button>
   {bench.workbench?<button onClick={()=>download('folded-'+bench.id+'-testbench.json',JSON.stringify({format:'signal-lab-testbench',version:1,graph,setup:bench.workbench},null,2),'application/json')}>下载蒙特卡洛测试工程</button>:<button onClick={()=>download('folded-'+bench.id+'.json',JSON.stringify(graph,null,2),'application/json')}>下载工作台原理图</button>}
   {onExperiment&&<button className="primary" onClick={onExperiment}>在交互实验中打开<ArrowRight size={14}/></button>}
  </div>
  <PerformanceSymbolDiagram key={bench.id} graph={graph} focus={bench.focus} noiseSource={bench.noise?.source}/>
  <details className="perf-bench-netlist"><summary>查看外部器件与端口明细</summary><FixtureBranches graph={graph} focus={bench.focus}/></details>
  <details className="perf-bench-netlist" onToggle={e=>setNetlistOpen(e.currentTarget.open)}><summary>查看本图实际 SPICE 网表</summary>{netlistOpen&&<pre className="spice-log">{compiled.netlist||compiled.error}</pre>}</details>
  {result&&<details className="perf-bench-netlist"><summary>查看本轮求解日志</summary><pre className="spice-log">{result.log}</pre></details>}
 </section>;
}
export function PerformanceLoopPanel({bench}:{bench:LoopFixture}){
 const [open,setOpen]=useState(false);
 const netlist=useMemo(()=>{try{return{value:bench.netlist(),error:''};}catch(e){return{value:'',error:(e as Error).message};}},[bench]);
 const cm=bench.injection==='common';
 const id=cm?'VLOOP':'VLOOPD',left=cm?'EAOUT':'DINT',right=cm?'VBN':'DX';
 return <section className="perf-bench-sheet" aria-label="MOS 双环路仿真接线" data-fixture-id={bench.id}>
  <header><div><span className="sch-eyebrow">COURSE 05 / LOOP INJECTION</span><h4>{bench.name}</h4></div><span className="perf-bench-status">本章 MOS 双环路实验</span></header>
  <p>{bench.observe} 串联测试源 DC=0，保留直流返回路径。</p>
  {netlist.value&&<PerformanceLoopSymbolDiagram netlist={netlist.value} loop={bench.injection}/>}
  <div className="perf-loop-route" aria-label="返回路径顺序">{(cm?['OUTP / OUTN','RSP / RSN → SENSE','五管误差级 → EAOUT','VLOOP → VBN','MNSL / MNSR']:['OUTP / OUTN','EVFB：DINT = −V(OUTP,OUTN)','VLOOPD → DX','BVIP / BVIN → VIP / VIN','折叠共源共栅核心']).map((s,i)=><span key={s}>{i>0&&<ArrowRight size={13}/>}{s}</span>)}</div>
  <div className="perf-branches"><Branch device={{...newDevice('V',id,0,0),values:{dc:'0',ac:'1',wave:'DC'}}} active nodes={{p:right,n:left}}/></div>
  {netlist.value&&<pre className="perf-definition">{netlist.value.split('\n').filter(line=>(cm?/^(VLOOP|VCMREF|RLOAD|CEA|RSP|RSN|CS)\s/i:/^(VLOOPD|BVIP|BVIN|EVFB)\s/i).test(line)).join('\n')}</pre>}
  <p className="perf-wave-note">{cm?'RLOAD 与 CEA 接在 EAOUT 侧，VBN 驱动下拉镜像栅端。':'VIP = VICM + DX/2，VIN = VICM − DX/2，差模反馈系数为 1；CMFB 仍闭合。'} 这是双环路实验的夹具；它与电阻闭环阶跃的反馈不同。</p>
  <button disabled={!netlist.value} onClick={()=>download('folded-'+bench.id+'.cir',netlist.value,'text/plain')}>下载双环路 SPICE 网表</button>
  <details className="perf-bench-netlist" onToggle={e=>setOpen(e.currentTarget.open)}><summary>查看含完整 MOS 核心的环路网表</summary>{open&&<pre className="spice-log">{netlist.value||netlist.error}</pre>}</details>
 </section>;
}
