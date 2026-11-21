import { useSessionState } from '../useSessionState';
import { ExplorationDock } from './ExplorationDock';
import { lazy, Suspense, useMemo, useState } from 'react';
import { Download, Maximize2, X } from 'lucide-react';
import type { Params } from '../models';
import type { SpiceConnection } from '../spiceConnection';
import { sramDisplayRows, sramModel } from '../sram';
import { sramLesson } from '../sramContent';
import { download } from '../storage';
import { Plot } from './Plot';
import { SignalLegend, sramSignalColors } from './SignalLegend';
import type { Series } from './Plot';
import { SramSchematic, sramDevices } from './SramSchematic';
import { SramSpice } from './SramSpice';
import { SramArray } from './SramArray';
import { SramGuide, SramWaveGuide } from './SramGuide';
import { SramPeripheralLab } from './SramPeripheralLab';
import { DeepLessonLab } from './DeepLessonLab';
import { CircuitViewer } from './CircuitViewer';
import { SramSnm } from './SramSnm';
import { SramColumnLab } from './SramColumnLab';
import { RetainedDetails } from './RetainedDetails';
const SramVariationLab = lazy(() => import('./SramVariationLab'));

const operations = ['保持', '读', '写'];
type SramLabProps={params:Params;setParam:(key:string,value:number)=>void;onParams:(p:Params)=>void;compare:Params|null;clearCompare:()=>void;connection:SpiceConnection};
export function SramLab({page,...props}:SramLabProps&{page:string}){
  const {params,connection,onParams}=props;
  if(page==='core')return <SramCell {...props}/>;
  let experiment;
  switch(page){
    case 'operations': experiment=<SramOperations/>;break;
    case 'method': experiment=<SramGuide onParams={onParams}/>;break;
    case 'array': experiment=<SramArray/>;break;
    case 'scan': experiment=<DeepLessonLab lesson="sram" params={params} onParams={onParams}/>;break;
    case 'spice': experiment=<SramCellSpice params={params} connection={connection} setParam={props.setParam}/>;break;
    case 'variation': experiment=<Suspense fallback={<p>正在加载 SRAM PVT 与失配仿真…</p>}><SramVariationLab params={params} connection={connection}/></Suspense>;break;
    case 'peripherals': experiment=<SramPeripheralLab connection={connection}/>;break;
    case 'snm': experiment=<SramSnm params={params}/>;break;
    case 'column': experiment=<SramColumnLab connection={connection}/>;break;
  }
  return <div className="lab-column sram-lab">{experiment}</div>;
}
function SramCellSpice({params,connection,setParam}:Pick<SramLabProps,'params'|'connection'|'setParam'>){
  const model=useMemo(()=>sramModel(params),[params]);
  const [selected,setSelected]=useSessionState('sram-spice-device','');
  return <>
   <section className="panel sram-test-setup"><h3>单元操作与初值</h3><SramOperationControls p={params} setParam={setParam}/>
    <RetainedDetails stateKey="sram-spice-circuit"><summary>查看 6T SRAM 管级电路</summary>{open=>open&&<SramSchematic params={params} selected={selected} onSelect={setSelected}/>}</RetainedDetails>
   </section>
   <SramSpice params={params} connection={connection} browserRows={sramDisplayRows(model.current.rows)} browserVtc={{hold:model.holdVtc,read:model.readVtc}}/>
  </>;
}
function SramCell({params:p,setParam,compare,clearCompare}:SramLabProps) {
  const m = useMemo(() => sramModel(p), [p]), prior = useMemo(() => compare ? sramModel(compare) : null, [compare]);
  const [selected, setSelected] = useSessionState("SramLab:SramLab:selected", ''), [view, setView] = useSessionState("SramLab:SramLab:view", 0), [expanded, setExpanded] = useState(false);
  const [signal,setSignal]=useSessionState('sram-core-signal','');
  const devices = sramDevices(p), device = devices.find(d => d.id === selected), rows = sramDisplayRows(m.current.rows);
  const ns = (v: number | null) => v === null ? '未达到' : v.toFixed(3) + ' ns';
  let series: Series[];
  if (view === 2) {
    series = [{ label: '保持 VTC', color: 'var(--trace-primary)', points: m.holdVtc }, { label: '保持 VTC · 镜像', color: 'var(--trace-primary)', dashed: true, points: m.holdVtc.map(v => ({ x: v.y, y: v.x })) },
      { label: '读偏置 VTC', color: 'var(--trace-secondary)', points: m.readVtc }, { label: '读偏置 VTC · 镜像', color: 'var(--trace-secondary)', dashed: true, points: m.readVtc.map(v => ({ x: v.y, y: v.x })) }];
  } else if (view === 1) {
    series = [{ label: 'BL − BLB', color: 'var(--trace-primary)', points: rows.map(r => ({ x: r[0], y: (r[3] - r[4]) * 1000 })) },
      ...[1, -1].map(sign => ({ label: sign > 0 ? '+ΔVsense' : '−ΔVsense', color: 'var(--trace-reference)', dashed: true, points: [{ x: 0, y: sign * p.sense }, { x: rows.at(-1)![0], y: sign * p.sense }] }))];
  } else {
    series = [['Q', 1, 'var(--trace-primary)'], ['QB', 2, 'var(--trace-secondary)'], ['BL', 3, 'var(--trace-blue)'], ['BLB', 4, 'var(--trace-violet)'], ['WL', 5, 'var(--trace-reference)']].map(([label, column, color]) => ({ label: String(label), color: sramSignalColors[String(label)] || String(color), dashed: column === 5, points: rows.map(r => ({ x: r[0], y: r[Number(column)] })) }));
  }
  if (prior && view !== 2) series.push({ label: `已存对照 · ${operations[compare!.mode]} · ${view === 0 ? 'Q' : 'BL−BLB'}`, color: 'var(--trace-reference)', dashed: true, points: sramDisplayRows(prior.current.rows).map(r => ({ x: r[0], y: view === 0 ? r[1] : (r[3] - r[4]) * 1000 })) });
  function csv() {
    const data = view === 2 ? ['Vin_V,Vhold_V,Vread_V', ...m.holdVtc.map((r, i) => [r.x, r.y, m.readVtc[i].y].join(','))] : ['time_ns,Q_V,QB_V,BL_V,BLB_V,WL_V,PRE_V', ...rows.map(r => r.join(','))];
    download(view === 2 ? 'sram-vtc.csv' : 'sram-waveform.csv', data.join('\n'), 'text/csv;charset=utf-8');
  }
  return <div className="lab-column sram-lab">
    <section className="panel circuit-panel"><div className="panel-title"><h2>6T SRAM · 单元电路</h2><span className="region">MOS 拓扑 / 数值模型</span></div>
      <SramOperationControls p={p} setParam={setParam}/>
      <div className="mos-toolbar"><span>点击 MOS 查看 D/G/S/B · 字线有效期间示意 · 窄屏横向滚动</span><button onClick={() => setExpanded(true)}><Maximize2 size={14}/>放大 SRAM 电路</button></div>
      <SramSchematic params={p} selected={selected} onSelect={setSelected} highlight={signal} onHighlight={setSignal}/>
      <div className="mos-explanation" aria-live="polite">{device ? <><strong>{device.id} · {device.type} · {device.role}</strong><p>{device.detail}</p><p className="mono">D：{device.d} · G：{device.g} · S：{device.s} · B：{device.b} · W/L：{device.w.toFixed(1)} / 1 μm</p></> : <><strong>交叉耦合存 1 bit；访问管共用 WL</strong><p>上拉 PMOS、下拉 NMOS、访问 NMOS 各两只。存储节点 Q / QB 各接 10 fF，BL / BLB 各接 {p.cbl} fF；电容与外围驱动未在这张核心六管图中展开。</p></>}</div>
      <details className="mos-terminal-table"><summary>核对六管端子和参考尺寸</summary><div className="table-scroll"><table aria-label="SRAM 六管端子"><thead><tr>{['MOS', '类型', 'D', 'G', 'S', 'B', 'W/L · μm/μm'].map(t => <th key={t}>{t}</th>)}</tr></thead><tbody>{devices.map(d => <tr key={d.id}><td>{d.id}</td><td>{d.type}</td><td>{d.d}</td><td>{d.g}</td><td>{d.s}</td><td>{d.b}</td><td>{d.w.toFixed(1)} / 1</td></tr>)}</tbody></table></div></details>
      <div className="metrics"><div><span>读低节点峰值</span><strong>{(m.read.measurement.lowRise * 1000).toFixed(1)} mV</strong></div><div><span>读差分到达 {p.sense} mV</span><strong>{ns(m.read.measurement.readDelay)}</strong></div><div><span>反向写入翻转时间</span><strong>{p.initial === p.data ? '保持原值' : m.write.measurement.writeSucceeded ? m.write.measurement.writeDelay === null ? '窗口内未确认' : ns(m.write.measurement.writeDelay) : '写入失败'}</strong></div><div><span>当前{operations[p.mode]}操作的最终 Q</span><strong>{m.current.measurement.finalBit ?? '未恢复'}</strong></div></div>
    </section>
    <section className="panel chart-panel sram-waveforms" id="sram-waves" data-main-observation tabIndex={-1} aria-label="SRAM 波形与稳定性"><ExplorationDock/><div className="plot-tabs" role="group" aria-label="SRAM 测量视图">{['节点与位线', '位线差分', '保持 / 读蝴蝶图'].map((title, i) => <button key={title} aria-pressed={view === i} className={view === i ? 'active' : ''} onClick={() => setView(i)}>{title}</button>)}</div>
      <SignalLegend series={series} highlight={view===0?signal:''} onHighlight={setSignal}/>{view===0&&<p className="signal-link-note">点击图例或电路节点，对照同色网络与波形；再次点击恢复全部。</p>}
      <div className={view === 2 ? 'sram-butterfly' : ''}><Plot title={view === 2 ? 'SRAM 保持与读偏置蝴蝶曲线' : 'SRAM ' + operations[p.mode] + '波形'} series={series} xLabel={view === 2 ? '输入 / 节点电压 · V' : '时间 / ns'} yLabel={view === 1 ? 'BL − BLB / mV' : '电压 / V'} xDomain={view === 2 ? [0, p.vdd] : [0, rows.at(-1)![0]]} yDomain={view === 2 ? [0, p.vdd] : view === 0 ? [0, p.vdd * 1.05] : undefined} square={view === 2} highlightedLabel={view===0?signal:undefined}/></div>
      <p className="plot-note">{view === 2 ? '青色：WL=0 的保持 VTC；琥珀色：WL=BL=BLB=VDD 的读偏置 VTC。虚线交换横纵坐标；横纵电压尺度相等。此处没有自动提取 SNM，不能把图中叶瓣高度直接读成 SNM。' : '0～0.8 ns 预充；读/写 WL 在 1 ns 开始上升，边沿 20 ps，1.01 ns 为计时基准。写位线在 0.9 ns 就绪。指标来自完整 1 ps RK4 积分，曲线为抽样副本。保持/读不执行写操作。'}</p>
      {compare && <div className="compare-label">{view === 2 ? '蝴蝶图展示当前保持与读偏置，不叠加历史参数。' : '灰色虚线对应已保存的操作与参数。'}<button onClick={clearCompare} aria-label="移除 SRAM 对照"><X size={13}/></button></div>}
      <div className="chart-footer"><span>CR = WPD/WPG：{m.cr.toFixed(2)} · βPG/βPU：{m.betaRatio.toFixed(2)}</span><button className="text-button" onClick={csv}><Download size={13}/>CSV</button></div>
      <p className="notice">保持翻转点 VM={m.trip.toFixed(3)} V；固定高位线的读低节点 DC 值={m.readLow.toFixed(3)} V。两者之差不是 SNM。初始读电流近似给出 tBL≈{m.estimatedReadNs.toFixed(3)} ns，完整动态门限到达时间见本页单元电路读数；均未包含译码、感测和输出延迟。</p>
      <SramWaveGuide params={p} rows={m.current.rows}/>
    </section>
    {expanded && <CircuitViewer title="6T SRAM 管级图预览" onClose={() => setExpanded(false)} caption={<>{device && <div className="mos-explanation"><strong>{device.id} · {device.role}</strong><p>{device.detail}</p><p>D：{device.d} · G：{device.g} · S：{device.s} · B：{device.b}</p></div>}<p className="muted">L=1 μm；PMOS 体端接 VDD，NMOS 体端接 VSS。核心图未展开电容、预充、写驱动与感测器。</p></>}><SramSchematic params={p} selected={selected} onSelect={setSelected} highlight={signal} onHighlight={setSignal}/></CircuitViewer>}
  </div>;
}

