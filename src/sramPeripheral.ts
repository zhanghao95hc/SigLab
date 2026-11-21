import type { CourseMosSnapshot } from './courseMos.ts';
import { instrumentCourseMos } from './courseMos.ts';
export type SramBench = 'precharge' | 'write' | 'sense';
import type { NodeWaveform } from './spiceTypes.ts';
export const peripheralNodeNames = (bench: SramBench) => bench === 'write' ? ['p0', 'n0', 'p1', 'n1', 'eb'] : bench === 'sense' ? ['x', 'xb', 'tail'] : [];
export type SramPeripheralConfig = { bench: SramBench; vdd: number; load: number; width: number; diff: number; offset: number; sae: number; precharge: number; data: number };
export const peripheralDefaults: SramPeripheralConfig = { bench: 'precharge', vdd: 1.8, load: 100, width: 4, diff: 50, offset: 0, sae: 1.2, precharge: 1, data: 1 };
export const peripheralBounds = { vdd: [1, 2], load: [20, 500], width: [.5, 8], diff: [-100, 100], offset: [-50, 50], sae: [.2, 1.8], precharge: [0, 1], data: [0, 1] };
export function validatePeripheral(input: unknown): SramPeripheralConfig {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('辅助电路配置无效');
  const value = input as Record<string, unknown>;
  if (Object.keys(value).some(k => !Object.keys(peripheralDefaults).includes(k)) || !['precharge', 'write', 'sense'].includes(String(value.bench))) throw new Error('辅助电路类型或字段无效');
  for (const [key, [min, max]] of Object.entries(peripheralBounds)) {
    const x = value[key];
    if (typeof x !== 'number' || !Number.isFinite(x) || x < min || x > max || (['precharge', 'data'].includes(key) && !Number.isInteger(x))) throw new Error('辅助电路参数超出范围：' + key);
  }
  return { ...value } as SramPeripheralConfig;
}
// ns, output A/B, enable, input A/B, delivered supply current in A.
export type PeripheralRow = [number, number, number, number, number, number, number];
export type PeripheralMeasurement = { outputA: number; outputB: number; bit: number | null; delayNs: number | null; peakUa: number; energyPj: number; inputDiffMv: number; deadlineNs: number };
export type PeripheralResult = { mosSnapshot?:CourseMosSnapshot; config: SramPeripheralConfig; waveform: PeripheralRow[]; nodes?: NodeWaveform; measurement: PeripheralMeasurement; refinementMv: number; netlist: string; log: string; at: string; engine: string };
export function peripheralAt(rows: PeripheralRow[], time: number): PeripheralRow {
  const i = rows.findIndex(r => r[0] >= time);
  if (i <= 0) return i === 0 ? rows[0] : rows.at(-1)!;
  const a = rows[i - 1], b = rows[i], f = (time - a[0]) / (b[0] - a[0]);
  return a.map((x, k) => k === 0 ? time : x + f * (b[k] - x)) as PeripheralRow;
}
export function measurePeripheral(rows: PeripheralRow[], c: SramPeripheralConfig): PeripheralMeasurement {
  const deadlineNs = c.bench === 'sense' ? c.sae + .5 : c.bench === 'write' ? 1.1 : 1.2;
  const last = peripheralAt(rows, deadlineNs);
  const bitAt = (r: PeripheralRow) => r[1] >= .8 * c.vdd && r[2] <= .2 * c.vdd ? 0 : r[2] >= .8 * c.vdd && r[1] <= .2 * c.vdd ? 1 : null;
  const bit = c.bench === 'sense' ? bitAt(last) : c.bench === 'write' ? last[1] >= .8 * c.vdd && last[2] <= .2 * c.vdd ? 1 : last[2] >= .8 * c.vdd && last[1] <= .2 * c.vdd ? 0 : null : null;
  const start = c.bench === 'sense' ? c.sae + .01 : .21;
  const valid = (r: PeripheralRow) => c.bench === 'sense' ? bit !== null && bitAt(r) === bit : c.bench === 'write' ? (c.data ? r[1] >= .8 * c.vdd && r[2] <= .2 * c.vdd : r[2] >= .8 * c.vdd && r[1] <= .2 * c.vdd) : c.precharge ? Math.min(r[1], r[2]) >= .99 * c.vdd : Math.abs(r[1] - r[2]) <= .01 * c.vdd;
  // Require all subsequent points through the measurement deadline to remain valid.
  const window = [peripheralAt(rows, start), ...rows.filter(r => r[0] > start && r[0] < deadlineNs), last];
  let index = window.length - 1;
  while (index >= 0 && valid(window[index])) index--;
  const delayNs = index < window.length - 1 ? window[index + 1][0] - start : null;
  let energyPj = 0;
  for (let i = 1; i < rows.length; i++) energyPj += c.vdd * (rows[i][6] + rows[i - 1][6]) / 2 * (rows[i][0] - rows[i - 1][0]) * 1e3;
  return { outputA: last[1], outputB: last[2], bit, delayNs, peakUa: Math.max(0, ...rows.map(r => r[6])) * 1e6, energyPj, inputDiffMv: (last[4] - last[5]) * 1000, deadlineNs };
}
function buildmakePeripheralNetlist(input: SramPeripheralConfig, stepPs = 2) {
  const c = validatePeripheral(input);
  if (![1, 2].includes(stepPs)) throw new Error('最大步长须为 1 或 2 ps');
  const v = c.vdd, w = c.width, n = (x: number) => Number(x.toFixed(8)) + 'n';
  let devices: string, controls: string, initial: string;
  if (c.bench === 'precharge') {
    controls = `VEN en 0 PWL(0 ${v} .2n ${v} .22n 0 1.2n 0 1.22n ${v})\nVIN1 in1 0 ${c.precharge ? 0 : v}\nVIN2 in2 0 0`;
    devices = `MPL a ${c.precharge ? 'en' : 'in1'} vdd vdd P W=${w}u L=1u\nMPR b ${c.precharge ? 'en' : 'in1'} vdd vdd P W=${w}u L=1u\nMEQ a en b vdd P W=${w}u L=1u`;
    initial = `v(a)=${.2 * v} v(b)=${.7 * v}`;
  } else if (c.bench === 'write') {
    controls = `VEN en 0 PWL(0 0 .2n 0 .22n ${v} 1.2n ${v} 1.22n 0)\nVEB eb 0 PWL(0 ${v} .2n ${v} .22n 0 1.2n 0 1.22n ${v})\nVIN1 in1 0 ${c.data * v}\nVIN2 in2 0 ${(1 - c.data) * v}`;
    devices = ['a', 'b'].map((out, i) => {
      const gate = i ? 'in1' : 'in2';
      return `MPEN${i} p${i} eb vdd vdd P W=${2 * w}u L=1u\nMPD${i} ${out} ${gate} p${i} vdd P W=${2 * w}u L=1u\nMND${i} ${out} ${gate} n${i} 0 N W=${w}u L=1u\nMNEN${i} n${i} en 0 0 N W=${w}u L=1u`;
    }).join('\n');
    initial = `v(a)=${(1 - c.data) * v} v(b)=${c.data * v}`;
  } else {
    const cm = .7 * v, d = c.diff / 2000;
    controls = `VEN en 0 PWL(0 0 ${n(c.sae)} 0 ${n(c.sae + .02)} ${v})\nVIN1 in1 0 PWL(0 ${cm} .8n ${cm} .82n ${cm + d})\nVIN2 in2 0 PWL(0 ${cm} .8n ${cm} .82n ${cm - d})`;
    devices = `MPA a b vdd vdd P W=${2 * w}u L=1u\nMPB b a vdd vdd P W=${2 * w}u L=1u\nMNA a b x 0 N W=${w}u L=1u\nMNB b a xb 0 N W=${w}u L=1u\nMINA x in1 tail 0 NL W=${w}u L=1u\nMINB xb in2 tail 0 N W=${w}u L=1u\nMTAIL tail en 0 0 N W=${2 * w}u L=1u\nMRSA a en vdd vdd P W=${2 * w}u L=1u\nMRSB b en vdd vdd P W=${2 * w}u L=1u\nCX x 0 5f\nCXB xb 0 5f\nCT tail 0 5f`;
    initial = `v(a)=${v} v(b)=${v} v(x)=${.5 * v} v(xb)=${.5 * v} v(tail)=${.3 * v}`;
  }
  return `Signal Lab SRAM peripheral ${c.bench} / educational MOS testbench
* Independent testbench, not a complete SRAM column or process PDK.
* Sense input voltages are prescribed, no simulated bitline loading or kickback.
VDD vdd 0 ${v}
${controls}
${devices}
CA a 0 ${c.load}f
CB b 0 ${c.load}f
.model N NMOS(LEVEL=1 VTO=.4 KP=200u GAMMA=0 LAMBDA=0)
.model NL NMOS(LEVEL=1 VTO=${.4 + c.offset / 1000} KP=200u GAMMA=0 LAMBDA=0)
.model P PMOS(LEVEL=1 VTO=-.4 KP=100u GAMMA=0 LAMBDA=0)
.ic ${initial}
.options reltol=1e-7 abstol=1e-15 vntol=1e-9 chgtol=1e-20
.control
set noaskquit
set wr_singlescale
set wr_vecnames
tran ${stepPs}p 3n 0 ${stepPs}p uic
let idelivered = -i(VDD)
wrdata peripheral.dat v(a) v(b) v(en) v(in1) v(in2) idelivered
${peripheralNodeNames(c.bench).length ? 'wrdata peripheral-nodes.dat ' + peripheralNodeNames(c.bench).map(n => `v(${n})`).join(' ') : '* No additional internal nodes in this bench.'}
quit
.endc
.end
`;
}

export function makePeripheralNetlist(...args:Parameters<typeof buildmakePeripheralNetlist>){return instrumentCourseMos(buildmakePeripheralNetlist(...args),'tran');}
