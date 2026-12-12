import { deviceNames, localPins, parseEngineering, pinKey } from '../schematic';
import type { Device, NetLabel, Terminal, Wire } from '../schematic';
import { formatMosValue } from '../schematicMos';

function quantity(raw: string, unit: string) {
  try { return formatMosValue(parseEngineering(raw), unit, 12); }
  catch { return raw || '—'; }
}

function deviceParameters({ kind, values: v, symbol }: Device): string[] {
  switch (kind) {
    case 'R': return [quantity(v.value, 'Ω')];
    case 'C': return [quantity(v.value, 'F')];
    case 'L': return [quantity(v.value, 'H')];
    case 'NMOS':
    case 'PMOS':
      return [`W ${quantity(v.w, 'm')}`, `L ${quantity(v.l, 'm')}`, `nf ${v.nf ?? '1'}`, `m ${v.m ?? '1'}`];
    case 'V':
    case 'I': {
      const unit = kind === 'V' ? 'V' : 'A';
      const fields = [`DC ${quantity(v.dc, unit)}`, `AC ${quantity(v.ac, unit)}`];
      if (v.wave === 'PULSE') fields.push(`脉冲 ${quantity(v.low, unit)} → ${quantity(v.high, unit)}`, `周期 ${quantity(v.period, 's')}`);
      if (v.wave === 'SIN') fields.push(`正弦 ${quantity(v.amplitude, unit)} · ${quantity(v.frequency, 'Hz')}`);
      return fields;
    }
    case 'S': return [`Ron ${quantity(v.ron, 'Ω')}`, `Roff ${quantity(v.roff, 'Ω')}`, `Vt ${quantity(v.vt, 'V')}`];
    case 'X': return symbol ? [symbol.name, `${symbol.ports.length} 个端口`] : [];
    case 'GND':
    case 'J': return [];
  }
}

const terminalName = (t: Terminal) => `${t.device}.${t.pin.toUpperCase()}`;

export function SchematicSelectionInfo({ device, pin: selectedPin, wire, label, pinNodes, namedWire, deviceCount }: {
  device?: Device;
  pin?: string;
  wire?: Wire;
  label?: NetLabel;
  pinNodes: Record<string, string>;
  namedWire: boolean;
  deviceCount: number;
}) {
  let caption = '选中对象';
  let name = '';
  const details: string[] = [];
  let pinDetails = '';
  const anchor = wire?.a ?? label?.anchor;
  if (anchor) {
    const net = pinNodes[pinKey(anchor)];
    caption = '网络';
    name = net ?? '待解析';
    if (net === '0') details.push('地网');
    else if (net) details.push(namedWire || label ? '标签命名' : '自动命名');
    if (wire) details.push(`${terminalName(wire.a)} ↔ ${terminalName(wire.b)}`);
    else if (label) details.push(`标签 ${label.name} · ${terminalName(anchor)}`);
  } else if (device) {
    caption = deviceNames[device.kind];
    name = device.id;
    if (deviceCount > 1) details.push(`已选 ${deviceCount} 个器件`);
    details.push(...deviceParameters(device));
    for (const { pin } of localPins(device)) {
      const pinName = device.kind === 'X' ? pin : pin.toUpperCase();
      const mapping = `${pinName} → ${pinNodes[pinKey({ device: device.id, pin })] ?? '待解析'}`;
      if (pin === selectedPin) pinDetails = mapping;
      else details.push(mapping);
    }
  }
  return <div className="sch-selection-info" role="status" aria-label="选中对象信息" aria-atomic="true">
    <span className="sch-selection-kind">{caption}</span>
    {name && <strong>{name}</strong>}
    <div className="sch-selection-details" key={name + pinDetails}>
      {pinDetails && <span className="sch-selected-pin">选中引脚 {pinDetails}</span>}
      {name ? details.map((field, i) => <span key={i}>{field}</span>) : '点击导线查看网络名，点击器件查看参数'}
    </div>
  </div>;
}
