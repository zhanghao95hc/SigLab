import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { validateParams } from '../src/models.ts';
import { measureSram, sramEndNs } from '../src/sram.ts';
import type { SramRow } from '../src/sram.ts';
import { extractSnm } from '../src/sramSnm.ts';
import { makeVariationNetlist } from '../src/sramVariationNetlist.ts';
import { planSramVariation, validateVariation } from '../src/sramVariation.ts';
import type { VariationResult, VariationTrace } from '../src/sramVariation.ts';
import { findSpice, SpiceSimulationError, spiceRuntime } from './spice.ts';

const run = promisify(execFile), runtime = spiceRuntime;

function trip(rows: number[][], column: number, initial: number, vdd: number) {
  const diff = (r: number[]) => (initial ? 1 : -1) * (r[column] - r[column + 1]);
  if (diff(rows[0]) < vdd * .15) return null;
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1], b = rows[i], va = diff(a), vb = diff(b);
    if (va > 0 && vb <= 0) return a[0] + (b[0] - a[0]) * va / (va - vb);
  }
  return null;
}

export async function simulateSramVariation(rawParams: unknown, rawConfig: unknown, index?: unknown, executable?: string | null,
  control?: { signal: AbortSignal; progress: (done: number) => void }): Promise<VariationResult> {
  const params = validateParams('sram', rawParams);
  const config = validateVariation(rawConfig);
  const cases = planSramVariation(params, config);
  if (index !== undefined && (typeof index !== 'number' || !Number.isInteger(index) || !cases[index])) throw Error('所选 SRAM 样本不存在');
  const engine = executable ?? await findSpice();
  if (!engine) throw Error('未找到 ngspice，请检查本地引擎连接。');
  await mkdir(runtime, { recursive: true });
  const dir = await mkdtemp(path.join(runtime, 'sram-variation-'));
  const rows: VariationResult['rows'] = [];
  let trace: VariationTrace | undefined;
  async function table(file: string, columns: number, minimum: number) {
    const values = (await readFile(path.join(dir, file), 'utf8')).trim().split(/\r?\n/).slice(1).map(l => l.trim().split(/\s+/).map(Number));
    if (values.length < minimum || values.some(r => r.length !== columns || r.some(v => !Number.isFinite(v)))) throw Error('SPICE 向量不完整：' + file);
    return values;
  }
  try {
    const selected = index === undefined ? cases : [cases[index as number]];
    for (const [i, condition] of selected.entries()) {
      if (control?.signal.aborted) break;
      // Clear the prior case's data so a partial solve cannot reuse old vectors.
      for (const file of ['hold.dat', 'vtc.dat', 'write.dat', 'tran.dat']) await rm(path.join(dir, file), { force: true });
      let log = '';
      try {
        const netlist = makeVariationNetlist(params, condition);
        await writeFile(path.join(dir, 'variation.cir'), netlist);
        const { stdout, stderr } = await run(engine, ['-b', 'variation.cir'], { cwd: dir, timeout: 12000, windowsHide: true, maxBuffer: 1024 * 1024 });
        log = '[stdout]\n' + stdout + '\n[stderr]\n' + (stderr || '(无输出)');
        if (/simulation\(s\) aborted|timestep too small|fatal error|error on line|Error:/i.test(stdout + stderr)) throw Error('ngspice 未完成当前样本');
        const [hold, vtc, writeRaw, raw] = await Promise.all([table('hold.dat', 7, 100), table('vtc.dat', 5, 300), table('write.dat', 6, 320), table('tran.dat', 19, 100)]);
        const { vdd } = condition;
        const writeSweep = writeRaw.slice(3).map(r => r.slice(1));
        const transient = raw.map(r => [r[0] * 1e9, ...r.slice(1)]);
        if (Math.abs(vtc.at(-1)![0] - vdd) > 1e-5 || Math.abs(writeSweep.at(-1)![0]) > 1e-5 || transient.at(-1)![0] < sramEndNs(params) * .999) throw Error('SPICE 扫描或瞬态提前终止');
        const curve = (column: number) => vtc.map(r => ({ x: r[0], y: r[column] }));
        const direction = Array.from({ length: 4 }, (_, j) => {
          const initial = j % 2, mode = j < 2 ? 1 : 2;
          const waveform = transient.map(r => [r[0], ...r.slice(3 + j * 4, 7 + j * 4), r[1], r[2]] as SramRow);
          return measureSram(waveform, { ...params, vdd, initial, mode, data: 1 - initial }, mode);
        });
        const reads = direction.slice(0, 2), writes = direction.slice(2);
        const readPassed = reads.every(m => m.retained && m.readDelay !== null);
        const writePassed = writes.every(m => m.writeSucceeded && m.writeDelay !== null);
        const tail = hold.filter(r => r[0] >= hold.at(-1)![0] - .1e-9);
        const holdPassed = tail.every(([, , , q0, qb0, q1, qb1]) => q0 < .2 * vdd && qb0 > .8 * vdd && q1 > .8 * vdd && qb1 < .2 * vdd);
        const leakage = (column: number) => -tail.reduce((sum, r) => sum + r[column], 0) / tail.length;
        const low0 = trip(writeSweep, 1, 0, vdd), low1 = trip(writeSweep, 3, 1, vdd);
        rows.push({ ...condition, metrics: {
          holdSnmMv: extractSnm(curve(1), vdd, 600, curve(2)).snm * 1000,
          readSnmMv: extractSnm(curve(3), vdd, 600, curve(4)).snm * 1000,
          writeTripMv: low0 === null || low1 === null ? null : 1000 * Math.min(low0, low1),
          readNs: readPassed ? Math.max(...reads.map(m => m.readDelay!)) : null,
          writeNs: writePassed ? Math.max(...writes.map(m => m.writeDelay!)) : null,
          disturbMv: 1000 * Math.max(...reads.map(m => m.lowRise)),
          leakageNa: holdPassed ? 1e9 * Math.max(0, leakage(1), leakage(2)) : null,
          readPassed, writePassed, holdPassed,
        } });
        if (i === 0) {
          const stride = Math.ceil(transient.length / 950);
          trace = { netlist, log, vtc, writeSweep, transient: transient.filter((_, j) => j % stride === 0 || j === transient.length - 1) };
        }
      } catch (err) {
        const failure = err as { message?: string; stdout?: string; stderr?: string };
        const error = failure.message || 'ngspice 样本求解失败';
        if (selected.length === 1) throw new SpiceSimulationError(error, log || ('[stdout]\n' + (failure.stdout ?? '') + '\n[stderr]\n' + (failure.stderr ?? '')));
        rows.push({ ...condition, metrics: null, error });
      }
      control?.progress(rows.length);
    }
    return { config, params, rows, trace, engine: 'ngspice', planned: selected.length, cancelled: rows.length < selected.length };
  } finally {
    if (path.dirname(dir) === runtime && path.basename(dir).startsWith('sram-variation-')) await rm(dir, { recursive: true, force: true });
  }
}
