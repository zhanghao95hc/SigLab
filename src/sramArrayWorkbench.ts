import { defaultAnalysis, newDevice, newSubcircuitDevice, parseEngineering, pins } from './schematic.ts';
import type { CircuitResult, Device, DeviceKind, NetLabel, PortSide, Position, Schematic, SubcircuitDefinition, Terminal, Wire } from './schematic.ts';
import { defaultExperiment, withExperimentOutputs } from './workbenchExperiment.ts';
import { defaultOutput } from './workbenchWaveforms.ts';

export const sramArrayTitle = 'SRAM Array · 2×2 6T 与读写辅助';
export const weakWriteCell = 'XCELL01';
export const weakWriteWidth = '0.35u';
const cycleNs = 10, cycles = 8;
const stimulus = [
 // Signal, placement, then delay, width and period in ns.
 ['ROW',310,140,19,20,40], ['COL',310,360,9,10,20], ['D',310,580,9,20,80], ['READ',310,800,39,40,80],
 ['PREB',100,1240,1.2,6.3,cycleNs], ['WLP',310,1020,2.2,3.6,cycleNs], ['WSTB',310,1240,1.35,5.1,cycleNs],
 ['SP',100,1460,3.6,2,cycleNs], ['LP',310,1460,4.4,.6,cycleNs],
] as const;
const library = 'SRAM 教学库';
const terminal = (raw: string): Terminal => {
 const [device, pin] = raw.split(':');
 return { device, pin };
};

class Drawing {
 devices: Device[] = [];
 wires: Wire[] = [];
 labels: NetLabel[] = [];
 private nets = new Map<string, string[]>();

 add(kind: DeviceKind, id: string, x: number, y: number, connections: Record<string, string>, values: Record<string, string> = {}, rotation = 0, mirror = false) {
  const device = newDevice(kind, id, x, y);
  Object.assign(device.values, values);
  device.rotation = rotation;
  if (mirror) device.mirror = true;
  this.place(device, connections);
 }

 place(device: Device, connections: Record<string, string>) {
  this.devices.push(device);
  for (const pin of pins(device)) {
   const net = connections[pin.pin];
   if (!net) throw Error(`SRAM: ${device.id}.${pin.pin} 缺少连接`);
   const anchors = this.nets.get(net) ?? [];
   anchors.push(`${device.id}:${pin.pin}`);
   this.nets.set(net, anchors);
  }
 }

 wire(a: string, b: string, points?: Position[]) {
  this.wires.push({ id: `w${this.wires.length + 1}`, a: terminal(a), b: terminal(b), ...(points ? { points } : {}) });
 }

 // Give each physically connected group one label.
 labelNets() {
  const covered = new Set<string>();
  for (const [name, anchors] of this.nets) {
   for (const raw of anchors) {
    if (covered.has(raw)) continue;
    const links = [raw];
    covered.add(raw);
    for (let index = 0; index < links.length; index++) {
     const anchor = links[index];
     for (const wire of this.wires) {
      const a = `${wire.a.device}:${wire.a.pin}`, b = `${wire.b.device}:${wire.b.pin}`;
      const next = anchor === a ? b : anchor === b ? a : null;
      if (next && !covered.has(next)) { covered.add(next); links.push(next); }
     }
    }
    const anchor = terminal(raw), device = this.devices.find(d => d.id === anchor.device)!;
    const pin = pins(device).find(p => p.pin === anchor.pin)!;
    const left = pin.x < device.x - 15;
    const dx = left ? -name.length * 7 - 18 : device.kind==='X' && pin.y>device.y+15 && Math.abs(pin.x-device.x)<10 ? 40 : 12;
    const dy = pin.y > device.y + 15 ? 21 : -9;
    this.labels.push({ id: `l${this.labels.length + 1}`, name, anchor, dx, dy });
   }
  }
 }

 cell(id: string, name: string, description: string, ports: [string, PortSide][]): SubcircuitDefinition {
  this.labelNets();
  return { id: `sl_sram_${id}`, name, library, description, shape: 'box', devices: this.devices, wires: this.wires, labels: this.labels,
   ports: ports.map(([name, side]) => ({ name, side, anchor: terminal(this.nets.get(name)![0]) })) };
 }

