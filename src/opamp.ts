import type { Params, Point } from './models.ts';

// Conductances in μS, capacitances in pF, time in μs: G/C is μs⁻¹.
// Two inverting gm stages. The Ahuja path models a unilateral current buffer,
// with finite input conductance gmB and input parasitic Cb, not a voltage buffer.
export const opampConstants = { gm1: 10, gm2: 100, g1: .1, g2: 1, c1: .5, co: .5, cb: .2 };
export const compensationName = (mode: number) => mode === 1 ? 'Ahuja' : '普通 Miller';
type Matrix = number[][];
const identity = (n: number): Matrix => Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => Number(i === j)));
function multiply(a: Matrix, b: Matrix): Matrix { return a.map(row => b[0].map((_, j) => row.reduce((s, v, k) => s + v * b[k][j], 0))); }
function inverse(a: Matrix): Matrix {
  const n = a.length, m = a.map((row, i) => [...row, ...identity(n)[i]]);
  for (let i = 0; i < n; i++) {
    let pivot = i;
    for (let j = i + 1; j < n; j++) if (Math.abs(m[j][i]) > Math.abs(m[pivot][i])) pivot = j;
    [m[i], m[pivot]] = [m[pivot], m[i]];
    const d = m[i][i];
    if (Math.abs(d) < 1e-18) throw new Error('奇异电路矩阵');
    m[i] = m[i].map(v => v / d);
    for (let j = 0; j < n; j++) if (j !== i) { const f = m[j][i]; m[j] = m[j].map((v, k) => v - f * m[i][k]); }
  }
  return m.map(row => row.slice(n));
}
function exponential(a: Matrix, dt: number): Matrix {
  const norm = Math.max(...a.map(row => row.reduce((s, v) => s + Math.abs(v), 0))) * dt;
  const scale = Math.max(0, Math.ceil(Math.log2(norm / .25)));
  const small = a.map(row => row.map(v => v * dt / 2 ** scale));
  let term = identity(a.length), sum = identity(a.length);
  for (let k = 1; k <= 18; k++) {
    term = multiply(term, small).map(row => row.map(v => v / k));
    sum = sum.map((row, i) => row.map((v, j) => v + term[i][j]));
  }
  for (let i = 0; i < scale; i++) sum = multiply(sum, sum);
  return sum;
}
function polynomial(coefficients: number[], w: number): [number, number] {
  let re = 0, im = 0;
  for (let i = coefficients.length - 1; i >= 0; i--) [re, im] = [coefficients[i] - im * w, re * w];
  return [re, im];
}
export function opampTransfer(p: Params) {
  const { gm1, gm2, g1, g2, c1, co, cb } = opampConstants;
  const cc = p.cc, cl = p.cl + co, gb = (p.gmb ?? .5) * 1000, mode = p.mode === 1 ? 1 : 0;
  const numerator = mode === 0 ? [gm1 * gm2, -gm1 * cc] : [gm1 * gm2 * gb, gm1 * gm2 * (cc + cb)];
  const denominator = mode === 0 ? [g1 * g2, g1 * (cl + cc) + g2 * (c1 + cc) + gm2 * cc, c1 * cl + c1 * cc + cl * cc] : [
    g1 * g2 * gb,
    g1 * (g2 * (cc + cb) + gb * (cl + cc)) + c1 * g2 * gb + gm2 * gb * cc,
    g1 * (cl * cc + cl * cb + cc * cb) + c1 * (g2 * (cc + cb) + gb * (cl + cc)),
    c1 * (cl * cc + cl * cb + cc * cb),
  ];
  const closed = [...denominator]; numerator.forEach((v, i) => { closed[i] += v; });
  const stable = closed.every(v => v > 0) && (mode === 0 || closed[2] * closed[1] > closed[3] * closed[0]);
  const response = (frequency: number, feedback = false) => {
    const w = 2 * Math.PI * frequency / 1e6, [nr, ni] = polynomial(numerator, w), [dr, di] = polynomial(feedback ? closed : denominator, w);
    const div = dr * dr + di * di;
    return { re: (nr * dr + ni * di) / div, im: (ni * dr - nr * di) / div };
  };
  return { numerator, denominator, closed, stable, response, mode, zero: gb / (cc + cb) * 1e6 / (2 * Math.PI), rhpZero: gm2 / cc * 1e6 / (2 * Math.PI) };
}
export function opampModel(p: Params) {
  const tf = opampTransfer(p), { gm1, gm2, g1, g2, c1, co, cb } = opampConstants;
  const cc = p.cc, cl = p.cl + co, gb = (p.gmb ?? .5) * 1000, a0 = gm1 * gm2 / (g1 * g2), dc = a0 / (1 + a0);
  const magnitude = (f: number) => { const v = tf.response(f); return Math.hypot(v.re, v.im); };
  const crossings: { frequency: number; pm: number }[] = [];
  let previous = 1;
  for (let i = 1; i <= 1200; i++) {
    const f = 10 ** (i * 10 / 1200);
    if (magnitude(previous) >= 1 && magnitude(f) < 1) {
      let lo = previous, hi = f;
      for (let k = 0; k < 45; k++) { const mid = Math.sqrt(lo * hi); if (magnitude(mid) > 1) lo = mid; else hi = mid; }
      const frequency = Math.sqrt(lo * hi), z = tf.response(frequency), raw = Math.atan2(z.im, z.re) * 180 / Math.PI;
      crossings.push({ frequency, pm: 180 + (raw > 0 ? raw - 360 : raw) });
    }
    previous = f;
  }
  const limiting = crossings.reduce((a, b) => b.pm < a.pm ? b : a), unity = limiting.frequency, pm = limiting.pm;
  // Unwrap continuously from DC; atan2 alone can mislabel phase below -180°.
  let last = 0, shift = 0;
  const angle = (f: number) => { const v = tf.response(f); const raw = Math.atan2(v.im, v.re) * 180 / Math.PI; if (raw - last > 180) shift -= 360; if (raw - last < -180) shift += 360; last = raw; return raw + shift; };
  const bode: Point[] = [], phase: Point[] = [];
  for (let i = 0; i <= 360; i++) { const f = 10 ** (i * 9 / 360); bode.push({ x: Math.log10(f), y: 20 * Math.log10(magnitude(f)) }); phase.push({ x: Math.log10(f), y: angle(f) }); }
  const c = tf.mode === 0 ? [[c1 + cc, -cc], [-cc, cl + cc]] : [[c1, 0, 0], [0, cl + cc, -cc], [0, -cc, cc + cb]];
  const g = tf.mode === 0 ? [[g1, -gm1], [gm2, g2]] : [[g1, -gm1, -gb], [gm2, g2, 0], [0, 0, gb]];
  const a = multiply(inverse(c), g).map(row => row.map(v => -v)), dt = .025, advance = exponential(a, dt);
  const equilibrium = [-gm1 / g1 * (1 - dc), dc, ...(tf.mode === 1 ? [0] : [])];
  let error = equilibrium.map(v => -v), lastOutside = 0, peak = 0, low = 0;
  const step: Point[] = [];
  for (let i = 0; i <= 2000; i++) {
    const y = equilibrium[1] + error[1];
    if (Math.abs(y - dc) > .02 * dc) lastOutside = i;
    peak = Math.max(peak, y); low = Math.min(low, y); step.push({ x: i * dt, y });
    error = advance.map(row => row.reduce((s, v, k) => s + v * error[k], 0));
  }
  const settling = !tf.stable || lastOutside === 2000 ? null : (lastOutside + 1) * dt;
  return { ...tf, a0, dc, unity, pm, crossings, bode, phase, step, settling, overshoot: Math.max(0, (peak / dc - 1) * 100), undershoot: -low * 100, zeroHz: tf.mode === 0 ? tf.rhpZero : tf.zero, zeroSide: tf.mode === 0 ? 'RHP' : 'LHP' };
}
