import { useCourseMosContext } from './CourseMosScope';
import { parseEngineering } from '../schematic';
import { CourseMosScope } from './CourseMosScope';
import type { CourseMosBinding } from './CourseMosScope';
import { makePeripheralNetlist } from '../sramPeripheral';
import { useState } from 'react';
import type { MosDevice } from '../opampMos';
import type { SramPeripheralConfig } from '../sramPeripheral';
import { MosSymbol } from './OpampMosSchematic';

export function peripheralDevices(c: SramPeripheralConfig): MosDevice[] {
  const devices: MosDevice[] = [];
  const add = (id: string, type: 'PMOS' | 'NMOS', d: string, g: string, s: string, x: number, y: number, role: string, factor = 1) => devices.push({ id, type, d, g, s, b: type === 'PMOS' ? 'VDD' : 'VSS', x, y, w: c.width * factor, role, detail: `${role}。栅极接 ${g}；漏极 ${d}，源极 ${s}。` });
  if (c.bench === 'precharge') {
    add('MPL', 'PMOS', 'a', c.precharge ? 'en' : 'in1', 'VDD', 250, 180, 'BL 预充');
    add('MPR', 'PMOS', 'b', c.precharge ? 'en' : 'in1', 'VDD', 650, 180, 'BLB 预充');
    add('MEQ', 'PMOS', 'a', 'en', 'b', 450, 340, '位线均衡');
  } else if (c.bench === 'write') {
    ['a', 'b'].forEach((out, i) => {
      const x = i ? 650 : 250, gate = i ? 'in1' : 'in2';
      add('MPEN' + i, 'PMOS', 'p' + i, 'eb', 'VDD', x, 130, '写使能上拉开关', 2);
      add('MPD' + i, 'PMOS', out, gate, 'p' + i, x, 260, '数据上拉', 2);
      add('MND' + i, 'NMOS', out, gate, 'n' + i, x, 430, '数据下拉');
      add('MNEN' + i, 'NMOS', 'n' + i, 'en', 'VSS', x, 560, '写使能下拉开关');
    });
  } else {
    add('MPA', 'PMOS', 'a', 'b', 'VDD', 330, 160, '左再生上拉', 2);
    add('MPB', 'PMOS', 'b', 'a', 'VDD', 620, 160, '右再生上拉', 2);
    add('MNA', 'NMOS', 'a', 'b', 'x', 330, 360, '左再生下拉');
    add('MNB', 'NMOS', 'b', 'a', 'xb', 620, 360, '右再生下拉');
    add('MINA', 'NMOS', 'x', 'in1', 'tail', 330, 490, 'BL 输入；VTH 可加偏差');
    add('MINB', 'NMOS', 'xb', 'in2', 'tail', 620, 490, 'BLB 输入');
    add('MTAIL', 'NMOS', 'tail', 'en', 'VSS', 475, 610, 'SAE 尾开关', 2);
    add('MRSA', 'PMOS', 'a', 'en', 'VDD', 140, 160, '左输出复位', 2);
    add('MRSB', 'PMOS', 'b', 'en', 'VDD', 850, 160, '右输出复位', 2);
  }
  return devices;
}
function SramPeripheralSchematicDrawing({ config: c }: { config: SramPeripheralConfig }) {
  const [selected, setSelected] = useState('');
  const scope=useCourseMosContext();
  const devices = peripheralDevices(c).map(d=>{const native=scope?.devices.get((scope.aliases[d.id]||d.id).toLowerCase());return native?{...d,...native.nodes,w:parseEngineering(native.device.values.w)*1e6,l:parseEngineering(native.device.values.l)*1e6}:d;}), d = devices.find(v => v.id === selected);
  const integrated=!!scope&&scope.devices.size>devices.length;
  const node=(name:string)=>integrated?({a:c.bench==='sense'?'sa':'bl',b:c.bench==='sense'?'sab':'blb',x:'sx',xb:'sxb'}[name]||name):name;
  const names = { precharge: '三管预充与均衡', write: '双侧 CMOS 三态写驱动', sense: '九管时钟锁存感测器' };
  const gateLabel = (g: string) => ({ en: c.bench === 'precharge' ? 'PREb' : c.bench === 'sense' ? 'SAE' : 'WE', eb: 'WEb', in1: c.bench === 'precharge' ? 'in1 = VDD' : c.bench === 'sense' ? 'BLin' : 'D', in2: c.bench === 'sense' ? 'BLBin' : 'DB' }[g] ?? g);
  return <><div className="mos-canvas-scroll sram-peripheral-canvas" role="region" aria-label="SRAM 辅助电路画布" tabIndex={0}><svg className="mos-schematic" viewBox="0 0 950 700" role="group" aria-label={names[c.bench] + ' MOS 原理图'}><title>{names[c.bench]}</title><desc>器件名称及端子与本实验网表一致。同名网络相连接；PMOS 体端为 VDD，NMOS 体端为 VSS。显式负载电容见网表。</desc>
    <g className="mos-lines">
      <path className="supply" d="M100 60H860"/>
      {c.bench === 'precharge' ? <><path d="M250 60V150M650 60V150M250 210V560M650 210V560M450 310V280H650M450 370V400H250"/><path d="M238 560H262M238 570H262M250 570V620M638 560H662M638 570H662M650 570V620"/><path className="supply" d="M200 620H700"/></> : c.bench === 'write' ? <><path d="M250 60V100M650 60V100M250 160V230M650 160V230M250 290V400M650 290V400M250 460V530M650 460V530M250 590V640M650 590V640"/><path className="supply" d="M200 640H700"/></> : <><path d="M140 60V130M330 60V130M620 60V130M850 60V130M140 190V270H330M850 190V270H620M330 190V330M620 190V330M330 390V460M620 390V460M330 520V550H620V520M475 550V580M475 640V670"/><path className="supply" d="M425 670H525"/></>}
      {devices.map(m => <path key={m.id} d={`M${m.x - 95} ${m.y}H${m.x - 40}`}/>)}
    </g>
    {devices.map(m => <g key={m.id}><MosSymbol device={m} selected={selected === m.id} onSelect={() => setSelected(m.id)}/><text className="mos-bias" x={m.x - 100} y={m.y - 4} textAnchor="end">{gateLabel(m.g)}</text></g>)}
    <text className="mos-supply" x="475" y="42" textAnchor="middle">VDD · {c.vdd.toFixed(2)} V</text>
    {c.bench === 'sense' ? <><text className="mos-net-label" x="350" y="265">{node('a')} · SA</text><text className="mos-net-label" x="640" y="265">{node('b')} · SAB</text><text className="mos-small" x="340" y="424">{node('x')}</text><text className="mos-small" x="630" y="424">{node('xb')}</text><text className="mos-small" x="480" y="542">tail</text><text className="mos-supply" x="545" y="674">VSS = 0 V</text><text className="mos-small" x="70" y="690">同名网络连接；{node('a')} / {node('b')} 交叉接到再生管栅极。输出与内部节点的电容见网表。</text></> : <><text className="mos-net-label" x="270" y={c.bench === 'write' ? 345 : 500}>a · BL</text><text className="mos-net-label" x="670" y={c.bench === 'write' ? 345 : 500}>b · BLB</text><text className="mos-supply" x="475" y={c.bench === 'write' ? 660 : 645} textAnchor="middle">VSS = 0 V</text><text className="mos-small" x="475" y="685" textAnchor="middle">每根输出负载 {c.load} fF · 体端与尺寸见下表</text></>}
    {(c.bench === 'sense' ? [[330, 270], [620, 270], [475, 550]] : c.bench === 'precharge' ? [[250, 400], [650, 280]] : [[250, 345], [650, 345]]).map(([x, y]) => <circle key={x + ':' + y} className="mos-junction" cx={x} cy={y} r="3.5"/>)}
  </svg></div><div className="mos-explanation" aria-live="polite">{d ? <><strong>{scope?.aliases[d.id]||d.id} · {d.role}</strong><p>漏端 {d.d}，栅极 {d.g}，源端 {d.s}，体端 {d.b}；W/L={Number(d.w.toPrecision(4))} / {d.l??1} μm。</p></> : <><strong>{names[c.bench]} · {devices.length} MOS</strong><p>点击器件核对尺寸与工作点。{integrated?'本图属于联合列，BL/BLB 与存储单元直接相连；器件名和端子按联合网表标注。':'本图为独立测试平台，负载与激励由本实验规定。'}</p></>}</div>
  <details><summary>辅助电路完整端子与尺寸</summary><div className="table-scroll"><table aria-label="辅助 MOS 端子"><thead><tr>{['MOS', 'D', 'G', 'S', 'B', 'W/L · μm/μm'].map(v => <th key={v}>{v}</th>)}</tr></thead><tbody>{devices.map(m => <tr key={m.id}><td>{scope?.aliases[m.id]||m.id}</td><td>{m.d}</td><td>{m.g}</td><td>{m.s}</td><td>{m.b}</td><td>{m.w} / {m.l??1}</td></tr>)}</tbody></table></div></details></>;
}

export function SramPeripheralSchematic(props:Parameters<typeof SramPeripheralSchematicDrawing>[0]&{inspection?:CourseMosBinding}){const content=<SramPeripheralSchematicDrawing {...props}/>;try{return <CourseMosScope {...(props.inspection??{endpoint:'/api/sram-peripheral' as const,payload:{config:props.config},netlist:makePeripheralNetlist(props.config)})}>{content}</CourseMosScope>;}catch{return content;}}