 mos(kind: 'NMOS' | 'PMOS', id: string, x: number, y: number, nodes: [string, string, string, string], width: number, mirror = false) {
  const [d, g, s, b] = nodes;
  this.add(kind, id, x, y, { d, g, s, b }, { w: `${width}u`, l: '1u' }, kind === 'PMOS' ? 180 : 0, mirror);
 }

 inv(id: string, x: number, y: number, input: string, output: string, rail = 'VDD', strength = 4) {
  this.mos('PMOS', `MP${id}`, x, y, [output, input, rail, 'VDD'], strength * 2, true);
  this.mos('NMOS', `MN${id}`, x, y + 140, [output, input, 'VSS', 'VSS'], strength);
  this.wire(`MP${id}:d`, `MN${id}:d`);
 }

 nand(id: string, x: number, y: number, a: string, b: string, out: string) {
  const internal = `MID${id}`;
  this.mos('PMOS', `MP${id}A`, x, y, [out, a, 'VDD', 'VDD'], 8);
  this.mos('PMOS', `MP${id}B`, x + 230, y, [out, b, 'VDD', 'VDD'], 8);
  this.mos('NMOS', `MN${id}A`, x, y + 140, [out, a, internal, 'VSS'], 8);
  this.mos('NMOS', `MN${id}B`, x, y + 280, [internal, b, 'VSS', 'VSS'], 8);
  this.wire(`MP${id}A:d`, `MP${id}B:d`);
  this.wire(`MP${id}A:d`, `MN${id}A:d`);
  this.wire(`MN${id}A:s`, `MN${id}B:d`);
 }

 tg(id: string, x: number, y: number, a: string, b: string, enable: string, disable: string, width = 8) {
  this.mos('PMOS', `MP${id}`, x, y, [b, disable, a, 'VDD'], width * 2);
  this.mos('NMOS', `MN${id}`, x + 215, y, [b, enable, a, 'VSS'], width);
 }

 cap(id: string, x: number, y: number, net: string, value: string) {
  this.add('C', id, x, y, { p: net, n: 'VSS' }, { value });
 }
}

function bitCell() {
 const d = new Drawing();
 d.mos('PMOS', 'MPQ', 300, 150, ['Q', 'QB', 'CVDD', 'CVDD'], 1.4, true);
 d.mos('PMOS', 'MPQB', 660, 150, ['QB', 'Q', 'CVDD', 'CVDD'], 1.4);
 d.mos('NMOS', 'MNQ', 300, 470, ['Q', 'QB', 'VSS', 'VSS'], 2.2);
 d.mos('NMOS', 'MNQB', 660, 470, ['QB', 'Q', 'VSS', 'VSS'], 2.2, true);
 d.add('NMOS', 'MAL', 130, 310, { d: 'BL', g: 'WL', s: 'Q', b: 'VSS' }, { w: '1.1u' }, 270, true);
 d.add('NMOS', 'MAR', 830, 310, { d: 'BLB', g: 'WL', s: 'QB', b: 'VSS' }, { w: '1.1u' }, 90);
 d.add('J', 'JQ', 300, 310, { p: 'Q' });
 d.add('J', 'JQB', 660, 310, { p: 'QB' });
 d.wire('MPQ:s', 'MPQB:s', [{ x: 300, y: 80 }, { x: 660, y: 80 }]);
 d.wire('MNQ:s', 'MNQB:s', [{ x: 300, y: 525 }, { x: 660, y: 525 }]);
 d.wire('MAL:g', 'MAR:g', [{ x: 130, y: 215 }, { x: 830, y: 215 }]);
 d.wire('MPQ:d', 'JQ:p'); d.wire('JQ:p', 'MNQ:d'); d.wire('JQ:p', 'MAL:s');
 d.wire('MPQB:d', 'JQB:p'); d.wire('JQB:p', 'MNQB:d'); d.wire('JQB:p', 'MAR:s');
 d.wire('JQ:p', 'MPQB:g', [{ x: 300, y: 245 }, { x: 600, y: 245 }, { x: 600, y: 150 }]);
 d.wire('JQB:p', 'MNQ:g', [{ x: 660, y: 375 }, { x: 230, y: 375 }, { x: 230, y: 470 }]);
 d.wire('MPQ:g', 'MNQ:g'); d.wire('MPQB:g', 'MNQB:g');
 d.cap('CQ', 420, 580, 'Q', '8f'); d.cap('CQB', 520, 580, 'QB', '8f');
 return d.cell('6t', 'SRAM6T', '四只反相器 MOS 与两只访问 NMOS。Q/QB 引出供仿真观察，预置数据通过正常写周期写入。',
  [['BL','top'],['BLB','top'],['WL','left'],['CVDD','right'],['VSS','bottom'],['Q','right'],['QB','right']]);
}

