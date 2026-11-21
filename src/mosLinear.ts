import type { Params } from './models.ts';
import { opampMosDevices } from './opampMos.ts';
import type { MosOperatingPoint } from './spiceTypes.ts';
import { validateMosStimulus } from './mosStimulus.ts';
import type { MosStimulus } from './mosStimulus.ts';

// Incremental voltages are zero at the linearization point. Apply the exact
// same edge and feedback as the MOS deck, without adding its DC baseline.
export function withLinearTransient(netlist: string, input: MosStimulus, stepNs: number) {
  const s = validateMosStimulus(input);
  return netlist.replace('VIN vip 0 DC 0 AC 1', `VIN vip 0 DC 0 AC 1 PULSE(0 ${s.stepMv / 1000} 1u ${s.riseNs}n ${s.riseNs}n 20u 40u)`)
    .replace('quit\n.endc', `* Local frozen operating-point prediction, NOT a nonlinear MOS run.\nalter VFB acmag=0\ntran ${stepNs}n 21u 0 ${stepNs}n\nwrdata linear-tran.dat v(vip) v(vout)\nquit\n.endc`);
}

type Z = [number, number];
const add = (a: Z, b: Z): Z => [a[0] + b[0], a[1] + b[1]];
const neg = (a: Z): Z => [-a[0], -a[1]];
const mul = (a: Z, b: Z): Z => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
const div = (a: Z, b: Z): Z => { const d = b[0] ** 2 + b[1] ** 2; if (d < 1e-60) throw new Error('小信号模型矩阵奇异'); return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d]; };
const abs = (a: Z) => Math.hypot(...a);
function solve(a: Z[][], b: Z[]) {
  const m = a.map((r, i) => [...r, b[i]]), n = b.length;
  for (let k = 0; k < n; k++) {
    let pivot = k;
    for (let i = k + 1; i < n; i++) if (abs(m[i][k]) > abs(m[pivot][k])) pivot = i;
    [m[k], m[pivot]] = [m[pivot], m[k]];
    for (let i = k + 1; i < n; i++) { const ratio = div(m[i][k], m[k][k]); for (let j = k; j <= n; j++) m[i][j] = add(m[i][j], neg(mul(ratio, m[k][j]))); }
  }
  const x: Z[] = Array.from({ length: n }, () => [0, 0]);
  for (let i = n - 1; i >= 0; i--) x[i] = div(m[i].slice(i + 1, n).reduce((v, z, j) => add(v, neg(mul(z, x[i + j + 1]))), m[i][n]), m[i][i]);
  return x;
}

export function polynomialRoots(coefficients: number[]) {
  const n = coefficients.length - 1, radius = 1 + Math.max(...coefficients.slice(1).map(Math.abs));
  let roots: Z[] = Array.from({ length: n }, (_, i) => [radius * Math.cos(2 * Math.PI * (i + .13) / n), radius * Math.sin(2 * Math.PI * (i + .13) / n)]);
  const evaluate = (z: Z) => coefficients.reduce<Z>((v, a) => add(mul(v, z), [a, 0]), [0, 0]);
  for (let iteration = 0; iteration < 1000; iteration++) {
    let change = 0;
    roots = roots.map((z, i) => {
      const denominator = roots.reduce<Z>((v, other, j) => j === i ? v : mul(v, add(z, neg(other))), [1, 0]);
      const delta = div(evaluate(z), denominator); change = Math.max(change, abs(delta) / Math.max(1, abs(z)));
      return add(z, neg(delta));
    });
    if (change < 1e-12) return roots;
  }
  throw new Error('闭环特征根迭代未收敛');
}

export function generalizedPoles(g: number[][], c: number[][]) {
  const size = g.length;
  const columns = g.map((_, j) => solve(c.map(row => row.map((v): Z => [v, 0])), g.map(row => [-row[j] * 1e-9, 0])));
  const a = g.map((_, i) => columns.map(col => col[i][0]));
  let b = a.map((r, i) => r.map((_, j) => Number(i === j))); const coefficients = [1];
  for (let k = 1; k <= size; k++) {
    b = a.map(row => row.map((_, j) => row.reduce((sum, value, l) => sum + value * b[l][j], 0)));
    const coefficient = -b.reduce((sum, row, i) => sum + row[i], 0) / k;
    coefficients.push(coefficient); b.forEach((row, i) => { row[i] += coefficient; });
  }
  const poles = polynomialRoots(coefficients).map(([re, im]) => ({ re: re * 1e9, im: Math.abs(im) < 1e-10 ? 0 : im * 1e9 })).sort((a, b) => b.re - a.re);
  // Independent check against det(G+sC), normalized by the product of row norms.
  // This validates roots of the original descriptor system, not only its polynomial.
  const residual = Math.max(...poles.map(pole => {
    const matrix: Z[][] = g.map((row, i) => row.map((v, j): Z => [v + pole.re * c[i][j], pole.im * c[i][j]]));
    for (let i = 0; i < size; i++) { const norm = Math.hypot(...g[i].map((value, j) => Math.abs(value) + Math.hypot(pole.re, pole.im) * Math.abs(c[i][j]))); if (!norm) return 0; for (const z of matrix[i]) { z[0] /= norm; z[1] /= norm; } }
    let determinant: Z = [1, 0];
    for (let k = 0; k < size; k++) {
      let pivot = k;
      for (let i = k + 1; i < size; i++) if (abs(matrix[i][k]) > abs(matrix[pivot][k])) pivot = i;
      if (abs(matrix[pivot][k]) < 1e-25) return 0;
      if (pivot !== k) { [matrix[k], matrix[pivot]] = [matrix[pivot], matrix[k]]; determinant = neg(determinant); }
      determinant = mul(determinant, matrix[k][k]);
      for (let i = k + 1; i < size; i++) { const ratio = div(matrix[i][k], matrix[k][k]); for (let j = k + 1; j < size; j++) matrix[i][j] = add(matrix[i][j], neg(mul(ratio, matrix[k][j]))); }
    }
    return abs(determinant);
  }));
  if (!Number.isFinite(residual) || residual > 1e-8) throw new Error('闭环特征根未通过节点矩阵残差校验');
  return { poles, residual };
}

