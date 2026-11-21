import type { CapacitorMeasurement, EdgeMeasurement, LargeSignalMeasurement, StepMeasurement, WaveformDifference } from './spiceTypes.ts';

// Compare piecewise-linear traces at the union of both time grids; a peak in
// either grid must not disappear through resampling onto only the other grid.
export function waveformDifference(a: number[][], b: number[][], offsetA = 0, onset = 1e-6): WaveformDifference {
  const valid = (rows: number[][]) => rows.length >= 2 && rows.every((r, i) => r.length >= 3 && Number.isFinite(r[0]) && Number.isFinite(r[1]) && Number.isFinite(r[2]) && (i === 0 || r[0] > rows[i - 1][0]));
  if (!Number.isFinite(offsetA) || !Number.isFinite(onset) || !valid(a) || !valid(b)) throw new Error('波形对照数据无效');
  const start = Math.max(onset, a[0][0], b[0][0]), end = Math.min(a.at(-1)![0], b.at(-1)![0]);
  if (end <= start) throw new Error('波形对照缺少共同观察窗口');
  const interpolate = (rows: number[][], t: number, j: number) => {
    while (j < rows.length - 2 && rows[j + 1][0] < t) j++;
    const l = rows[j], r = rows[j + 1];
    return { value: l[2] + (t - l[0]) / (r[0] - l[0]) * (r[2] - l[2]), j };
  };
  let maxAbsV = 0;
  for (const [x, y] of [[a, b], [b, a]]) {
    let j = 0;
    for (const row of x) {
      if (row[0] < start || row[0] > end) continue;
      const q = interpolate(y, row[0], j); j = q.j;
      const difference = x === a ? row[2] - offsetA - q.value : q.value - offsetA - row[2];
      maxAbsV = Math.max(maxAbsV, Math.abs(difference));
    }
  }
  const finalDifferenceV = interpolate(a, end, 0).value - offsetA - interpolate(b, end, 0).value;
  maxAbsV = Math.max(maxAbsV, Math.abs(finalDifferenceV), Math.abs(interpolate(a, start, 0).value - offsetA - interpolate(b, start, 0).value));
  return { maxAbsV, finalDifferenceV, endUs: (end - onset) * 1e6 };
}

export function loopMetrics(rows: number[][]) {
  const crossings = rows.slice(1).flatMap((row, i) => {
    const prev = rows[i];
    if (prev[1] < 0 || row[1] >= 0) return [];
    const fraction = prev[1] / (prev[1] - row[1]);
    return [{ unity: 10 ** (Math.log10(prev[0]) + fraction * Math.log10(row[0] / prev[0])), pm: 180 + prev[2] + fraction * (row[2] - prev[2]) }];
  });
  return crossings.reduce<(typeof crossings)[number] | null>((a, b) => !a || b.pm < a.pm ? b : a, null);
}

export function gainMargin(rows: number[][]) {
  const crossings: { gm: number; frequency: number }[] = [];
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1], b = rows[i];
    if (b[2] === a[2]) continue;
    const lo = Math.min(a[2], b[2]), hi = Math.max(a[2], b[2]);
    for (let k = Math.ceil((lo - 180) / 360); 180 + 360 * k <= hi; k++) {
      const phase = 180 + 360 * k;
      const fraction = (phase - a[2]) / (b[2] - a[2]);
      if (fraction <= 0 || fraction > 1) continue;
      crossings.push({ gm: -(a[1] + fraction * (b[1] - a[1])), frequency: 10 ** (Math.log10(a[0]) + fraction * Math.log10(b[0] / a[0])) });
    }
  }
  return crossings.reduce<(typeof crossings)[number] | null>((a, b) => !a || b.gm < a.gm ? b : a, null);
}

// Measurements use every solver sample, never the decimated display trace.
// Suffix maxima retain every subsequent excursion and are conservatively rounded up.
export function measureStep(rows: number[][], onset = 1e-6, dcTarget?:number): StepMeasurement {
  const points = rows.filter(r => r[0] >= onset);
  if (points.length < 2) throw new Error('阶跃测量数据不足');
  const tail = points.filter(r => r[0] >= onset + (points.at(-1)![0] - onset) * .95);
  const tailMean=tail.reduce((v,r)=>v+r[2],0)/tail.length;
  const finalV=dcTarget??tailMean,initialV=rows[0][2],inputV=points.at(-1)![1];
  if(!Number.isFinite(finalV))throw Error('独立 DC 参考终值无效');
  const deltaV = finalV - initialV;
  const tailSpanV = tail.reduce((v, r) => Math.max(v, r[2]), -Infinity) - tail.reduce((v, r) => Math.min(v, r[2]), Infinity);
  const finalConfirmed = tailSpanV < Math.max(1e-7, Math.abs(deltaV) * .001)&&
   (dcTarget===undefined||Math.abs(tailMean-dcTarget)<Math.max(1e-7,Math.abs(deltaV)*.001));
  const direction = Math.sign(deltaV) || 1;
  const peak = points.reduce((v, r) => Math.max(v, direction * (r[2] - initialV)), 0);
  let dynamic = 0, total = 0;
  const envelope: number[][] = [];
  for (let i = points.length - 1; i >= 0; i--) {
    const r = points[i];
    dynamic = Math.max(dynamic, Math.ceil(Math.abs(r[2] - finalV) / 1e-10) * 1e-10);
    total = Math.max(total, Math.ceil(Math.abs(r[2] - inputV) / 1e-10) * 1e-10);
    if (!envelope.length || dynamic !== envelope.at(-1)![1] || total !== envelope.at(-1)![2]) envelope.push([(r[0] - onset) * 1e6, dynamic, total]);
    else envelope.at(-1)![0] = (r[0] - onset) * 1e6;
  }
  envelope.reverse();
  if (envelope[0][0] > 0) envelope.unshift([0, envelope[0][1], envelope[0][2]]);
  const end = (points.at(-1)![0] - onset) * 1e6;
  if (envelope.at(-1)![0] < end) envelope.push([end, envelope.at(-1)![1], envelope.at(-1)![2]]);
  return { reference:dcTarget===undefined?'tail':'dc',initialV, finalV, inputV, deltaV, staticErrorV: finalV - inputV, tailSpanV, finalConfirmed, overshootPct: finalConfirmed && Math.abs(deltaV) > 1e-9 ? Math.max(0, (peak / Math.abs(deltaV) - 1) * 100) : null, envelope };
}