function prechargeCell() {
 const d = new Drawing();
 d.mos('PMOS', 'MPL', 260, 160, ['BL', 'PREB', 'VDD', 'VDD'], 10, true);
 d.mos('PMOS', 'MPR', 660, 160, ['BLB', 'PREB', 'VDD', 'VDD'], 10);
 d.add('PMOS', 'MEQ', 460, 360, { d:'BL', g:'PREB', s:'BLB', b:'VDD' }, { w:'6u' }, 270);
 d.wire('MPL:d', 'MEQ:d', [{ x:260, y:360 }]); d.wire('MPR:d', 'MEQ:s', [{ x:660, y:360 }]);
 d.cap('CBL', 260, 540, 'BL', '65f'); d.cap('CBLB', 660, 540, 'BLB', '65f');
 return d.cell('pre', 'BL_PRECHARGE', 'PREB=0 时两个 PMOS 预充 BL/BLB，均衡管消除残余差分。两个 65 fF 电容表示位线负载。',
  [['PREB','left'],['VDD','top'],['BL','bottom'],['BLB','bottom'],['VSS','right']]);
}

function writeDriver() {
 const d = new Drawing();
 for (const [index, out, gate] of [[0,'BL','DB'],[1,'BLB','D']] as const) {
  const x = 320 + index * 430, pullUp=`P${index}`, pullDown=`N${index}`;
  d.mos('PMOS', `MPE${index}`, x, 120, [pullUp, 'WEB', 'VDD', 'VDD'], 20, true);
  d.mos('PMOS', `MPD${index}`, x, 260, [out, gate, pullUp, 'VDD'], 20, true);
  d.mos('NMOS', `MND${index}`, x, 460, [out, gate, pullDown, 'VSS'], 12);
  d.mos('NMOS', `MNE${index}`, x, 600, [pullDown, 'WE', 'VSS', 'VSS'], 12);
  d.wire(`MPE${index}:d`,`MPD${index}:s`); d.wire(`MPD${index}:d`,`MND${index}:d`); d.wire(`MND${index}:s`,`MNE${index}:d`);
 }
 return d.cell('writer', 'BL_WRITE_DRIVER', 'WE=1、WEB=0 时输出 BL=D、BLB=DB，禁用时上下拉通路均断开。',
  [['D','left'],['DB','left'],['WE','left'],['WEB','left'],['BL','top'],['BLB','top'],['VDD','right'],['VSS','right']]);
}

function wordlineDriver() {
 const d = new Drawing();
 d.inv('A', 160, 160, 'ROW', 'ROWB');
 d.nand('0', 500, 160, 'ROWB', 'WLP', 'WLB0');
 d.nand('1', 1040, 160, 'ROW', 'WLP', 'WLB1');
 d.inv('WL0', 500, 680, 'WLB0', 'WL0', 'WLHI', 10);
 d.inv('WL1', 1040, 680, 'WLB1', 'WL1', 'WLHI', 10);
 return d.cell('row', 'ROW_DECODE_WL', '行译码与互斥字线驱动。WLP 打开访问窗口，字线高电平来自 WLHI。',
  [['ROW','left'],['WLP','left'],['WLHI','top'],['VDD','top'],['VSS','bottom'],['WL0','right'],['WL1','right']]);
}

function columnDecoder() {
 const d = new Drawing();
 d.inv('A', 160, 160, 'COL', 'CS0'); d.inv('B', 160, 570, 'CS0', 'CS1');
 d.nand('0', 490, 160, 'CS0', 'WEN', 'WEB0'); d.inv('E0', 490, 670, 'WEB0', 'WE0');
 d.nand('1', 1040, 160, 'CS1', 'WEN', 'WEB1'); d.inv('E1', 1040, 670, 'WEB1', 'WE1');
 return d.cell('col', 'COLUMN_DECODE', 'COL 产生互补列选择；只有 WEN 有效时，选中列的写驱动和写辅助才能打开。',
  [['COL','left'],['WEN','left'],['VDD','top'],['VSS','bottom'],['CS0','right'],['CS1','right'],['WE0','right'],['WEB0','right'],['WE1','right'],['WEB1','right']]);
}