function SramOperations(){return <section className="panel unit-table-panel sram-primer"><h2>存储机制与读写路径</h2><div className="table-scroll"><table aria-label="存储器机制比较"><thead><tr><th>类型</th><th>保存机制</th><th>刷新 / 掉电</th><th>本课程关联</th></tr></thead><tbody><tr><td>SRAM</td><td>双稳态反馈；典型 6T</td><td>供电时无需刷新；易失</td><td>采集缓存、FIFO、片上缓存</td></tr><tr><td>DRAM</td><td>典型 1T1C 电荷存储</td><td>需刷新；易失</td><td>更大容量主存，外围与保持机制不同</td></tr><tr><td>Flash</td><td>非易失器件状态</td><td>断电保持；写擦受约束</td><td>固件与长期数据保存</td></tr></tbody></table></div>
      <div className="table-scroll"><table aria-label="SRAM 操作时序"><thead><tr><th>阶段</th><th>WL</th><th>位线 / 外围</th><th>检查重点</th></tr></thead><tbody><tr><td>保持</td><td>低</td><td>单元与位线隔离</td><td>双稳态、保持 SNM、真实漏电</td></tr><tr><td>读</td><td>预充关闭后有效</td><td>预充/均衡 → 差分形成 → SAE</td><td>低节点扰动、位线门限、读后保持</td></tr><tr><td>写</td><td>互补数据就绪后有效</td><td>写驱动战胜单元 → 反馈翻转</td><td>写能力、脉宽、关闭 WL 后保持</td></tr></tbody></table></div>
      <h3>操作任务</h3><ol>{sramLesson.tasks.map(task => <li key={task}>{task}</li>)}</ol><p className="notice">{sramLesson.assumptions}</p>
    </section>;}

function SramOperationControls({p,setParam}:{p:Params;setParam:SramLabProps['setParam']}){return <div className="sram-state-controls"><div role="group" aria-label="SRAM 操作模式">{operations.map((op, mode) => <button key={op} className={p.mode === mode ? 'active' : ''} aria-pressed={p.mode === mode} onClick={() => setParam('mode', mode)}>{op}</button>)}</div>
        <div role="group" aria-label="初始存储位"><span>初始 Q</span>{[0, 1].map(v => <button key={v} aria-pressed={p.initial === v} className={p.initial === v ? 'active' : ''} onClick={() => setParam('initial', v)}>{v}</button>)}</div>
        <div role="group" aria-label="目标写入位"><span>写入 Q</span>{[0, 1].map(v => <button key={v} aria-pressed={p.data === v} className={p.data === v ? 'active' : ''} onClick={() => setParam('data', v)}>{v}</button>)}</div></div>;}