// Full per-transistor small-signal network. Bias ports are AC ground.
// This preserves mirror/tail dynamics, gm, gmbs, gds, junction conductances,
// and all five two-terminal Meyer/junction capacitances of this LEVEL 1 deck.
export function mosLinearNetwork(p: Params, devices: MosOperatingPoint[]) {
  const topology = opampMosDevices(p.mode), ground = new Set(['vdd', 'vss', 'vbp', 'vbn', 'vbc', '0']);
  const nodes = [...new Set(topology.flatMap(m => [m.d, m.g, m.s, m.b]).filter(n => !ground.has(n)))];
  const index = (n: string) => nodes.indexOf(n), n = nodes.length;
  const g = Array.from({ length: n }, () => Array(n).fill(0) as number[]), c = g.map(r => r.map(() => 0));
  const lines: string[] = [], node = (name: string) => ground.has(name) ? '0' : name;
  function stamp(matrix: number[][], d: string, s: string, gp: string, gn: string, value: number) {
    for (const [r, sign] of [[index(d), 1], [index(s), -1]]) if (r >= 0) {
      if (index(gp) >= 0) matrix[r][index(gp)] += sign * value;
      if (index(gn) >= 0) matrix[r][index(gn)] -= sign * value;
    }
  }
  function passive(id: string, a: string, b: string, value: number, capacitor = false) {
    if (value === 0 || node(a) === node(b)) return;
    stamp(capacitor ? c : g, a, b, a, b, value);
    lines.push(`${capacitor ? 'C' : 'R'}${id} ${node(a)} ${node(b)} ${capacitor ? value : 1 / value}`);
  }
  for (const m of topology) {
    const q = devices.find(q => q.id === m.id); if (!q) throw new Error('缺少 MOS 小信号参数');
    stamp(g, m.d, m.s, m.g, m.s, q.gm); stamp(g, m.d, m.s, m.b, m.s, q.gmbs);
    lines.push(`G${m.id} ${node(m.d)} ${node(m.s)} ${node(m.g)} ${node(m.s)} ${q.gm}`);
    if (q.gmbs) lines.push(`GB${m.id} ${node(m.d)} ${node(m.s)} ${node(m.b)} ${node(m.s)} ${q.gmbs}`);
    passive(m.id + 'ds', m.d, m.s, q.gds); passive(m.id + 'bd', m.b, m.d, q.gbd); passive(m.id + 'bs', m.b, m.s, q.gbs);
    for (const [suffix, a, b, value] of [['gs', m.g, m.s, q.cgs], ['gd', m.g, m.d, q.cgd], ['gb', m.g, m.b, q.cgb], ['bd', m.b, m.d, q.cbd], ['bs', m.b, m.s, q.cbs]] as const) passive(m.id + suffix, a, b, value, true);
  }
  passive('comp', 'vout', p.mode === 1 ? 'vb' : 'v1', p.cc * 1e-12, true); passive('load', 'vout', '0', p.cl * 1e-12, true);
  function response(f: number, fixed: Record<string, number>, feedback?: number) {
    const y: Z[][] = g.map((r, i) => r.map((v, j) => [v, 2 * Math.PI * f * c[i][j]]));
    const free = nodes.map((_, i) => i).filter(i => fixed[nodes[i]] === undefined);
    const a: Z[][] = free.map(i => free.map(j => y[i][j]));
    const b: Z[] = free.map(i => nodes.reduce<Z>((v, name, j) => fixed[name] === undefined ? v : add(v, neg(mul(y[i][j], [fixed[name], 0]))), [0, 0]));
    if (feedback !== undefined) {
      const branch: Z[] = free.map(i => [Number(nodes[i] === 'vim') - Number(nodes[i] === 'vout'), 0]);
      a.forEach((r, i) => r.push(branch[i])); a.push([...branch, [0, 0]]); b.push([feedback, 0]);
    }
    const x = solve(a, b), v = nodes.map((name, i): Z => fixed[name] === undefined ? x[free.indexOf(i)] : [fixed[name], 0]);
    const current = (name: string) => y[index(name)].reduce<Z>((sum, z, j) => add(sum, mul(z, v[j])), [0, 0]);
    return { v: (name: string) => v[index(name)], current };
  }
  function at(f: number) {
    const closed = response(f, { vip: 1 }, 0), injected = response(f, { vip: 0 }, 1);
    const left = response(f, { vip: 0, vim: 1, vout: 0 }), right = response(f, { vip: 0, vim: 0, vout: 1 });
    const y11 = left.current('vim'), y21 = left.current('vout'), y12 = right.current('vim'), y22 = right.current('vout');
    // Bilateral return-loop Y model, Tian et al. (2001), eq. 20.
    // Includes reverse transfer/loading; closed-loop poles remain the full-network check.
    return { closed: closed.v('vout'), voltageLoop: neg(div(injected.v('vout'), injected.v('vim'))), returnLoop: div(add(y12, y21), add(y11, y22)) };
  }
  function closedPoles() {
    const closedNodes = nodes.filter(n => n !== 'vip' && n !== 'vim'), size = closedNodes.length;
    const merge = (name: string) => closedNodes.indexOf(name === 'vim' ? 'vout' : name);
    const collapse = (matrix: number[][]) => {
      const result = Array.from({ length: size }, () => Array(size).fill(0));
      matrix.forEach((row, i) => row.forEach((value, j) => { const a = merge(nodes[i]), b = merge(nodes[j]); if (a >= 0 && b >= 0) result[a][b] += value; })); return result;
    };
    return generalizedPoles(collapse(g), collapse(c));
  }
  const netlist = `Signal Lab - operating-point extracted linear network\n* gm/gds and capacitances come from this MOS operating point.\n* Bias ports are AC grounded; valid only locally.\n* PZ output is diagnostic: check against det(G+sC) before using it.\n${lines.join('\n')}\nVIN vip 0 DC 0 AC 1\nVFB vim vout DC 0 AC 0\n.control\nset numdgt=15\nset wr_singlescale\nset wr_vecnames\nac dec 80 1 1G\nlet closed_db = db(v(vout))\nlet closed_phase = 180/PI*cph(v(vout))\nwrdata linear-closed.dat closed_db closed_phase\nalter VIN acmag=0\nalter VFB acmag=1\nac dec 80 1 1G\nlet loop_gain = -v(vout)/v(vim)\nlet loop_db = db(loop_gain)\nlet loop_phase = 180/PI*cph(loop_gain)\nwrdata linear-loop.dat loop_db loop_phase\nalter VFB acmag=0\npz vout 0 vout 0 cur pol\nprint all\nquit\n.endc\n.end\n`;
  return { at, closedPoles, nodes, nodeCaps: nodes.map((node, i) => ({ node, pf: c[i][i] * 1e12 })), netlist };
}