function timingControl() {
 const d = new Drawing();
 d.inv('DIR', 150, 160, 'READ', 'WRITE'); d.inv('D', 150, 620, 'D', 'DB');
 const gates = [['W','WRITE','WSTB','WEN'],['S','READ','SP','SAE'],['L','READ','LP','CAP']] as const;
 gates.forEach(([id, a, b, out], i) => {
  const x = 490 + 470 * i;
  d.nand(id, x, 160, a, b, `${out}B`); d.inv(`O${id}`, x, 660, `${out}B`, out);
 });
 return d.cell('timing', 'SRAM_CONTROL', '写周期允许 WEN；读周期允许 SAE 与 CAP。预充与字线访问窗口由测试源提供，CAP 在感测稳定后才打开。',
  [['READ','left'],['WSTB','left'],['SP','left'],['LP','left'],['D','left'],['VDD','top'],['VSS','bottom'],['WEN','right'],['SAE','right'],['CAP','right'],['DB','right']]);
}

function railAssist(read: boolean) {
 const d = new Drawing(), gate = read ? 'READ' : 'WE', rail = read ? 'VRA' : 'VWA', out = read ? 'WLHI' : 'CVDD';
 d.nand('A', 300, 150, gate, 'EN', 'ASSISTB'); d.inv('A', 300, 640, 'ASSISTB', 'ASSIST');
 d.tg('NOM', 840, 170, 'VDD', out, 'ASSISTB', 'ASSIST', 24);
 d.tg('LOW', 840, 450, rail, out, 'ASSIST', 'ASSISTB', 24);
 if (!read) d.cap('CRAIL', 840, 680, out, '20f');
 return d.cell(read?'readassist':'writeassist', read?'READ_WL_UNDERDRIVE':'WRITE_CVDD_COLLAPSE',
  read ? 'READ 与 EN 为高时，CMOS 传输门把 WLHI 从 VDD 切到 VRA，降低读扰。' : 'WE 与 EN 为高时，CMOS 传输门把本列 CVDD 从 VDD 切到 VWA，削弱单元 PMOS 上拉。',
  [[gate,'left'],['EN','left'],['VDD','top'],[rail,'top'],['VSS','bottom'],[out,'right']]);
}

function columnMux() {
 const d = new Drawing();
 for (const col of [0,1]) {
  d.tg(`BL${col}`, 230 + col * 530, 160, `BL${col}`, 'SBL', `CS${col}`, `CS${1-col}`, 12);
  d.tg(`BB${col}`, 230 + col * 530, 410, `BLB${col}`, 'SBLB', `CS${col}`, `CS${1-col}`, 12);
 }
 d.cap('CSBL', 460, 630, 'SBL', '8f'); d.cap('CSBLB', 660, 630, 'SBLB', '8f');
 return d.cell('mux', 'BL_COLUMN_MUX', '每列用两个 CMOS 传输门将 BL 和 BLB 分别接到共享的差分感测输入；另一列与感测输入隔离。',
  [['BL0','top'],['BLB0','top'],['BL1','top'],['BLB1','top'],['CS0','left'],['CS1','left'],['VDD','bottom'],['VSS','bottom'],['SBL','right'],['SBLB','right']]);
}

