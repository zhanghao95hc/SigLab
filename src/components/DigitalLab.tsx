import { useSessionState } from '../useSessionState';
import { ExplorationDock } from './ExplorationDock';
import { LessonMotion } from './LessonMotion';
import { useMemo,useState } from 'react';
import type { Params } from '../models';
import type { SpiceConnection } from '../spiceConnection';
import { digitalModel,gateNames,logicValue,sarControlTrace } from '../digital';
import { digitalDefaults } from '../digitalSchema';
import { digitalLesson } from '../digitalContent';
import { DigitalSchematic } from './DigitalSchematic';
import { DigitalSpice } from './DigitalSpice';
import { DeepLessonLab } from './DeepLessonLab';
import { Plot } from './Plot';
import { NumericParameter } from './NumericParameter';
import type { Series } from './Plot';
import '../digital.css';
function TimingDiagram({p}:{p:Params}) {
  const latest=.15+p.logic,earliest=.06+p.minlogic,setup=p.clock+p.skew-.12-.05,hold=p.skew+.08+.05;
  const low=Math.min(-.25,p.skew-.2),high=Math.max(p.clock+p.skew+.4,latest+.4),x=(t:number)=>100+(t-low)/(high-low)*780;
  const markers:[number,string,string][]=[[0,'发射沿','var(--trace-reference)'],[p.clock+p.skew,'下一捕获沿','var(--trace-blue)'],[setup,'setup 截止','var(--trace-secondary)'],[hold,'hold 截止','var(--trace-secondary)']];
  return <div className="digital-timing-scroll" role="region" aria-label="寄存器路径时序图" tabIndex={0}><svg viewBox="0 0 950 310" role="img" aria-label="数据最早最晚到达与 setup hold 截止线">
    <text x="20" y="35">时间 / ns · 发射时钟为 0</text><line x1="100" x2="900" y1="270" y2="270" stroke="var(--line)"/>
    {markers.map(([t,label,color],i)=><g key={label}><line x1={x(t)} x2={x(t)} y1={55+i*15} y2="270" stroke={color} strokeDasharray="5 5"/><text x={x(t)} y={55+i*15} fill={color} textAnchor="middle">{label} {t.toFixed(2)}</text></g>)}
    <text x="20" y="170">最早到达</text><path d={`M100 180H${x(earliest)}V150H900`} fill="none" stroke="var(--trace-primary)" strokeWidth="2"/><text x={x(earliest)+8} y="145">{earliest.toFixed(2)} ns</text>
    <text x="20" y="235">最晚到达</text><path d={`M100 245H${x(latest)}V215H900`} fill="none" stroke="var(--trace-secondary)" strokeWidth="2"/><text x={x(latest)+8} y="210">{latest.toFixed(2)} ns</text>
  </svg></div>;
}
function SarController(){
  const [vin,setVin]=useSessionState("DigitalLab:SarController:vin", .63),[cycle,setCycle]=useSessionState("DigitalLab:SarController:cycle", 0),trace=useMemo(()=>sarControlTrace(vin),[vin]),r=trace[cycle],bits=(n:number)=>n.toString(2).padStart(8,'0');
  const waves:Series[]=[['SAMPLE','sample'],['DONE','done'],['WE','we']].map(([label,key],i)=>({label,color:['var(--trace-blue)','var(--trace-secondary)','var(--trace-primary)'][i],points:trace.slice(0,cycle+1).flatMap((r,j)=>[{x:j,y:r[key as 'sample']},{x:j+.999,y:r[key as 'sample']}])}));
  return <section className="panel digital-panel" id="digital-controller" tabIndex={-1} aria-label="SAR 数字控制实验"><h2>SAR 控制器 · 每一拍到底做什么</h2><p>8 位、1 V 参考；固定每位各用一拍 SETTLE 和 COMPARE。理想比较器判断 Vin ≥ trial/256，结果写入教学缓存接口。周期编号只表示顺序，未与右侧时钟或模拟建立时间联动。</p>
    <label className="digital-vin">转换输入 / V<NumericParameter label="控制器输入电压" value={vin} min={0} max={.999} step={.001} onValue={v=>{setVin(v);setCycle(0);}}/></label>
    <div className="button-row"><button className="primary" disabled={cycle===trace.length-1} onClick={()=>setCycle(c=>c+1)}>下一控制拍</button><button onClick={()=>setCycle(trace.length-1)}>完成本次转换</button><button onClick={()=>setCycle(0)}>复位控制器</button></div>
    <output className="digital-controller-state" aria-label="控制器状态">拍 {cycle} · {r.state} · 位 {r.bit===null?'—':r.bit} · CMP={r.cmp===null?'未采样':r.cmp}<br/>试探码 {bits(r.trial)} · 结果寄存器 {bits(r.code)} ({r.code})<br/>SAMPLE={r.sample} · DONE={r.done} · WE={r.we} · 缓存{r.we?'写入 '+r.code:'本次尚未写入'}</output><p role="status">{r.explanation}</p>
    <div className="legend">{waves.map(s=><span key={s.label}><i style={{borderColor:s.color}}/>{s.label}</span>)}</div><Plot series={waves} title="SAR 数字控制波形" xLabel="控制拍" yLabel="逻辑值" xDomain={[0,20]} yDomain={[-.1,1.2]}/>
    <details><summary>展开全部状态与寄存器记录</summary><div className="table-scroll"><table><thead><tr>{['拍','状态','位','试探码','CMP','结果码','DONE','WE'].map(s=><th key={s}>{s}</th>)}</tr></thead><tbody>{trace.map((r,i)=><tr key={i} className={i===cycle?'current-row':''}><td>{i}</td><td>{r.state}</td><td>{r.bit??'—'}</td><td>{bits(r.trial)}</td><td>{r.cmp??'—'}</td><td>{r.code}</td><td>{r.done}</td><td>{r.we}</td></tr>)}</tbody></table></div></details>
    <p className="notice">这是确定性功能模型：固定 ready=1，只示范一次写脉冲，没有实际修改 SRAM 章节的阵列。比较器亚稳态、DAC 建立、跨时钟域和存储器访问时间需另行验证。</p>
  </section>;
}
type DigitalLabProps={params:Params;setParam:(key:string,value:number)=>void;onParams:(p:Params)=>void;compare:Params|null;clearCompare:()=>void;connection:SpiceConnection};
export function DigitalLab({page,...props}:DigitalLabProps&{page:string}){
  const {params,connection,onParams}=props;
  let experiment;
  switch(page){
    case 'core': experiment=<DigitalCore {...props}/>;break;
    case 'timing': experiment=<DigitalTiming p={params}/>;break;
    case 'controller': experiment=<SarController/>;break;
    case 'spice': experiment=<DigitalSpice params={params} connection={connection} setGate={gate=>props.setParam('gate',gate)}/>;break;
    case 'method': experiment=<DigitalMethod/>;break;
    case 'scan': experiment=<DeepLessonLab lesson="digital" params={params} onParams={onParams}/>;break;
  }
  return <div className="digital-lab">{experiment}</div>;
}
function DigitalCore({params:p,setParam,onParams,compare,clearCompare}:DigitalLabProps) {
  const m=digitalModel(p),ref=compare?digitalModel(compare):null;
  const response=(cfg:Params)=>{const v=digitalModel(cfg);return Array.from({length:601},(_,i)=>{const t=i/60;return {x:t,y:t<1?cfg.vdd:t<4?cfg.vdd*Math.exp(-(t-1)/v.tauFall):cfg.vdd-(cfg.vdd-cfg.vdd*Math.exp(-3/v.tauFall))*Math.exp(-(t-4)/v.tauRise)};});};
  const series:Series[]=[{label:'理想阶跃 A',color:'var(--trace-blue)',points:[{x:0,y:0},{x:1,y:0},{x:1,y:p.vdd},{x:4,y:p.vdd},{x:4,y:0},{x:10,y:0}]},{label:'当前 RC 输出',color:'var(--trace-primary)',points:response(p)},...(compare?[{label:'保存的 RC 输出',color:'var(--trace-secondary)',dashed:true,points:response(compare)}]:[])];
  const presets=[['默认起点',{}],['重负载',{load:300}],['setup 违例',{logic:3}],['hold 违例',{skew:.2}]] as [string,Params][];
  return <>
    <section className="panel digital-panel"><h2>从逻辑门进入晶体管</h2><p>先检查静态逻辑，再对照动态估算与真实 SPICE。保存对照会记录右侧全部参数与当前门型、A/B 状态。</p>
      <div className="plot-tabs" role="group" aria-label="CMOS 门型">{gateNames.map((name,i)=><button key={name} className={p.gate===i?'active':''} aria-pressed={p.gate===i} onClick={()=>setParam('gate',i)}>{name}</button>)}</div>
      <div className="button-row">{['a','b'].map(k=><button key={k} disabled={k==='b'&&p.gate===0} aria-label={'切换逻辑输入 '+k.toUpperCase()} aria-pressed={p[k]===1} onClick={()=>setParam(k,1-p[k])}>{k.toUpperCase()} = {p[k]}</button>)}<strong className="mono">Y = {m.output}</strong></div>
      <DigitalSchematic params={p}/><div className="digital-truth"><h3>真值表 · 点击一行载入输入</h3><div className="button-row">{(p.gate===0?[[0,0],[1,0]]:[[0,0],[0,1],[1,0],[1,1]]).map(([a,b])=><button key={a+','+b} aria-pressed={p.a===a&&(p.gate===0||p.b===b)} onClick={()=>onParams({...p,a,b})}>{p.gate===0?`A=${a}`:`A=${a} B=${b}`} → Y={logicValue(p.gate,a,b)}</button>)}</div></div>
      <div className="metrics digital-metrics"><div><span>阶跃 tPHL / tPLH</span><strong>{m.phl.toFixed(3)} / {m.plh.toFixed(3)}</strong><small>ns · 等效 RC</small></div><div><span>外接 CL 动态功耗</span><strong>{m.powerUw.toFixed(2)}</strong><small>μW · α₀→₁={p.activity}</small></div><div><span>单次完整充电供能</span><strong>{m.energyPj.toFixed(3)}</strong><small>pJ · CVDD²</small></div></div>
      <p className="plot-note">Rn≈1/[Kn·Wn·(VDD−VTH)]，Rp 同理。NAND 下拉、NOR 上拉按两倍电阻估算。反相器平方律 VM≈{m.vm.toFixed(3)} V（该 VM 不用于 NAND/NOR）。</p>
      <LessonMotion lesson="digital" params={p}/>
    </section>
    <section className="panel digital-panel" data-main-observation tabIndex={-1}><ExplorationDock/><div className="panel-title"><h2>延迟与功耗 · 快速估算</h2>{ref&&<button onClick={clearCompare}>清除数字对照</button>}</div><div className="legend">{series.map(s=><span key={s.label}><i style={{borderColor:s.color,borderTopStyle:s.dashed?'dashed':'solid'}}/>{s.label}</span>)}</div><Plot series={series} title="数字门阶跃 RC 估算" xLabel="时间 / ns" yLabel="电压 / V" yDomain={[0,Math.max(p.vdd,compare?.vdd??0)*1.05]}/>
      <p className="notice">本图输入为理想阶跃，只用于 RC 估算；NAND 固定 B=1、NOR 固定 B=0。SPICE 使用相同的固定 B 和右侧有限边沿。两图均固定激励时刻；右侧 α 与 T 只计算平均 CL 功耗和寄存器预算，不改变门级脉冲序列。尺寸增大时未自动增加寄生。</p>
      <div className="button-row">{presets.map(([name,patch])=><button key={name} onClick={()=>onParams({...digitalDefaults,...patch})}>{name}</button>)}</div>
    </section>
  </>;
}
function DigitalTiming({p}:{p:Params}){
 const m=digitalModel(p);
 return <section className="panel digital-panel" id="digital-timing" tabIndex={-1}><ExplorationDock/><h2>寄存器路径 · setup 与 hold</h2><p>发射 DFF → 组合逻辑 → 捕获 DFF。s=捕获−发射时钟到达时间；正偏斜使 setup 更宽松、hold 更严格。右侧最大/最小路径延迟独立于「CMOS 逻辑与延迟」中的单门估算。</p>
      <TimingDiagram p={p}/><div className="metrics digital-metrics"><div><span>setup 裕量</span><strong className={m.setup<0?'error-message':'success'}>{m.setup.toFixed(3)} ns</strong></div><div><span>hold 裕量</span><strong className={m.hold<0?'error-message':'success'}>{m.hold.toFixed(3)} ns</strong></div><div><span>当前 / setup 限制频率</span><strong>{m.frequency.toFixed(0)} / {m.fmax===null?'无约束':m.fmax.toFixed(0)}</strong><small>MHz · 还须 hold 非负</small></div></div>
      <p role="status" className={m.setup<0||m.hold<0?'notice':'success-line'}>{m.setup<0?'setup 违例；':''}{m.hold<0?'hold 违例；降低频率不能修复。':''}{m.setup>=0&&m.hold>=0?'两项时序预算通过。':''}</p><p className="plot-note">固定 tCQmax/min=0.15/0.06 ns、setup/hold=0.12/0.08 ns，每项不确定度 0.05 ns。图中是最早/最晚到达边界，不是触发器晶体管波形，也不预测违例后的错误码。</p>
    </section>;
}
function DigitalMethod(){return <section className="panel digital-panel" id="digital-method" tabIndex={-1}><h2>仿真方法 · 功能、时序、器件分层检查</h2><ol><li>功能：遍历门输入，确认无冲突；控制器应只有八次 COMPARE，WE 只在 STORE 为 1。</li><li>DC：扫描 A，NAND 固定 B=1、NOR 固定 B=0；检查两端电平与中间增益。其他 B 值会屏蔽 A，不能拿来提取传播延迟。</li><li>瞬态：指定输入边沿、输出负载和初始工作点。以 50% 定义 tPHL/tPLH，以 10%～90% 定义边沿；门限未达时保留“未确认”。</li><li>功耗：画 VDD 电流，检查转换峰值；对规定窗口积分，说明是否包含初始化、输入源与内部节点。</li><li>数值：减半最大步长，对比完整输出向量；必要时继续收紧容差。本版只比较 2/1 ps 的 Y，不把电流收敛当作已验证。</li><li>工程：扫描 PVT、负载、输入斜率及输入顺序；表征实际标准单元，检查 STA、CDC、复位与后仿真。此处尚未执行这些签核流程。</li></ol>
      <details><summary>本章学习任务</summary><ol>{digitalLesson.tasks.map(t=><li key={t}>{t}</li>)}</ol></details>
    </section>;}