export function settlingTime(step: StepMeasurement, thresholdV: number, total = false) {
  if (!step.finalConfirmed || !Number.isFinite(thresholdV) || thresholdV <= 0) return null;
  return step.envelope.find(row => row[total ? 2 : 1] <= thresholdV)?.[0] ?? null;
}

// First 10/90% crossings are interpolated on full solver data. Slopes are
// measured responses to this input, not an input-independent slew-rate rating.
export function measureEdge(rows: number[][], step: StepMeasurement, onset = 1e-6): EdgeMeasurement {
  const direction = Math.sign(rows.at(-1)![1] - rows[0][1]) || 1;
  const crossing = (fraction: number) => {
    if (!step.finalConfirmed || direction * step.deltaV <= 1e-9) return null;
    const target = Math.abs(step.deltaV) * fraction;
    for (let i = 1; i < rows.length; i++) {
      const a = rows[i - 1], b = rows[i];
      if (a[0] < onset || b[0] <= a[0]) continue;
      const va = direction * (a[2] - step.initialV), vb = direction * (b[2] - step.initialV);
      if (va < target && vb >= target) return (a[0] + (target - va) / (vb - va) * (b[0] - a[0]) - onset) * 1e6;
    }
    return null;
  };
  const t10Us = crossing(.1), t90Us = crossing(.9);
  let peakForwardVus = 0, peakReverseVus = 0;
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1], b = rows[i];
    if (a[0] < onset || b[0] <= a[0]) continue;
    const slope = direction * (b[2] - a[2]) / ((b[0] - a[0]) * 1e6);
    peakForwardVus = Math.max(peakForwardVus, slope); peakReverseVus = Math.max(peakReverseVus, -slope);
  }
  return { t10Us, t90Us, averageVus: t10Us !== null && t90Us !== null && t90Us > t10Us ? .8 * Math.abs(step.deltaV) / (t90Us - t10Us) : null, peakForwardVus, peakReverseVus };
}
export function measureLargeSignal(rows: number[][], currents: number[][], ccPf: number, clPf: number, mode: number, onset = 1e-6): LargeSignalMeasurement {
  if (currents.length !== rows.length || currents.some((r, i) => r.length !== 3 || !r.every(Number.isFinite) || Math.abs(r[0] - rows[i][0]) > 1e-15)) throw new Error('电容电流与电压瞬态数据不完整或时间点不一致');
  const capacitor = (column: number, pf: number, voltage: (r: number[]) => number): CapacitorMeasurement => {
    let chargeC = 0, peakAbsA = 0;
    for (let i = 1; i < currents.length; i++) {
      const a = currents[i - 1], b = currents[i];
      if (b[0] <= onset) continue;
      const start = Math.max(onset, a[0]), fraction = (start - a[0]) / (b[0] - a[0]);
      const ia = a[column] + fraction * (b[column] - a[column]);
      chargeC += (b[0] - start) * (ia + b[column]) / 2;
      peakAbsA = Math.max(peakAbsA, Math.abs(ia), Math.abs(b[column]));
    }
    const initial = rows.find(r => r[0] >= onset)!;
    const voltageChargeC = pf * 1e-12 * (voltage(rows.at(-1)!) - voltage(initial));
    return { peakAbsA, chargeC, voltageChargeC, chargeErrorC: Math.abs(chargeC - voltageChargeC) };
  };
  return { edge: measureEdge(rows, measureStep(rows), onset), cc: capacitor(1, ccPf, r => r[2] - r[mode === 1 ? 5 : 3]), cl: capacitor(2, clPf, r => r[2]) };
}

export function adcSettling(step: StepMeasurement, bits: number, fullScaleV: number, acquisitionUs: number) {
  if (!Number.isInteger(bits) || bits < 8 || bits > 16 || !Number.isFinite(fullScaleV) || fullScaleV < .1 || fullScaleV > 3.3 || !Number.isFinite(acquisitionUs) || acquisitionUs < 0 || acquisitionUs > 20) throw new Error('ADC 建立参数超出范围');
  const lsbV = fullScaleV / 2 ** bits, halfLsbV = lsbV / 2;
  // Use the preceding envelope sample: this is a conservative error bound,
  // not an interpolated instant value that could miss a ringing peak.
  let bound = step.envelope[0];
  for (const row of step.envelope) { if (row[0] > acquisitionUs) break; bound = row; }
  const observed = acquisitionUs <= step.envelope.at(-1)![0] && step.finalConfirmed;
  return { lsbV, halfLsbV, dynamicUs: settlingTime(step, halfLsbV), totalUs: settlingTime(step, halfLsbV, true), dynamicLsb: observed ? bound[1] / lsbV : null, totalLsb: observed ? bound[2] / lsbV : null };
}