function senseAmp() {
 const d = new Drawing();
 for (const [suffix,x,out,opposite,input] of [['A',330,'SA','SAB','SBL'],['B',710,'SAB','SA','SBLB']] as const) {
  const branch=`SX${suffix}`;
  d.mos('PMOS',`MPR${suffix}`,x,140,[out,'SAE','VDD','VDD'],12);
  d.mos('PMOS',`MP${suffix}`,x,280,[out,opposite,'VDD','VDD'],18);
  d.mos('NMOS',`MN${suffix}`,x,470,[out,opposite,branch,'VSS'],8);
  d.mos('NMOS',`MI${suffix}`,x,630,[branch,input,'TAIL','VSS'],5);
  d.wire(`MP${suffix}:d`,`MN${suffix}:d`); d.wire(`MN${suffix}:s`,`MI${suffix}:d`);
  d.cap(`C${suffix}`,x+160,480,out,'25f');
 }
 d.mos('NMOS','MTAIL',520,845,['TAIL','SAE','VSS','VSS'],14);
 return d.cell('sense','LATCH_SENSE_AMP','SAE=0 复位 SA/SAB 到 VDD，SAE=1 再生差分。SBL>SBLB 时 SA 下拉、SAB 为高。',
  [['SBL','left'],['SBLB','left'],['SAE','left'],['VDD','top'],['VSS','bottom'],['SA','right'],['SAB','right']]);
}

function outputLatch() {
 const d = new Drawing();
 d.inv('CAP',170,120,'CAP','CAPB');
 d.inv('B0',400,120,'SAB','SENSEB','VDD',2);
 d.inv('B1',650,120,'SENSEB','SENSED','VDD',3);
 d.tg('IN',200,460,'SENSED','HOLD','CAP','CAPB',4);
 d.tg('FB',200,710,'DOUT','HOLD','CAPB','CAP',4);
 d.inv('L',720,350,'HOLD','HB'); d.inv('O',975,350,'HB','DOUT');
 d.cap('COUT',975,720,'DOUT','15f');
 return d.cell('output','READ_DATA_LATCH','缓冲器隔离感放与采样负载。CAP 高时采入 SAB；CAP 低时闭合反馈，保持 DOUT。首个读周期前输出未定义。',
  [['SAB','left'],['CAP','left'],['VDD','top'],['VSS','bottom'],['DOUT','right']]);
}

