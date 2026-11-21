import { readCourseMos } from './courseMos.ts';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { validateParams } from '../src/models.ts';
import type { Params } from '../src/models.ts';
import { makeSramNetlist } from '../src/sramNetlist.ts';
import { measureSram, sramDisplayRows, sramEndNs } from '../src/sram.ts';
import type { SramRow, SramSpiceResult } from '../src/sram.ts';
import { findSpice, SpiceSimulationError, spiceRuntime } from './spice.ts';
const run = promisify(execFile), runtime = spiceRuntime;

function table(text: string, columns: number) {
  const lines = text.trim().split(/\r?\n/).slice(1);
  const rows = lines.map(line => line.trim().split(/\s+/).map(Number));
  if (!rows.length || rows.some(row => row.length !== columns || row.some(v => !Number.isFinite(v)))) throw new Error('SRAM 求解向量不完整');
  return rows;
}
export async function simulateSram(input: Params, executable?: string | null): Promise<SramSpiceResult> {
  const params = validateParams('sram', input), engine = executable ?? await findSpice();
  if (!engine) throw new Error('未找到 ngspice，请检查本地引擎连接。');
  await mkdir(runtime, { recursive: true });
  const dir = await mkdtemp(path.join(runtime, 'sram-')); let log = '';
  try {
    const solve = async (stepPs: number) => {
      const netlist = makeSramNetlist(params, stepPs);
      await writeFile(path.join(dir, 'sram.cir'), netlist);
      const { stdout, stderr } = await run(engine, ['-b', 'sram.cir'], { cwd: dir, timeout: 15000, windowsHide: true, maxBuffer: 1024 * 1024 });
      log += `[${stepPs} ps stdout]\n${stdout.trimEnd()}\n[stderr]\n${stderr.trimEnd() || '(无输出)'}\n`;
      if (/simulation\(s\) aborted|timestep too small|fatal error|Error on line|Error:/i.test(stdout + stderr)) throw new Error('SRAM SPICE 提前中止');
      const raw = table(await readFile(path.join(dir, 'sram-tran.dat'), 'utf8'), 7);
      const rows = raw.map(r => [r[0] * 1e9, ...r.slice(1)] as SramRow);
      if (rows.at(-1)![0] < sramEndNs(params) * .999 || rows.some((r, i) => i > 0 && r[0] <= rows[i - 1][0])) throw new Error('SRAM 瞬态未完成或时间向量无效');
      const vtc = table(await readFile(path.join(dir, 'sram-vtc.dat'), 'utf8'), 3);
      if (vtc.length < 300 || vtc.at(-1)![0] < params.vdd * .999) throw new Error('SRAM VTC 扫描未完成');
      const controls = table(await readFile(path.join(dir, 'sram-controls.dat'), 'utf8'), 6), currents = table(await readFile(path.join(dir, 'sram-current.dat'), 'utf8'), 2);
      if ([controls, currents].some(data => data.length !== raw.length || data.some((r, i) => Math.abs(r[0] - raw[i][0]) > 1e-18))) throw new Error('SRAM 辅助向量时间不一致');
      return { netlist, rows, vtc, controls: controls.map(r => [r[0] * 1e9, ...r.slice(1)]), currents: currents.map(r => [r[0] * 1e9, r[1]]) };
    };
    const coarse = await solve(2), fine = await solve(1);
    let j = 0, refinementMv = 0;
    for (const row of fine.rows) {
      while (j + 1 < coarse.rows.length - 1 && coarse.rows[j + 1][0] < row[0]) j++;
      const a = coarse.rows[j], b = coarse.rows[j + 1];
      if (row[0] < a[0] || row[0] > b[0]) continue;
      const fraction = (row[0] - a[0]) / (b[0] - a[0]);
      for (const k of [1, 2, 3, 4]) refinementMv = Math.max(refinementMv, Math.abs(row[k] - a[k] - (b[k] - a[k]) * fraction) * 1000);
    }
    log += '\n[测量] 由完整 1 ps 求解向量测量；读门限与写翻转从 WL 50% 上升点计时；最终状态在 WL 关闭超过 1 ns 后检查。返回波形为显示/导出抽样，减半步长比较完整 Q/QB/BL/BLB。';
    const stride = Math.ceil(fine.rows.length / 1200), display = (rows: number[][]) => rows.filter((_, i) => i % stride === 0 || i === rows.length - 1);
    return { mosSnapshot:await readCourseMos(dir,fine.netlist), params, measurementWaveform:fine.rows, waveform: sramDisplayRows(fine.rows), controls: display(fine.controls), currents: display(fine.currents), vtc: fine.vtc, measurement: measureSram(fine.rows, params), refinementMv, stepPs: 2, halfStepPs: 1,
      netlist: fine.netlist, log, at: new Date().toISOString(), engine: 'ngspice · LEVEL 1' };
  } catch (err) {
    if (err && typeof err === 'object' && 'stdout' in err) log += '\n[失败 stdout]\n' + String(err.stdout ?? '') + '\n[失败 stderr]\n' + String('stderr' in err ? err.stderr ?? '' : '');
    throw new SpiceSimulationError(err instanceof Error ? err.message : 'SRAM 仿真失败', log);
  } finally { if (path.dirname(dir) === runtime && path.basename(dir).startsWith('sram-')) await rm(dir, { recursive: true, force: true }); }
}
