import { CourseMosScope } from './CourseMosScope';
import type { CourseMosBinding } from './CourseMosScope';
import { makeSramNetlist } from '../sramNetlist';
import type { Params } from '../models';
import type { MosDevice } from '../opampMos';
import { MosSymbol } from './OpampMosSchematic';
import { sramSignalColors } from './SignalLegend';

export function sramDevices(p: Params): MosDevice[] {
  const inverter = (side: 'Q' | 'B', x: number): MosDevice[] => {
    const node = side === 'Q' ? 'Q' : 'QB', input = side === 'Q' ? 'QB' : 'Q';
    return [
      { id: 'MP' + side, type: 'PMOS', d: node, g: input, s: 'VDD', b: 'VDD', w: p.pu, role: `${node} 上拉`, detail: `与同侧 NMOS 组成 CMOS 反相器，栅极接对侧 ${input}。写入低电平时，访问管需要战胜这只上拉管。`, x, y: 180 },
      { id: 'MN' + side, type: 'NMOS', d: node, g: input, s: 'VSS', b: 'VSS', w: p.pd, role: `${node} 下拉`, detail: `存储低电平时将 ${node} 拉向 VSS；读过程中与访问管一起形成位线放电路径。增强它通常有助于减小读扰动。`, x, y: 420 },
    ];
  };
  return [...inverter('Q', 350), ...inverter('B', 650),
    { id: 'MAL', type: 'NMOS', d: 'BL', g: 'WL', s: 'Q', b: 'VSS', w: p.pg, role: '左访问管', detail: 'WL 高时连接 BL 与 Q，读和写共用这一条通路。源漏的电气角色随端电压改变；NMOS 体端固定接 VSS。', x: 170, y: 300 },
    { id: 'MAR', type: 'NMOS', d: 'BLB', g: 'WL', s: 'QB', b: 'VSS', w: p.pg, role: '右访问管', detail: 'WL 高时连接 BLB 与 QB。BL 与 BLB 是同一个存储位的差分访问线，两个访问管共用一根字线。', x: 830, y: 300 },
  ];
}
function SramSchematicDrawing({ params: p, selected, onSelect, wordlineHigh, nodeValues, highlight='', onHighlight }: { params: Params; selected: string; onSelect: (id: string) => void; wordlineHigh?: boolean; nodeValues?: { q: number; qb: number; bl: number; blb: number; wl: number };highlight?:string;onHighlight?:(label:string)=>void }) {
  const netClass=(name:string)=>`sram-signal ${highlight===name?'signal-selected':''}`;
  const label=(name:string,x:number,y:number,anchor:'start'|'middle'='start')=><g className={netClass(name)} data-signal={name} role={onHighlight?'button':undefined} tabIndex={onHighlight?0:undefined} aria-label={onHighlight?`高亮电路节点 ${name}`:undefined} aria-pressed={onHighlight?highlight===name:undefined} onClick={onHighlight?()=>onHighlight(highlight===name?'':name):undefined} onKeyDown={e=>{if(onHighlight&&(e.key==='Enter'||e.key===' ')){e.preventDefault();onHighlight(highlight===name?'':name);}}}><rect x={x-(anchor==='middle'?name.length*6+8:8)} y={y-24} width={Math.max(40,name.length*12+16)} height="36" fill="transparent" stroke="none"/><text className="mos-net-label" style={{fill:sramSignalColors[name]}} x={x} y={y} textAnchor={anchor}>{name}</text></g>;
  return <div className="mos-canvas-scroll sram-canvas" role="region" aria-label="6T SRAM 电路画布" tabIndex={0}><svg className={`mos-schematic sram-schematic ${highlight?'sram-has-signal':''}`} data-highlight={highlight} viewBox="0 0 1000 610" role="group" aria-label="6T SRAM MOS 管级原理图">
    <title>6T SRAM：交叉耦合反相器与公共字线访问管</title><desc>MPQ、MNQ 输出 Q，栅接 QB；MPB、MNB 输出 QB，栅接 Q。MAL 连接 BL 与 Q，MAR 连接 BLB 与 QB，两个栅极共同接 WL。PMOS 体端接 VDD，NMOS 体端接 VSS。桥形跨线不连接。</desc>
    <g className="mos-lines">
      <path className="supply" d="M310 80H690M350 80V150M650 80V150M310 560H690M350 450V560M650 450V560"/>
      <path className={netClass('Q')} style={{stroke:sramSignalColors.Q}} d="M350 210V390M170 330V360H350M610 180H590V420H610M350 300H420V250H590"/>
      <path className={netClass('QB')} style={{stroke:sramSignalColors.QB}} d="M650 210V390M830 330V360H650M310 180H280V420H310M650 300H720V500H662q-12-14-24 0H362q-12-14-24 0H280V420"/>
      <path className={netClass('BL')} style={{stroke:sramSignalColors.BL}} d="M170 90V270"/><path className={netClass('BLB')} style={{stroke:sramSignalColors.BLB}} d="M830 90V270"/>
      <path className={`${netClass('WL')} ${(wordlineHigh ?? p.mode !== 0) ? 'sram-wl-active' : ''}`} style={{stroke:sramSignalColors.WL}} d="M130 300V35H790V300"/>
    </g>
    {[[350, 80], [650, 80], [350, 300], [650, 300], [350, 360], [650, 360], [590, 250], [280, 420]].map(([x, y]) => <circle className="mos-junction" style={{fill:y===80?'var(--wire)':x===350||x===590?sramSignalColors.Q:sramSignalColors.QB}} key={`${x}:${y}`} cx={x} cy={y} r="3.5"/>)}
    <text className="mos-supply" x="500" y="70" textAnchor="middle">VDD = {p.vdd.toFixed(2)} V</text><text className="mos-supply" x="500" y="585" textAnchor="middle">VSS = 0 V</text>
    <text className={`mos-bias ${netClass('WL')}`} style={{fill:sramSignalColors.WL}} x="480" y="24" textAnchor="middle" role={onHighlight?'button':undefined} tabIndex={onHighlight?0:undefined} aria-label={onHighlight?'高亮电路节点 WL':undefined} aria-pressed={onHighlight?highlight==='WL':undefined} onClick={()=>onHighlight?.(highlight==='WL'?'':'WL')} onKeyDown={e=>{if(onHighlight&&(e.key==='Enter'||e.key===' ')){e.preventDefault();onHighlight(highlight==='WL'?'':'WL');}}}>WL · {wordlineHigh === undefined ? ['保持时低', '读窗口有效', '写窗口有效'][p.mode] : wordlineHigh ? '本步为高' : '本步为低'}</text>
    {label('BL',170,78,'middle')}{label('BLB',830,78,'middle')}{label('Q',365,290)}{label('QB',665,290)}
    {nodeValues && <g className="principle-node-values"><text style={{fill:sramSignalColors.Q}} x="365" y="326">{nodeValues.q.toFixed(3)} V</text><text style={{fill:sramSignalColors.QB}} x="665" y="326">{nodeValues.qb.toFixed(3)} V</text><text style={{fill:sramSignalColors.BL}} x="185" y="112">{nodeValues.bl.toFixed(3)} V</text><text style={{fill:sramSignalColors.BLB}} x="845" y="112">{nodeValues.blb.toFixed(3)} V</text><text x="480" y="57" textAnchor="middle">WL={nodeValues.wl.toFixed(3)} V</text></g>}
    <text className="mos-small" x="500" y="455" textAnchor="middle">交叉耦合反馈</text><text className="mos-small" x="500" y="535" textAnchor="middle">跨线桥 ≠ 连接 · 每个单元存 1 bit</text>
    {sramDevices(p).map(device => <MosSymbol key={device.id} device={device} selected={selected === device.id} onSelect={() => onSelect(device.id)}/>)}
  </svg></div>;
}

export function SramSchematic(props:Parameters<typeof SramSchematicDrawing>[0]&{inspection?:CourseMosBinding}){const content=<SramSchematicDrawing {...props}/>;try{return <CourseMosScope {...(props.inspection??{endpoint:'/api/sram' as const,payload:{params:props.params},netlist:makeSramNetlist(props.params)})}>{content}</CourseMosScope>;}catch{return content;}}