export function sramArrayWorkbenchExample(): Schematic {
 const core = bitCell(), precharge = prechargeCell(), writer = writeDriver(), row = wordlineDriver(), col = columnDecoder();
 const control = timingControl(), readAssist = railAssist(true), writeAssist = railAssist(false);
 const mux = columnMux(), sense = senseAmp(), latch = outputLatch();
 const d = new Drawing();
 const place = (cell: SubcircuitDefinition, id: string, x: number, y: number, aliases: Record<string, string> = {}) =>
  d.place(newSubcircuitDevice(cell, id, x, y), Object.fromEntries(cell.ports.map(port => [port.name, aliases[port.name] ?? port.name])));
 const source = (net: string, x: number, y: number, values: Record<string, string>, id = `V${net}`) => d.add('V', id, x, y, { p:net, n:'VSS' }, values);
 const pulse = (net: string, x: number, y: number, delay: number, width: number, period: number) => source(net, x, y, {
  wave:'PULSE', dc:'0', low:'0', high:'1.8', delay:`${delay}n`, width:`${width}n`, period:`${period}n`, rise:'40p', fall:'40p',
 });
 source('VDD',100,140,{dc:'1.8'},'VDD'); source('VRA',100,360,{dc:'1.35'},'VRA'); source('VWA',100,580,{dc:'1.15'},'VWA');
 source('RAEN',100,800,{dc:'1.8'}); source('WAEN',100,1020,{dc:'1.8'});
 stimulus.forEach(([net,x,y,delay,width,period])=>pulse(net,x,y,delay,width,period));
 d.add('GND','G1',100,1650,{p:'VSS'});
 // A named VSS is used between modules, with a single explicit top-level SPICE reference.
 d.labels.push({ id:'ground_reference', name:'0', anchor:{device:'G1',pin:'p'}, dx:12, dy:16 });

 place(readAssist,'XREAD_ASSIST',625,160,{EN:'RAEN'});
 place(row,'XROW',625,480);
 place(col,'XCOL',625,850);
 place(control,'XCONTROL',625,1280);
 place(mux,'XMUX',1260,1120);
 place(sense,'XSENSE',1260,1360);
 place(latch,'XLATCH',1650,1360);

 for (const column of [0,1]) {
  const x = 985 + column * 550, bl = `BL${column}`, blb = `BLB${column}`;
  const cvdd = `CVDD${column}`, we = `WE${column}`, web = `WEB${column}`;
  place(precharge,`XPRE${column}`,x,160,{BL:bl,BLB:blb});
  place(writeAssist,`XWA${column}`,x+270,160,{WE:we,EN:'WAEN',CVDD:cvdd});
  place(writer,`XWD${column}`,x,900,{BL:bl,BLB:blb,WE:we,WEB:web});
  for (const rowIndex of [0,1]) {
   const address = `${rowIndex}${column}`;
   place(core,`XCELL${address}`,x,402+rowIndex*225,{BL:bl,BLB:blb,WL:`WL${rowIndex}`,CVDD:cvdd,Q:`Q${address}`,QB:`QB${address}`});
  }
  for (const [pin,net,offset,ys] of [['BL',bl,-130,[275,333,558,787]],['BLB',blb,-180,[293,350,575,771]]] as const) {
   const trunkX = x + offset, pinX = x + (pin==='BL' ? -20 : 20);
   const junctions = ys.map((y,i)=>{
    const id=`J${column}${pin}${i}`;
    d.add('J',id,trunkX,y,{p:net});
    return `${id}:p`;
   });
   d.wire(`XPRE${column}:${pin}`,junctions[0],[{x:pinX,y:ys[0]}]);
   junctions.slice(1).forEach((next,i)=>d.wire(junctions[i],next));
   d.wire(junctions[1],`XCELL0${column}:${pin}`,[{x:pinX,y:ys[1]}]);
   d.wire(junctions[2],`XCELL1${column}:${pin}`,[{x:pinX,y:ys[2]}]);
   d.wire(junctions[3],`XWD${column}:${pin}`,[{x:pinX,y:ys[3]}]);
  }
 }
 for (const [index,wordY,routingY,driverY,turnX] of [[0,402,516,460,735],[1,627,746,500,765]] as const) {
  const wl = `WL${index}`, junction = `JWL${index}`;
  d.add('J',junction,878,wordY,{p:wl});
  d.wire(`XROW:${wl}`,`${junction}:p`,[{x:turnX,y:driverY},{x:turnX,y:wordY}]);
  d.wire(`${junction}:p`,`XCELL${index}0:WL`);
  d.wire(`${junction}:p`,`XCELL${index}1:WL`,[{x:878,y:routingY},{x:1430,y:routingY},{x:1430,y:wordY}]);
 }
 d.wire('XREAD_ASSIST:WLHI','XROW:WLHI',[{x:740,y:160},{x:740,y:315},{x:605,y:315}]);
 d.wire('XMUX:SBL','XSENSE:SBL',[{x:1445,y:1100},{x:1445,y:1230},{x:1100,y:1230},{x:1100,y:1320}]);
 d.wire('XMUX:SBLB','XSENSE:SBLB',[{x:1475,y:1140},{x:1475,y:1205},{x:1070,y:1205},{x:1070,y:1360}]);
 d.wire('XSENSE:SAB','XLATCH:SAB');
 d.labelNets();
 return {format:'signal-lab-schematic',version:3,title:sramArrayTitle,devices:d.devices,wires:d.wires,labels:d.labels,
  definitions:[core,precharge,writer,row,col,control,readAssist,writeAssist,mux,sense,latch],
  analysis:{...defaultAnalysis,kind:'tran',source:'VDD',duration:`${cycles*cycleNs}n`,maxStep:'80p'}};
}

export function sramArrayWorkbenchSetup(graph: Schematic) {
 const setup = { ...defaultExperiment(graph), name:'SRAM Array · 写入与逐地址回读' };
 return withExperimentOutputs(setup,[
  defaultOutput('ROW','sram-row'),defaultOutput('COL','sram-col'),defaultOutput('READ','sram-read'),
  defaultOutput('WL0','sram-wl0'),defaultOutput('WL1','sram-wl1'),defaultOutput('CVDD0','sram-cvdd0'),defaultOutput('CVDD1','sram-cvdd1'),
  {...defaultOutput('SBL','sram-bl-diff'),negative:'SBLB',label:'选中列 ΔBL',display:'real',
   window:{mode:'cycle',trigger:{node:'WLP',direction:'rising',threshold:'0.9'},occurrence:1,searchFrom:'40n',
    start:'0',stop:'-50p',end:'event',endTrigger:{node:'SAE',direction:'rising',threshold:'0.9'}}},
  defaultOutput('SAE','sram-sae'),defaultOutput('CAP','sram-cap'),defaultOutput('D','sram-d'),defaultOutput('DOUT','sram-dout'),
 ]);
}

