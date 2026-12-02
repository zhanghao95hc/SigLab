import type { SimulationProvenance } from './simulationProvenance.ts';
/** The editor graph is the source of electrical connectivity. Crossed drawing lines never join. */
export type DeviceKind = 'R' | 'C' | 'L' | 'NMOS' | 'PMOS' | 'V' | 'I' | 'GND' | 'J' | 'S' | 'X';
export type PortSide = 'left' | 'right' | 'top' | 'bottom';
export type SymbolPort = { name: string; side: PortSide };
export type CellSymbol = { name: string; shape: 'box' | 'opamp'; ports: SymbolPort[] };
export type Device = { id: string; kind: DeviceKind; x: number; y: number; rotation: number; mirror?:boolean; values: Record<string, string>; cell?: string; symbol?: CellSymbol; instanceValues?: Record<string,string> };
export type Terminal = { device: string; pin: string };
export type Position = { x: number; y: number };
export type Wire = { id: string; a: Terminal; b: Terminal; points?: Position[] };
export type NetLabel = { id: string; name: string; anchor: Terminal; wire?: string; at?: number; dx: number; dy: number };
export type Analysis = { kind: 'op' | 'dc' | 'ac' | 'tran'; source: string; start: string; stop: string; step: string; points: string; duration: string; maxStep: string };
export type CircuitBody = { devices: Device[]; wires: Wire[]; labels?: NetLabel[] };
export type CellPort = SymbolPort & { anchor: Terminal };
export type SubcircuitDefinition = CircuitBody & { id: string; name: string; library: string; description: string; shape: 'box' | 'opamp'; ports: CellPort[] };
export type MosModelOverride={vto?:number;kp?:number};
export type Schematic = CircuitBody & { format: 'signal-lab-schematic'; version: 3|4; title: string; definitions?: SubcircuitDefinition[]; analysis: Analysis; temperatureC?: number; mosOverrides?:Record<string,MosModelOverride> };
export const educationalMosParameters={NMOS:{vto:.45,kp:200e-6},PMOS:{vto:-.45,kp:90e-6}} as const;
export const mosOpFields = ['id', 'gm', 'gds', 'gmbs', 'von', 'vdsat', 'vgs', 'vds', 'vbs'] as const;
export type MosOpField = typeof mosOpFields[number];
export type MosInstance = { path: string; spiceName: string; device: Device; nodes: Record<'d'|'g'|'s'|'b', string> };
export type MosOperatingPoint = Omit<MosInstance, 'nodes'> & { values: Record<MosOpField, number> };
export type CircuitResult = { provenance?:SimulationProvenance; at: string; engine: 'ngspice'; analysis: Analysis; netlist: string; log: string; columns: string[]; rows: number[][]; originalPoints: number; nodes: string[]; operatingPoint: Record<string, number>; mosOperatingPoints: MosOperatingPoint[]; snapshot: Schematic; noise?:import('./noise.ts').NoiseData; branchCurrents?: { sources: string[]; operatingPoint: Record<string,number>; rows: number[][] } };
export const deviceNames: Record<DeviceKind, string> = { R: '电阻', C: '电容', L: '电感', NMOS: 'NMOS · 四端', PMOS: 'PMOS · 四端', V: '电压源', I: '电流源', GND: '地 GND', J: '连接点', S: '受控开关', X: '子电路' };
export const valueDefaults: Record<DeviceKind, Record<string, string>> = {
 R: { value: '10k' }, C: { value: '1n' }, L: { value: '1m' }, NMOS: { w: '10u', l: '1u', nf: '1', m: '1' }, PMOS: { w: '20u', l: '1u', nf: '1', m: '1' },
 V: { dc: '0', ac: '0', phase: '0', wave: 'DC', low: '0', high: '1', delay: '1u', rise: '10n', fall: '10n', width: '5u', period: '10u', amplitude: '0.1', frequency: '10k' },
 I: { dc: '10u', ac: '0', phase: '0', wave: 'DC', low: '0', high: '10u', delay: '1u', rise: '10n', fall: '10n', width: '5u', period: '10u', amplitude: '1u', frequency: '10k' }, GND: {}, J: {}, S: { ron: '10', roff: '1t', vt: '0.9', vh: '0.1' }, X: {},
};
export const defaultAnalysis: Analysis = { kind: 'tran', source: 'V1', start: '0', stop: '1.8', step: '10m', points: '60', duration: '50u', maxStep: '50n' };
export const pinKey = (t: Terminal) => `${t.device}:${t.pin}`;
export function symbolSize(d: Device) { const ports = d.symbol?.ports || []; return { width: Math.max(160,40+40*Math.max(ports.filter(p=>p.side==='top').length,ports.filter(p=>p.side==='bottom').length)), height: Math.max(d.symbol?.shape==='opamp'?160:120, 40 + 40 * Math.max(ports.filter(p => p.side === 'left').length, ports.filter(p => p.side === 'right').length)) }; }
export function localPins(input: DeviceKind | Device) {
 const kind = typeof input === 'string' ? input : input.kind;
 if (kind === 'X') {
  if (typeof input === 'string' || !input.symbol) return [];
  const { width, height } = symbolSize(input), ports = input.symbol.ports;
  return ports.map(p => { const group = ports.filter(q => q.side === p.side), i = group.indexOf(p), offset = (i - (group.length - 1) / 2) * 40; return { pin: p.name, x: p.side === 'left' ? -width / 2 : p.side === 'right' ? width / 2 : offset, y: p.side === 'top' ? -height / 2 : p.side === 'bottom' ? height / 2 : offset }; });
 }
 if (kind === 'GND' || kind === 'J') return [{ pin: 'p', x: 0, y: 0 }];
 if (kind === 'S') return [{ pin: 'p', x: 0, y: -40 }, { pin: 'n', x: 0, y: 40 }, { pin: 'cp', x: -40, y: 0 }, { pin: 'cn', x: 40, y: 0 }];
 if (kind === 'NMOS' || kind === 'PMOS') return [{ pin: 'd', x: 0, y: -40 }, { pin: 'g', x: -40, y: 0 }, { pin: 's', x: 0, y: 40 }, { pin: 'b', x: 40, y: 0 }];
 return [{ pin: 'p', x: 0, y: -40 }, { pin: 'n', x: 0, y: 40 }];
}
export function pins(d: Device) {
 const angle = d.rotation * Math.PI / 180;
 return localPins(d).map(p => {const x=d.mirror?-p.x:p.x;return{...p,x:d.x+Math.round(x*Math.cos(angle)-p.y*Math.sin(angle)),y:d.y+Math.round(x*Math.sin(angle)+p.y*Math.cos(angle))};});
}
export function newSubcircuitDevice(def: SubcircuitDefinition, id: string, x: number, y: number): Device { return { id, kind: 'X', x, y, rotation: 0, values: {}, cell: def.id, symbol: { name: def.name, shape: def.shape, ports: def.ports.map(({name,side}) => ({name,side})) } }; }
export function newDevice(kind: DeviceKind, id: string, x: number, y: number): Device { return { kind, id, x, y, rotation: 0, values: { ...valueDefaults[kind] } }; }
export function parseEngineering(raw: string): number {
 const match = /^([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)\s*(meg|[tgkmunpf])?$/i.exec(raw.trim());
 if (!match) throw Error(`无效数值“${raw}”：支持 1e-3、10k、1u、1meg；m 表示毫。`);
 const scale: Record<string, number> = { t: 1e12, g: 1e9, meg: 1e6, k: 1e3, m: 1e-3, u: 1e-6, n: 1e-9, p: 1e-12, f: 1e-15 };
 const n = Number(match[1]) * (scale[match[2]?.toLowerCase()] ?? 1);
 if (!Number.isFinite(n) || Math.abs(n) > 1e15) throw Error('数值超出范围');
 return n;
}
const record = (v: unknown) => { if (!v || typeof v !== 'object' || Array.isArray(v)) throw Error('电路格式应为对象'); return v as Record<string, unknown>; };
const text = (v: unknown, max = 40) => { if (typeof v !== 'string' || v.length > max) throw Error('电路字段格式错误'); return v; };
function numeric(v: string, min = -1e6, max = 1e6) { const n = parseEngineering(v); if (n < min || n > max) throw Error(`数值应在 ${min} 到 ${max} 之间`); return n; }
export function validLabelName(name: string) { return name === '0' || /^[A-Za-z][A-Za-z0-9_]{0,23}$/.test(name); }
function instanceFields(kind: DeviceKind): string[] {
 if (kind === 'NMOS' || kind === 'PMOS') return ['w','l','nf','m'];
 if (kind === 'R' || kind === 'C' || kind === 'L') return ['value'];
 return [];
}
export function cellParameterTargets(cell: SubcircuitDefinition) {
 return cell.devices.flatMap(device => instanceFields(device.kind).map(field => ({ key: device.id+'.'+field, value: device.values[field] })));
}
function validatePassiveMosValues(id: string, kind: DeviceKind, values: Record<string,string>) {
 if (kind === 'R') numeric(values.value, 1e-6, 1e12);
 if (kind === 'C' || kind === 'L') numeric(values.value, 1e-15, 100);
 if (kind === 'NMOS' || kind === 'PMOS') {
  numeric(values.w, 1e-8, .1); numeric(values.l, 1e-8, .01);
  for (const key of ['nf','m']) if (!Number.isInteger(numeric(values[key],1,1024))) throw Error(`${id} 的 ${key} 必须是 1 到 1024 的整数`);
  if (parseEngineering(values.w) * parseEngineering(values.nf) > .1) throw Error(`${id} 的总宽度 W×nf 不得超过 0.1 m`);
 }
}
export function effectiveCell(definition: SubcircuitDefinition, instance: Device): SubcircuitDefinition {
 const entries = Object.entries(instance.instanceValues ?? {});
 if (!entries.length) return definition;
 const targets = new Set(cellParameterTargets(definition).map(target => target.key));
 const changes = new Map<string,Record<string,string>>();
 for (const [key,value] of entries) {
  if (!targets.has(key)) throw Error(`${instance.id} 的参数 ${key} 不在 ${definition.name} 的当前定义中`);
  const [id, field] = key.split('.');
  changes.set(id, { ...changes.get(id), [field]: value });
 }
 const devices = definition.devices.map(device => {
  const patch = changes.get(device.id);
  if (!patch) return device;
  const values = { ...device.values, ...patch };
  validatePassiveMosValues(instance.id+'/'+device.id,device.kind,values);
  return { ...device, values };
 });
 return { ...definition, devices };
}
function validateBody(raw: unknown, definitions: Map<string, SubcircuitDefinition>): CircuitBody {
 const r = record(raw);
 if (!Array.isArray(r.devices) || r.devices.length > 80 || !Array.isArray(r.wires) || r.wires.length > 240) throw Error('首版最多 80 个器件和 240 条连接');
 const ids = new Set<string>(), terminals = new Set<string>();
 const devices = r.devices.map(raw => {
  const d = record(raw), id = text(d.id), kind = text(d.kind) as DeviceKind;
  if (!/^[A-Za-z][A-Za-z0-9_]{0,23}$/.test(id) || ids.has(id.toLowerCase()) || !Object.hasOwn(valueDefaults, kind)) throw Error('器件名称重复或类型无效');
  ids.add(id.toLowerCase());
  if (typeof d.x !== 'number' || typeof d.y !== 'number' || !Number.isFinite(d.x) || !Number.isFinite(d.y) || Math.abs(d.x) > 10000 || Math.abs(d.y) > 10000 || ![0, 90, 180, 270].includes(Number(d.rotation))) throw Error('器件位置或旋转无效');
  const values: Record<string, string> = {}, input = record(d.values);
  for (const key of Object.keys(valueDefaults[kind])) values[key] = text(input[key] === undefined && ['NMOS','PMOS'].includes(kind) && (key === 'nf' || key === 'm') ? '1' : input[key]);
  validatePassiveMosValues(id, kind, values);
  if (kind === 'S') { const on = numeric(values.ron, 1e-3, 1e9), off = numeric(values.roff, 1, 1e15); if (off <= on) throw Error('开关 Roff 必须大于 Ron'); numeric(values.vt, -1e4, 1e4); numeric(values.vh, 0, 1e4); }
  if (kind === 'V' || kind === 'I') {
   if (!['DC', 'PULSE', 'SIN'].includes(values.wave)) throw Error('激励波形类型无效');
   for (const key of ['dc', 'low', 'high', 'amplitude']) numeric(values[key], -1e4, 1e4);
   numeric(values.ac, 0, 1e4); numeric(values.phase, -360, 360);
   for (const key of ['delay', 'rise', 'fall', 'width', 'period']) numeric(values[key], key === 'delay' ? 0 : 1e-12, 100);
   numeric(values.frequency, 1e-6, 1e12);
   if (values.wave === 'PULSE' && parseEngineering(values.width) + parseEngineering(values.rise) + parseEngineering(values.fall) > parseEngineering(values.period)) throw Error(`${id}：脉宽与上升/下降时间之和超过周期`);
  }
  let instance: Pick<Device,'cell'|'symbol'|'instanceValues'> = {};
  if (kind === 'X') { const cell = text(d.cell,64), def = definitions.get(cell); if (!def) throw Error(`子电路 ${id} 缺少定义：${cell}`); const canonical = newSubcircuitDevice(def,id,d.x,d.y); instance = {cell,symbol:canonical.symbol}; }
  if (d.instanceValues !== undefined) {
   const entries = Object.entries(record(d.instanceValues));
   if (kind !== 'X' || entries.length > 32) throw Error('仅子电路实例可以设置覆盖值，每个实例最多 32 项');
   if (entries.length) instance.instanceValues = Object.fromEntries(entries.sort(([a],[b])=>a.localeCompare(b)).map(([key,value]) => {
    if (!/^[A-Za-z][A-Za-z0-9_]{0,23}\.(w|l|nf|m|value)$/.test(key)) throw Error(`子电路实例参数 ${key} 无效`);
    return [key,text(value)];
   }));
  }
  if(d.mirror!==undefined&&typeof d.mirror!=='boolean')throw Error('器件镜像字段应为布尔值');
  const out: Device = { id, kind, x: d.x, y: d.y, rotation: Number(d.rotation), ...(d.mirror===undefined?{}:{mirror:d.mirror as boolean}), values, ...instance };
  localPins(out).forEach(p => terminals.add(pinKey({ device: id, pin: p.pin })));
  return out;
 });
 const wireIds = new Set<string>();
 const endpoint = (v: unknown): Terminal => { const t = record(v), out = { device: text(t.device), pin: text(t.pin) }; if (!terminals.has(pinKey(out))) throw Error('导线连接到了不存在的引脚'); return out; };
 const coordinate = (v: unknown) => { if (typeof v !== 'number' || !Number.isFinite(v) || Math.abs(v) > 10000) throw Error('导线或 Label 坐标无效'); return v; };
 const wires: Wire[] = r.wires.map(raw => {
  const w = record(raw), id = text(w.id); if (!/^[A-Za-z0-9_-]+$/.test(id) || wireIds.has(id)) throw Error('导线 ID 重复或无效'); wireIds.add(id);
  const a = endpoint(w.a), b = endpoint(w.b); if (pinKey(a) === pinKey(b)) throw Error('导线不能连接同一引脚');
  if (w.points !== undefined && (!Array.isArray(w.points) || w.points.length > 64)) throw Error('每条导线最多 64 个手动路径点');
  const points = w.points === undefined ? undefined : (w.points as unknown[]).map(p => { const q = record(p); return { x: coordinate(q.x), y: coordinate(q.y) }; });
  return { id, a, b, ...(points ? { points } : {}) };
 });
 if (r.labels !== undefined && (!Array.isArray(r.labels) || r.labels.length > 160)) throw Error('最多 160 个网络 Label');
 const labelIds = new Set<string>();
 const labels: NetLabel[] = (r.labels as unknown[] || []).map(raw => {
  const l = record(raw), id = text(l.id), name = text(l.name, 24), anchor = endpoint(l.anchor);
  if (!/^[A-Za-z0-9_-]+$/.test(id) || labelIds.has(id) || !validLabelName(name)) throw Error('Label 名称应为字母开头的字母/数字/下划线，或地节点 0；ID 不能重复');
  labelIds.add(id);
  let wire: string | undefined, at: number | undefined;
  if (l.wire !== undefined) { wire = text(l.wire); const w = wires.find(w => w.id === wire); if (!w || ![pinKey(w.a), pinKey(w.b)].includes(pinKey(anchor))) throw Error('Label 依附的导线不存在或不匹配'); if (typeof l.at !== 'number' || !Number.isFinite(l.at) || l.at < 0 || l.at > 1) throw Error('Label 在导线上的位置无效'); at = l.at; }
  return { id, name, anchor, dx: coordinate(l.dx), dy: coordinate(l.dy), ...(wire === undefined ? {} : { wire, at }) };
 });
 return {devices,wires,labels};
}
export function validateSubcircuitDefinitions(raw: unknown): SubcircuitDefinition[] {
 if (!Array.isArray(raw) || raw.length > 32) throw Error('子电路库最多 32 个定义');
 const ids = new Set<string>(), names = new Set<string>();
 const metadata = raw.map(value => {
  const d = record(value), id = text(d.id,64), name = text(d.name,24), library = text(d.library,40), description = text(d.description,1000);
  if (!/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(id) || ids.has(id.toLowerCase()) || !/^[A-Za-z][A-Za-z0-9_]{0,23}$/.test(name) || !library.trim() || !['box','opamp'].includes(String(d.shape))) throw Error('子电路 ID、库名、单元名或 symbol 类型无效');
  const key = library.toLowerCase()+'/'+name.toLowerCase(); if (names.has(key)) throw Error('同一库内的子电路名称重复'); ids.add(id.toLowerCase());names.add(key);
  if (!Array.isArray(d.ports) || !d.ports.length || d.ports.length > 16) throw Error('每个子电路需要 1 到 16 个显式端口');
  const portNames = new Set<string>();
  const ports: CellPort[] = d.ports.map(value => { const p = record(value), name = text(p.name,24), side = text(p.side) as PortSide, a = record(p.anchor); if (!/^[A-Za-z][A-Za-z0-9_]{0,23}$/.test(name) || portNames.has(name.toLowerCase()) || !['left','right','top','bottom'].includes(side)) throw Error('子电路端口名称重复或类型无效');portNames.add(name.toLowerCase());return{name,side,anchor:{device:text(a.device),pin:text(a.pin)}}; });
  return {id,name,library,description,shape:d.shape as 'box'|'opamp',ports,devices:[],wires:[],labels:[]} as SubcircuitDefinition;
 });
 const map = new Map(metadata.map(d=>[d.id,d]));
 const definitions = metadata.map((meta,i) => {
  const body = validateBody(raw[i],map), terminals = new Set(body.devices.flatMap(d=>localPins(d).map(p=>pinKey({device:d.id,pin:p.pin}))));
  for(const p of meta.ports)if(!terminals.has(pinKey(p.anchor)))throw Error(`${meta.name} 的端口 ${p.name} 连接到不存在的引脚`);
  const c = circuitConnections(body,meta.ports.map(p=>p.anchor)), nets = meta.ports.map(p=>c.pinNodes[pinKey(p.anchor)]);
  if(new Set(nets).size!==nets.length)throw Error(`${meta.name} 的多个端口连接到同一内部网络，请合并为一个端口`);
  return {...meta,...body};
 });
 const completed = new Map(definitions.map(d=>[d.id,d]));
 const visit = (id:string,path:string[]):number => { if(path.includes(id))throw Error('子电路不能循环引用');if(path.length>=6)throw Error('子电路层次最多 6 层');const d=completed.get(id)!;let total=0;for(const c of d.devices){total+=c.kind==='X'?visit(c.cell!,[...path,id]):1;if(total>512)throw Error('子电路展开后超过 512 个器件');}return total; };
 for(const d of definitions){visit(d.id,[]);for(const child of d.devices)if(child.instanceValues)effectiveCell(completed.get(child.cell!)!,child);const c=circuitConnections(d,d.ports.map(p=>p.anchor));if(c.errors.length)throw Error(`${d.name} 内部连接：${c.errors.join('；')}`);}
 return definitions;
}
export function validateSchematic(raw: unknown): Schematic {
 const r = record(raw);
 if (r.format !== 'signal-lab-schematic' || ![1,2,3,4].includes(r.version as number)) throw Error('不支持的电路文件版本');
 const definitions = validateSubcircuitDefinitions(r.definitions || []), body = validateBody(r,new Map(definitions.map(d=>[d.id,d]))), devices = body.devices;
 const a = record(r.analysis), kind = text(a.kind) as Analysis['kind'];
 if (!['op', 'dc', 'ac', 'tran'].includes(kind)) throw Error('分析类型无效');
 const analysis: Analysis = { kind, source: text(a.source), start: text(a.start), stop: text(a.stop), step: text(a.step), points: text(a.points), duration: text(a.duration), maxStep: text(a.maxStep) };
 // All fields are numeric even when inactive, preventing dormant malformed values on import.
 for (const key of ['start', 'stop', 'step', 'points', 'duration', 'maxStep'] as const) parseEngineering(analysis[key]);
 if (kind === 'dc') { const start = numeric(analysis.start), stop = numeric(analysis.stop), step = numeric(analysis.step); if (!devices.some(d => d.id === analysis.source && ['V', 'I'].includes(d.kind))) throw Error('请选择 DC 扫描的独立源'); if (!step || (stop - start) / step <= 0 || (stop - start) / step > 10000) throw Error('DC 扫描步长方向错误或超过 10001 点'); }
 if (kind === 'ac') { const start = numeric(analysis.start, 1e-6, 1e12), stop = numeric(analysis.stop, 1e-6, 1e12), points = numeric(analysis.points, 1, 200); if (stop <= start || !Number.isInteger(points) || Math.ceil(Math.log10(stop / start) * points) > 10000) throw Error('AC 频率范围或每十倍频点数无效'); }
 if (kind === 'tran') { const stop = numeric(analysis.duration, 1e-12, 100), step = numeric(analysis.maxStep, 1e-12, 100); if (step > stop || stop / step > 20000) throw Error('TRAN 最大步长应小于停止时间，且停止时间/步长不能超过 20000'); }
 const byId = new Map(definitions.map(d=>[d.id,d]));
 for (const device of devices) if (device.instanceValues) effectiveCell(byId.get(device.cell!)!,device);
 const count = (d:Device):number => d.kind==='X'?byId.get(d.cell!)!.devices.reduce((s,c)=>s+count(c),0):1;
 if(devices.reduce((s,d)=>s+count(d),0)>512)throw Error('电路展开后最多 512 个器件');
 const temperatureC=r.temperatureC===undefined?27:r.temperatureC;
 if(typeof temperatureC!=='number'||!Number.isFinite(temperatureC)||temperatureC < -55||temperatureC > 150)throw Error('温度应在 -55 到 150 °C 之间');
 let mosOverrides:Record<string,MosModelOverride>|undefined;
 if(r.mosOverrides!==undefined){
  if(r.version!==4)throw Error('独立 MOS 模型参数需要电路格式 4，避免旧版本忽略失配');
  const paths=new Set<string>();const visit=(list:Device[],prefix:string[])=>{for(const d of list){const p=[...prefix,d.id];if(d.kind==='NMOS'||d.kind==='PMOS')paths.add(p.join('/'));if(d.kind==='X')visit(byId.get(d.cell!)!.devices,p);}};visit(devices,[]);
  const overrides=record(r.mosOverrides);if(Object.keys(overrides).length>512)throw Error('独立模型最多 512 个 MOS 实例');mosOverrides={};
  for(const [path,value]of Object.entries(overrides)){if(!paths.has(path))throw Error('独立模型指向不存在的 MOS 实例：'+path);const v=record(value),o:MosModelOverride={};if(Object.keys(v).some(k=>!['vto','kp'].includes(k)))throw Error('仅支持 VTO 与 KP 教学模型参数');for(const k of ['vto','kp'] as const)if(v[k]!==undefined){const n=v[k];if(typeof n!=='number'||!Number.isFinite(n)||(k==='vto'?Math.abs(n)>2:n<=0||n>.01))throw Error(`${path} 的 ${k} 超出范围（VTO ±2 V，KP (0, 0.01] A/V²）`);o[k]=n;}if(!Object.keys(o).length)throw Error('独立模型参数为空');mosOverrides[path]=o;}
 }
 return { format: 'signal-lab-schematic', version: r.version===4?4:3, title: text(r.title, 100), ...body, definitions, analysis, temperatureC,...(mosOverrides?{mosOverrides}:{}) };
}
export type ConnectionMarker = {
 kind?: 'unconnected';
 message: string;
 anchors: Terminal[];
};
export function circuitConnections(graph: CircuitBody, ports: Terminal[] = [], includeWiredGroups = false) {
 const parent = new Map<string, string>(), counts = new Map<string, number>();
 for (const d of graph.devices) for (const p of localPins(d)) parent.set(pinKey({ device: d.id, pin: p.pin }), pinKey({ device: d.id, pin: p.pin }));
 const find = (k: string): string => { const p = parent.get(k)!; if (p === k) return k; const root = find(p); parent.set(k, root); return root; };
 const join = (a: string, b: string) => parent.set(find(a), find(b));
 for (const w of graph.wires) { const a = pinKey(w.a), b = pinKey(w.b); join(a, b); counts.set(a, (counts.get(a) || 0) + 1); counts.set(b, (counts.get(b) || 0) + 1); }
 // Capture drawn connections before labels and ground symbols join separate wire groups.
 const wiredGroups = includeWiredGroups ? new Map(Array.from(parent.keys(), key => [key, find(key)])) : undefined;
 const labels = graph.labels || [], groups = new Map<string, string[]>();
 for (const l of labels) { const name = l.name.toLowerCase(), keys = groups.get(name) || []; keys.push(pinKey(l.anchor)); groups.set(name, keys); }
 for (const keys of groups.values()) { for (const key of keys.slice(1)) join(keys[0], key); if (new Set(keys).size > 1) keys.forEach(k => counts.set(k, (counts.get(k) || 0) + 1)); }
 const grounds = [...graph.devices.filter(d => d.kind === 'GND').map(d => `${d.id}:p`), ...labels.filter(l => ['0', 'gnd'].includes(l.name.toLowerCase())).map(l => pinKey(l.anchor))];
 for (const g of grounds.slice(1)) join(grounds[0], g);
 const names = new Map<string, string>(), nodes: string[] = [], pinNodes: Record<string, string> = {}, errors: string[] = [], warnings: string[] = [];
 const markers: ConnectionMarker[] = [];
 function issue(message: string, anchors: Terminal[] = [], kind?: ConnectionMarker['kind']) {
  errors.push(message);
  markers.push({message,...(kind?{kind}:{}),anchors:[...new Map(anchors.map(p=>[pinKey(p),p])).values()]});
 }
 if (grounds.length) names.set(find(grounds[0]), '0');
 else if (!ports.length) issue('缺少 GND：请放置地并连接参考节点。');
 for (const label of labels) {
  const root = find(pinKey(label.anchor)), existing = names.get(root);
  if (existing === '0') continue;
  if (!existing) names.set(root, label.name);
  else if (existing.toLowerCase() !== label.name.toLowerCase()) {
   const conflicts = labels.filter(l => find(pinKey(l.anchor)) === root);
   issue('同一网络同时标为 '+existing+' / '+label.name+'，请统一 Label', conflicts.map(l => l.anchor));
  }
 }
 const reserved = new Set(labels.map(l => l.name.toLowerCase())); let autoIndex = 0;
 for (const [k] of parent) { const root = find(k); if (!names.has(root)) { let n: string; do { n = `n${++autoIndex}`; } while (reserved.has(n)); names.set(root, n); } const name = names.get(root)!; pinNodes[k] = name; if (name !== '0' && !nodes.includes(name)) nodes.push(name); }
 const exposed = new Set([...ports.map(pinKey), ...labels.filter(l=>['0','gnd'].includes(l.name.toLowerCase())).map(l=>pinKey(l.anchor))]);
 for (const d of graph.devices) for (const p of localPins(d)) if (!counts.has(`${d.id}:${p.pin}`) && !exposed.has(`${d.id}:${p.pin}`) && !(d.kind==='X'&&labels.some(l=>pinKey(l.anchor)===`${d.id}:${p.pin}`))) issue(`${d.id}.${p.pin.toUpperCase()} 未连接`,[{device:d.id,pin:p.pin}],'unconnected');
 if (!graph.devices.some(d => !['GND', 'J'].includes(d.kind))) errors.push('请先放置并连接器件。');
 for(const d of graph.devices.filter(d=>d.kind==='V'||d.kind==='I'))if(pinNodes[`${d.id}:p`]===pinNodes[`${d.id}:n`])issue(`${d.id} 的正负端短接。`,[{device:d.id,pin:'p'},{device:d.id,pin:'n'}]);
 // A disconnected island can be detected before invoking the solver. This does not prove a DC path.
 const reachable = new Set([...grounds.map(g => pinNodes[g]),...ports.map(p=>pinNodes[pinKey(p)])]);
 for (let pass = 0; pass < graph.devices.length; pass++) for (const d of graph.devices) { const nets = localPins(d).map(p => pinNodes[`${d.id}:${p.pin}`]); if (nets.some(n => reachable.has(n))) nets.forEach(n => reachable.add(n)); }
 if (nodes.some(n => !reachable.has(n))) {
  const floating = graph.devices.flatMap(d => localPins(d)
   .filter(p => !reachable.has(pinNodes[pinKey({device:d.id,pin:p.pin})]))
   .map(p => ({device:d.id,pin:p.pin})));
  issue('电路存在完全悬浮的网络，请连接地参考。', floating);
 }
 warnings.push('连线交叉不相连；用连接点 J 或同一引脚建立分支。MOS 的 B 端必须显式连接。');
 if (labels.length) warnings.push('同名 Label（不区分大小写）在本电路中直接相连；0 / GND 为地。Label 与引脚/导线绑定，移动文字不会改变连接。');
 if (graph.devices.some(d => d.kind === 'S')) warnings.push('S 为电压控制的电阻开关教学模型；不包含 MOS 电荷注入、时钟馈通与体效应。');
 if (graph.devices.some(d => ['NMOS', 'PMOS'].includes(d.kind))) warnings.push('MOS 使用内置 LEVEL=1 教学模型，非工艺 PDK；包含简化结电容及栅重叠电容。');
 return { nodes,pinNodes,errors:[...new Set(errors)],warnings,wiredGroups,markers };
}
export function compileSchematic(input: Schematic) {
 const graph=validateSchematic(input), c=circuitConnections(graph), {nodes,pinNodes}=c,errors=[...c.errors],warnings=[...c.warnings];
 if(nodes.length>48)errors.push('顶层最多 48 个非地节点。');
 if(!nodes.length)errors.push('请至少保留一个非地测量节点。');
 const markers = c.markers;
 const definitions=graph.definitions||[], byId=new Map(definitions.map(d=>[d.id,d])), used:SubcircuitDefinition[]=[], visited=new Set<string>();
 const variants = new Map<Device,SubcircuitDefinition>(), usedNames = new Set(definitions.map(d=>d.id.toLowerCase()));
 let variantNumber = 0;
 function definitionOf(instance: Device): SubcircuitDefinition {
  const original = byId.get(instance.cell!)!;
  if (!instance.instanceValues) return original;
  const known = variants.get(instance);
  if (known) return known;
  let id: string;
  do { id = 'sl_instance_'+(++variantNumber); } while (usedNames.has(id));
  usedNames.add(id);
  const variant = { ...effectiveCell(original,instance), id };
  variants.set(instance,variant);
  return variant;
 }
 function visit(instance:Device){const def=definitionOf(instance);if(visited.has(def.id))return;visited.add(def.id);for(const d of def.devices)if(d.kind==='X')visit(d);used.push(def);}
 for(const d of graph.devices)if(d.kind==='X')visit(d);
 if(graph.analysis.kind==='ac'&&![...graph.devices,...used.flatMap(d=>d.devices)].some(d=>['V','I'].includes(d.kind)&&parseEngineering(d.values.ac)>0))errors.push('AC 分析需要至少一个源的 AC 幅度大于 0。');
 const elementName=(d:Device)=>`${d.kind==='NMOS'||d.kind==='PMOS'?'M':d.kind}_${d.id}`,num=(s:string)=>String(parseEngineering(s));
 function emit(body:CircuitBody,connections:ReturnType<typeof circuitConnections>,node:(n:string)=>string,alias?:(d:Device)=>string,model?:(d:Device)=>string){
  const lines:string[]=[];
  for(const d of body.devices){
   if(d.kind==='GND'||d.kind==='J')continue;
   const n=(pin:string)=>node(connections.pinNodes[`${d.id}:${pin}`]),v=d.values,name=alias?alias(d):elementName(d);
   if(d.kind==='X'){const def=definitionOf(d);lines.push(`${name} ${def.ports.map(p=>n(p.name)).join(' ')} SC_${def.id}`);}
   else if(['R','C','L'].includes(d.kind))lines.push(`${name} ${n('p')} ${n('n')} ${num(v.value)}`);
   // W is per finger. MOS1 has no native nf: fold fingers into W, retain native parallel multiplier M.
   else if(d.kind==='NMOS'||d.kind==='PMOS')lines.push(`* ${name}: W_per_finger=${num(v.w)} L=${num(v.l)} nf=${num(v.nf)} m=${num(v.m)}`,`${name} ${['d','g','s','b'].map(n).join(' ')} ${model?model(d):d.kind==='NMOS'?'EDU_N':'EDU_P'} W=${parseEngineering(v.w)*parseEngineering(v.nf)} L=${num(v.l)} M=${num(v.m)}`);
   else if(d.kind==='S'){const sw=alias?name:d.id;lines.push(`${name} ${['p','n','cp','cn'].map(n).join(' ')} SW_${sw}`);lines.push(`.model SW_${sw} SW(RON=${num(v.ron)} ROFF=${num(v.roff)} VT=${num(v.vt)} VH=${num(v.vh)})`);}
   else{const wave=v.wave==='PULSE'?`PULSE(${['low','high','delay','rise','fall','width','period'].map(k=>num(v[k])).join(' ')})`:v.wave==='SIN'?`SIN(${num(v.dc)} ${num(v.amplitude)} ${num(v.frequency)})`:'';lines.push(`${name} ${n('p')} ${n('n')} DC ${num(v.dc)} AC ${num(v.ac)} ${num(v.phase)} ${wave}`);}
  }
  return lines;
 }
 const blocks:string[]=[];
 for(const def of used){
  const dc=circuitConnections(def,def.ports.map(p=>p.anchor)),map=new Map(def.ports.map(p=>[dc.pinNodes[pinKey(p.anchor)],`P_${p.name}`]));
  errors.push(...dc.errors.map(e=>`${def.library}/${def.name}: ${e}`));warnings.push(...dc.warnings);
  const node=(n:string)=>map.get(n)||(n==='0'?'0':`N_${n}`);
  blocks.push(`* ${def.name}`,`.subckt SC_${def.id} ${def.ports.map(p=>`P_${p.name}`).join(' ')}`,...emit(def,dc,node),`.ends SC_${def.id}`);
 }
 if(used.length)warnings.push(Object.keys(graph.mosOverrides||{}).length?'独立统计模型按实例展开，保留原始层次路径与端口映射。':'子电路通过 .SUBCKT / X 实例调用；内部普通网络与 Label 只在该实例内有效，端口按定义顺序映射。');
 const flat=!!Object.keys(graph.mosOverrides||{}).length,flatNames=new Map<string,string>(),overrideModels:string[]=[];
 const reservedNames=new Set(graph.devices.map(d=>elementName(d).toLowerCase()));
 let flatIndex=0;
 function flatten(body:CircuitBody,connections:ReturnType<typeof circuitConnections>,node:(n:string)=>string,hierarchy:string[]=[],path:string[]=[]):string[]{
  const lines:string[]=[];
  for(const d of body.devices){const p=[...path,d.id],key=p.join('/'),n=(pin:string)=>node(connections.pinNodes[`${d.id}:${pin}`]);
   if(d.kind==='X'){const def=definitionOf(d),dc=circuitConnections(def,def.ports.map(p=>p.anchor)),h=[...hierarchy,elementName(d).toLowerCase()],ports=new Map(def.ports.map(p=>[dc.pinNodes[pinKey(p.anchor)],n(p.name)]));lines.push(...flatten(def,dc,local=>ports.get(local)||(local==='0'?'0':`${h.join('.')}.n_${local}`),h,p));continue;}
   const i=flatIndex++,prefix=d.kind==='NMOS'||d.kind==='PMOS'?'M':d.kind;let name=elementName(d);
   if(hierarchy.length){const base=`${prefix}_F_${i}`;name=base;let suffix=0;while(reservedNames.has(name.toLowerCase()))name=base+'_'+(++suffix);reservedNames.add(name.toLowerCase());}
   flatNames.set(key,name.toLowerCase());const o=graph.mosOverrides?.[key];let model=d.kind==='PMOS'?'EDU_P':'EDU_N';
   if(o&&(d.kind==='NMOS'||d.kind==='PMOS')){const base=educationalMosParameters[d.kind];model=`EDU_MC_${i}`;overrideModels.push(`.model ${model} ${d.kind} (LEVEL=1 VTO=${o.vto??base.vto} KP=${o.kp??base.kp} LAMBDA=0.04 GAMMA=0.4 PHI=0.7 TOX=10n CGSO=200p CGDO=200p CBD=2f CBS=2f)`);}
   lines.push(...emit({devices:[d],wires:[]},connections,node,()=>name,()=>model));
  }return lines;
 }
 const elements=flat?flatten(graph,c,n=>n):emit(graph,c,n=>n),a=graph.analysis;
 const command = a.kind === 'op' ? 'op' : a.kind === 'dc' ? `dc ${elementName(graph.devices.find(d => d.id === a.source)!)} ${num(a.start)} ${num(a.stop)} ${num(a.step)}` : a.kind === 'ac' ? `ac dec ${num(a.points)} ${num(a.start)} ${num(a.stop)}` : `tran ${num(a.maxStep)} ${num(a.duration)} 0 ${num(a.maxStep)}`;
 const vectors = nodes.map(n => `v(${n})`);
 const exports = a.kind === 'ac' ? nodes.flatMap(n => [`real(v(${n}))`, `imag(v(${n}))`]) : vectors;
 const models = ['.model EDU_N NMOS (LEVEL=1 VTO=0.45 KP=200u LAMBDA=0.04 GAMMA=0.4 PHI=0.7 TOX=10n CGSO=200p CGDO=200p CBD=2f CBS=2f)', '.model EDU_P PMOS (LEVEL=1 VTO=-0.45 KP=90u LAMBDA=0.04 GAMMA=0.4 PHI=0.7 TOX=10n CGSO=200p CGDO=200p CBD=2f CBS=2f)'];
 const mosDevices: MosInstance[] = [],noiseDevices:{path:string;spiceName:string;kind:string}[]=[];
 function collectMos(body:CircuitBody, connections:ReturnType<typeof circuitConnections>, node:(n:string)=>string, hierarchy:string[]=[], path:string[]=[]){
  for(const d of body.devices){
   const n=(pin:string)=>node(connections.pinNodes[`${d.id}:${pin}`]);
   if(d.kind==='NMOS'||d.kind==='PMOS'){const key=[...path,d.id].join('/');mosDevices.push({path:key,spiceName:flat?flatNames.get(key)!:(hierarchy.length?`m.${hierarchy.join('.')}.${elementName(d)}`:elementName(d)).toLowerCase(),device:d,nodes:{d:n('d'),g:n('g'),s:n('s'),b:n('b')}});}
   if(d.kind==='R'||d.kind==='NMOS'||d.kind==='PMOS'){const key=[...path,d.id].join('/');noiseDevices.push({path:key,spiceName:flat?flatNames.get(key)!:(hierarchy.length?`${d.kind==='R'?'r':'m'}.${hierarchy.join('.')}.${elementName(d)}`:elementName(d)).toLowerCase(),kind:d.kind});}
   if(d.kind==='X'){
    const def=definitionOf(d), dc=circuitConnections(def,def.ports.map(p=>p.anchor)),nextHierarchy=[...hierarchy,elementName(d).toLowerCase()];
    const ports=new Map(def.ports.map(p=>[dc.pinNodes[pinKey(p.anchor)],n(p.name)]));
    collectMos(def,dc,local=>ports.get(local)||(local==='0'?'0':`${nextHierarchy.join('.')}.n_${local}`),nextHierarchy,[...path,d.id]);
   }
  }
 }
 collectMos(graph,c,n=>n);
 // wrdata v(0) is invalid in ngspice. Use a real voltage vector times zero for ground.
 const voltage=(n:string)=>n==='0'?`(0*v(${nodes[0]}))`:`v(${n})`;
 // Intermediate vectors avoid wrdata parsing a following parenthesis as a function call.
 const mosExports=mosDevices.flatMap((d,i)=>[
  `let __sl_op_vgs = ${voltage(d.nodes.g)} - ${voltage(d.nodes.s)}`,
  `let __sl_op_vds = ${voltage(d.nodes.d)} - ${voltage(d.nodes.s)}`,
  `let __sl_op_vbs = ${voltage(d.nodes.b)} - ${voltage(d.nodes.s)}`,
  `wrdata mos-${i}.dat ${mosOpFields.map(k=>['vgs','vds','vbs'].includes(k)?`__sl_op_${k}`:`@${d.spiceName}[${k}]`).join(' ')}`,
 ]);
 const currentSources=graph.devices.filter(d=>d.kind==='V').map(d=>({id:d.id,vector:`i(${elementName(d)})`}));
 const currentExports=a.kind==='ac'?currentSources.flatMap(s=>[`real(${s.vector})`,`imag(${s.vector})`]):currentSources.map(s=>s.vector);
 const opCommands = vectors.length ? ['op', `wrdata operating.dat ${vectors.join(' ')}`, ...mosExports,...(currentSources.length?[`wrdata source-op.dat ${currentSources.map(s=>s.vector).join(' ')}`]:[])] : [];
 const netlist = ['* Signal Lab graphical schematic', ...elements, ...models,...(flat?overrideModels:blocks), `.temp ${graph.temperatureC}`, '.options reltol=1e-4 abstol=1e-12 numdgt=12', '.control', 'set noaskquit', 'set wr_singlescale', 'set wr_vecnames', 'set numdgt=15', ...opCommands, command, `wrdata wave.dat ${exports.join(' ')}`,...(currentSources.length?[`wrdata source-wave.dat ${currentExports.join(' ')}`]:[]), 'quit', '.endc', '.end', ''].join('\n');
 return { graph, netlist, nodes, pinNodes, markers, mosDevices, noiseDevices, currentSources, errors: [...new Set(errors)], warnings:[...new Set(warnings)] };
}
export function schematicExample(name: 'rc' | 'mos' | 'inverter' | 'blank'): Schematic {
 const graph: Schematic = { format: 'signal-lab-schematic', version: 3, title: name === 'rc' ? 'RC 低通与阶跃建立' : name === 'mos' ? 'NMOS 共源放大器' : name === 'inverter' ? 'CMOS 反相器' : '我的电路', devices: [], wires: [], labels: [], definitions:[], analysis: { ...defaultAnalysis } };
 const add = (kind: DeviceKind, id: string, x: number, y: number, values = {}, rotation = 0) => { const d = newDevice(kind, id, x, y); d.rotation = rotation; Object.assign(d.values, values); graph.devices.push(d); };
 const wire = (a: string, ap: string, b: string, bp: string) => graph.wires.push({ id: `w${graph.wires.length + 1}`, a: { device: a, pin: ap }, b: { device: b, pin: bp } });
 if (name === 'blank') return graph;
 add('GND', 'G1', 260, 400);
 if (name === 'rc') {
  add('V', 'V1', 260, 220, { ac: '1', wave: 'PULSE', high: '1', delay: '5u', width: '100u', period: '200u' }); add('R', 'R1', 440, 180, {}, 90); add('C', 'C1', 600, 260);
  wire('V1', 'p', 'R1', 'n'); wire('R1', 'p', 'C1', 'p'); wire('C1', 'n', 'G1', 'p'); wire('V1', 'n', 'G1', 'p');
 } else {
  add('V', 'VDD', 720, 220, { dc: '1.8' }); add('V', 'VIN', 220, 240, { dc: '0.75', ac: '1', wave: name === 'mos' ? 'SIN' : 'PULSE', amplitude: '10m', high: '1.8', delay: '1u' });
  add('NMOS', 'MN1', 460, 300); wire('VIN', 'n', 'G1', 'p'); wire('VDD', 'n', 'G1', 'p'); wire('VIN', 'p', 'MN1', 'g'); wire('MN1', 's', 'G1', 'p'); wire('MN1', 'b', 'G1', 'p');
  if (name === 'mos') { add('R', 'RD', 460, 160, { value: '10k' }); wire('VDD', 'p', 'RD', 'p'); wire('RD', 'n', 'MN1', 'd'); graph.analysis = { ...defaultAnalysis, kind: 'ac', start: '10', stop: '1g' }; }
  else { add('PMOS', 'MP1', 460, 140, {}, 180); wire('MP1', 's', 'VDD', 'p'); wire('MP1', 'b', 'VDD', 'p'); wire('MP1', 'g', 'VIN', 'p'); wire('MP1', 'd', 'MN1', 'd'); graph.analysis = { ...defaultAnalysis, kind: 'dc', source: 'VIN' }; }
 }
 return graph;
}
