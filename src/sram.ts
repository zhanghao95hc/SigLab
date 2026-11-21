import type { CourseMosSnapshot } from './courseMos.ts';
import type { Params, Point } from './models.ts';

export const sramSources = {
  harris: 'https://pages.hmc.edu/harris/class/e158/lect15-sram.pdf',
  davis: 'https://www.ece.ucdavis.edu/~ramirtha/EEC116/F11/lecture10.pdf',
};
export const sramDevice = { vt: .4, kn: 200e-6, kp: 100e-6, cellCap: 10e-15 };
export type SramRow = [number, number, number, number, number, number, number]; // ns, Q, QB, BL, BLB, WL, PRE
export type SramMeasurement = { finalBit: number | null; retained: boolean; lowRise: number; differential: number; readDelay: number | null; writeDelay: number | null; writeSucceeded: boolean };
export type SramSpiceResult = { measurementWaveform?:number[][]; mosSnapshot?:CourseMosSnapshot; params: Params; waveform: SramRow[]; controls: number[][]; currents: number[][]; vtc: number[][]; measurement: SramMeasurement; refinementMv: number; stepPs: number; halfStepPs: number; netlist: string; log: string; at: string; engine: string };

// Symmetric source/drain channel law, with no body effect, leakage or parasitic C.
export function sramChannel(a: number, b: number, gate: number, width: number, pmos = false): number {
  const vds = Math.abs(a - b), ov = (pmos ? Math.max(a, b) - gate : gate - Math.min(a, b)) - sramDevice.vt;
  if (ov <= 0 || vds === 0) return 0;
  const beta = (pmos ? sramDevice.kp : sramDevice.kn) * width;
  return Math.sign(a - b) * beta * (vds >= ov ? ov * ov / 2 : ov * vds - vds * vds / 2);
}
function bisect(f: (v: number) => number, vdd: number) {
  let low = 0, high = vdd;
  for (let i = 0; i < 50; i++) { const mid = (low + high) / 2; if (f(mid) > 0) low = mid; else high = mid; }
  return (low + high) / 2;
}
export function sramTransfer(p: Params, input: number, read = false) {
  return bisect(out => sramChannel(p.vdd, out, input, p.pu, true) - sramChannel(out, 0, input, p.pd) + (read ? sramChannel(p.vdd, out, p.vdd, p.pg) : 0), p.vdd);
}
export function sramTrip(p: Params) {
  return bisect(v => sramChannel(p.vdd, v, v, p.pu, true) - sramChannel(v, 0, v, p.pd), p.vdd);
}
export const sramEndNs = (p: Params) => 2.2 + p.pulse;
export function sramWordline(t: number, p: Params, mode = p.mode) {
  if (mode === 0 || t <= 1 || t >= 1.04 + p.pulse) return 0;
  if (t < 1.02) return p.vdd * (t - 1) / .02;
  return t <= 1.02 + p.pulse ? p.vdd : p.vdd * (1.04 + p.pulse - t) / .02;
}
function crossing(rows: SramRow[], fn: (r: SramRow) => number, threshold: number, end: number): number | null {
  const start = 1.01;
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1], b = rows[i];
    if (b[0] < start || b[0] > end) continue;
    const va = fn(a), vb = fn(b);
    if (vb >= threshold) return Math.max(start, va < threshold && vb > va ? a[0] + (b[0] - a[0]) * (threshold - va) / (vb - va) : b[0]) - start;
  }
  return null;
}
export function measureSram(rows: SramRow[], p: Params, mode = p.mode): SramMeasurement {
  if (!rows.length) throw new Error('SRAM 波形为空');
  const last = rows.at(-1)!;
  const finalBit = last[1] >= .8 * p.vdd && last[2] <= .2 * p.vdd ? 1 : last[1] <= .2 * p.vdd && last[2] >= .8 * p.vdd ? 0 : null;
  const active = rows.filter(r => r[0] >= 1.01 && r[0] <= 1.03 + p.pulse);
  const lowRise = Math.max(0, ...active.map(r => r[p.initial === 0 ? 1 : 2]));
  const lastActive = active.at(-1) || last;
  const differential = lastActive[3] - lastActive[4];
  const writeSucceeded = mode === 2 && finalBit === p.data;
  const writeDelay = mode === 2 && p.initial !== p.data && writeSucceeded ? crossing(rows, r => Math.min(p.data ? r[1] : p.vdd - r[1], p.data ? p.vdd - r[2] : r[2]), p.vdd / 2, 1.03 + p.pulse) : null;
  // Signed in the expected data direction: a large inverted signal is not a valid read.
  const readDelay = mode === 1 ? crossing(rows, r => (p.initial ? 1 : -1) * (r[3] - r[4]), p.sense / 1000, 1.03 + p.pulse) : null;
  return { finalBit, retained: finalBit === p.initial, lowRise, differential, readDelay, writeDelay, writeSucceeded };
}
export function simulateSramBehavior(p: Params, mode = p.mode, stepNs = .001) {
  const stop = sramEndNs(p), steps = Math.ceil(stop / stepNs), h = stop / steps;
  const clamp = (x: number) => Math.max(0, Math.min(p.vdd, x));
  const fixedBitlines = (t: number) => mode === 2 && t >= .9 && t <= 1.14 + p.pulse;
  const fix = (v: number[], t: number) => {
    const out = v.map(clamp);
    if (t < .8) { out[2] = p.vdd; out[3] = p.vdd; }
    else if (fixedBitlines(t)) { out[2] = p.data * p.vdd; out[3] = (1 - p.data) * p.vdd; }
    return out;
  };
  const derivative = (raw: number[], t: number) => {
    const [q, qb, bl, blb] = fix(raw, t), wl = sramWordline(t, p, mode);
    const ia = sramChannel(bl, q, wl, p.pg), ib = sramChannel(blb, qb, wl, p.pg);
    const scale = 1e-9 / sramDevice.cellCap, bitScale = 1e6 / p.cbl;
    return [(sramChannel(p.vdd, q, qb, p.pu, true) - sramChannel(q, 0, qb, p.pd) + ia) * scale,
      (sramChannel(p.vdd, qb, q, p.pu, true) - sramChannel(qb, 0, q, p.pd) + ib) * scale,
      t < .8 || fixedBitlines(t) ? 0 : -ia * bitScale, t < .8 || fixedBitlines(t) ? 0 : -ib * bitScale];
  };
  let state = [p.initial * p.vdd, (1 - p.initial) * p.vdd, p.vdd, p.vdd];
  const rows: SramRow[] = [[0, ...state, 0, p.vdd] as SramRow];
  for (let i = 1; i <= steps; i++) {
    const t = (i - 1) * h, k1 = derivative(state, t), k2 = derivative(state.map((v, j) => v + h * k1[j] / 2), t + h / 2);
    const k3 = derivative(state.map((v, j) => v + h * k2[j] / 2), t + h / 2), k4 = derivative(state.map((v, j) => v + h * k3[j]), t + h);
    state = fix(state.map((v, j) => v + h * (k1[j] + 2 * k2[j] + 2 * k3[j] + k4[j]) / 6), t + h);
    rows.push([i * h, ...state, sramWordline(i * h, p, mode), i * h < .8 ? p.vdd : 0] as SramRow);
  }
  return { rows, measurement: measureSram(rows, p, mode) };
}
export function sramModel(p: Params) {
  const hold = simulateSramBehavior(p, 0), read = simulateSramBehavior(p, 1), write = simulateSramBehavior(p, 2);
  const vtc = (loaded: boolean): Point[] => Array.from({ length: 301 }, (_, i) => { const x = p.vdd * i / 300; return { x, y: sramTransfer(p, x, loaded) }; });
  const trip = sramTrip(p), readLow = sramTransfer(p, p.vdd, true), current = sramChannel(p.vdd, readLow, p.vdd, p.pg);
  return { hold, read, write, current: [hold, read, write][p.mode], holdVtc: vtc(false), readVtc: vtc(true), trip, readLow,
    cr: p.pd / p.pg, pr: p.pu / p.pg, betaRatio: sramDevice.kn * p.pg / (sramDevice.kp * p.pu),
    estimatedReadNs: p.cbl * 1e-15 * p.sense / 1000 / current * 1e9 };
}
export function sramChallenge(p: Params) {
  const m = sramModel(p);
  const checks = [
    { label: '完成一次反向写入设置', pass: p.initial !== p.data, value: `Q：${p.initial} → ${p.data}` },
    { label: '读后数据保持，低节点峰值 < 0.35 VDD', pass: m.read.measurement.retained && m.read.measurement.lowRise < .35 * p.vdd, value: `${m.read.measurement.lowRise.toFixed(3)} V · ${m.read.measurement.retained ? '保持' : '失败'}` },
    { label: '在字线有效窗口内达到读门限', pass: m.read.measurement.readDelay !== null, value: m.read.measurement.readDelay === null ? '未达到' : `${m.read.measurement.readDelay.toFixed(3)} ns` },
    { label: '字线关闭后仍保持目标写入值', pass: m.write.measurement.writeSucceeded, value: m.write.measurement.finalBit === null ? '未恢复有效电平' : `最终 Q = ${m.write.measurement.finalBit}` },
    { label: '访问管 WPG ≤ 1.5 μm', pass: p.pg <= 1.5, value: `${p.pg.toFixed(1)} μm` },
  ];
  return { pass: checks.every(c => c.pass), checks };
}
export function sramDisplayRows(rows: SramRow[]) {
  const stride = Math.ceil(rows.length / 1200);
  return rows.filter((_, i) => i % stride === 0 || i === rows.length - 1);
}