export function measureSramArray(result: CircuitResult) {
 if (result.analysis.kind !== 'tran' || !result.snapshot.definitions?.some(def=>def.id === 'sl_sram_6t')) return [];
 // The table samples the shipped eight-cycle timing fixture.
 const graph = result.snapshot;
 for (const [net,,,delay,width,period] of stimulus) {
  const source = graph.devices.find(device=>device.id===`V${net}` && device.kind==='V')?.values;
  if (source?.wave !== 'PULSE' || Math.abs(parseEngineering(source.delay)-delay*1e-9)>1e-15 ||
      Math.abs(parseEngineering(source.width)-width*1e-9)>1e-15 || Math.abs(parseEngineering(source.period)-period*1e-9)>1e-15) return [];
 }
 const addresses = ['00','01','10','11'];
 const names = ['VDD','READ','ROW','COL','D','DOUT','CAP','SAE','SBL','SBLB','CVDD0','CVDD1','WL0','WL1', ...addresses.flatMap(address=>[`Q${address}`,`QB${address}`])];
 const indexes = new Map(names.map(name=>[name,result.nodes.indexOf(name)+1]));
 if ([...indexes.values()].includes(0)) return [];
 const value = (sample: number[], name: string) => sample[indexes.get(name)!];
 const at = (time: number) => {
  const next = result.rows.findIndex(sample=>sample[0]>=time);
  if (next < 1) return result.rows[next];
  const a = result.rows[next-1], b = result.rows[next];
  const weight = (time-a[0])/(b[0]-a[0]);
  return a.map((voltage,index)=>voltage+(b[index]-voltage)*weight);
 };
 const logic = (sample: number[], name: string) => {
  const supply = value(sample,'VDD'), voltage = value(sample,name);
  return voltage <= .3*supply ? 0 : voltage >= .7*supply ? 1 : null;
 };
 const expected = new Map<string,number>(), samples = [];
 for (let cycle=0; cycle<cycles; cycle++) {
  const start = cycle*cycleNs*1e-9;
  const pre = at(start+.5e-9), active = at(start+4.95e-9), end = at(start+8.8e-9), beforeSense = at(start+3.55e-9);
  if (!pre || !active || !end || !beforeSense) break;
  const row = logic(active,'ROW'), col = logic(active,'COL'), read = logic(active,'READ'), data = logic(active,'D');
  if (row===null || col===null || read===null) continue;
  const address = `${row}${col}`;
  const previous = expected.get(address);
  if (!read && data!==null) expected.set(address,data);
  const target = read ? previous : data ?? undefined, output = read ? logic(end,'DOUT') : null;
  const stored = logic(end,`Q${address}`), complement = logic(end,`QB${address}`);
  const hasBit = (sample: number[], key: string, bit: number) => logic(sample,`Q${key}`)===bit && logic(sample,`QB${key}`)===1-bit;
  const halfSelected = [...expected].filter(([key,bit])=>key!==address && hasBit(pre,key,bit));
  const retained = halfSelected.every(([key,bit])=>hasBit(end,key,bit));
  const lowNode = target===0 ? `Q${address}` : `QB${address}`;
  const disturbance = read && previous!==undefined ? result.rows.reduce((peak,sample)=>
   sample[0]>=start+2.2e-9 && sample[0]<=start+5.9e-9 ? Math.max(peak,value(sample,lowNode)) : peak,0) : null;
  const captured = !read || result.rows.some(sample=>sample[0]>=start+4.4e-9 && sample[0]<start+5.5e-9 && logic(sample,'CAP')===1);
  samples.push({cycle:cycle+1, read:read===1, address, target, output, stored, retained, checkedCells:halfSelected.length,
   wl:value(active,`WL${row}`), cvdd:value(active,`CVDD${col}`),
   delta:read ? value(beforeSense,'SBL')-value(beforeSense,'SBLB') : null, disturbance,
   passed:target!==undefined && stored===target && complement===1-target && retained && captured && (!read || (output===target && logic(active,'SAE')===1)),
  });
 }
 return samples;
}