export function linearFrequencyResponse(p: Params, devices: MosOperatingPoint[], original: number[][]) {
  const network = mosLinearNetwork(p, devices), last = [0, 0, 0], shift = [0, 0, 0];
  let maxGainErrorDb = 0, maxPhaseErrorDeg = 0;
  const ac = original.map(row => {
    const z = network.at(row[0]);
    const values = [z.voltageLoop, z.closed, z.returnLoop].flatMap((v, i) => {
      const raw = Math.atan2(v[1], v[0]) * 180 / Math.PI;
      if (raw - last[i] > 180) shift[i] -= 360; if (raw - last[i] < -180) shift[i] += 360; last[i] = raw;
      return [20 * Math.log10(Math.max(1e-30, abs(v))), raw + shift[i]];
    });
    maxGainErrorDb = Math.max(maxGainErrorDb, Math.abs(values[0] - row[1]), Math.abs(values[2] - row[3]));
    maxPhaseErrorDeg = Math.max(maxPhaseErrorDeg, Math.abs(values[1] - row[2]), Math.abs(values[3] - row[4]));
    return [row[0], ...values];
  });
  let poles: { re: number; im: number }[] = [], poleResidual = NaN, poleStatus = '闭环特征根未确认';
  try { const solved = network.closedPoles(); poles = solved.poles; poleResidual = solved.residual; poleStatus = poles.some(z => z.re >= 0) ? '存在右半平面或临界极点' : '完整节点模型闭环极点全部位于左半平面'; } catch { /* keep unknown, never infer stability from PM alone */ }
  const poleComment = poles.map((p, i) => `* G/C closed pole ${i + 1}: ${p.re.toExponential(12)} + j(${p.im.toExponential(12)}) /s`).join('\n');
  return { ac, maxGainErrorDb, maxPhaseErrorDeg, nodeCaps: network.nodeCaps, netlist: network.netlist.replace('* gm/gds', `${poleComment}\n* gm/gds`), poles, poleResidual, poleStatus };
}
