import { readCourseMos } from './courseMos.ts';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { makePeripheralNetlist, measurePeripheral, validatePeripheral, peripheralNodeNames } from '../src/sramPeripheral.ts';
import type { PeripheralRow, PeripheralResult } from '../src/sramPeripheral.ts';
import { findSpice, SpiceSimulationError, spiceRuntime } from './spice.ts';
const run = promisify(execFile), runtime = spiceRuntime;
export async function simulatePeripheral(input: unknown, executable?: string | null): Promise<PeripheralResult> {
  const config = validatePeripheral(input), engine = executable ?? await findSpice();
  if (!engine) throw new Error('未找到 ngspice，请检查本地引擎连接。');
  await mkdir(runtime, { recursive: true });
  const dir = await mkdtemp(path.join(runtime, 'sram-peripheral-')); let log = '';
  try {
    const solve = async (step: number) => {
      const netlist = makePeripheralNetlist(config, step);
      await writeFile(path.join(dir, 'peripheral.cir'), netlist);
      const { stdout, stderr } = await run(engine, ['-b', 'peripheral.cir'], { cwd: dir, timeout: 15000, windowsHide: true, maxBuffer: 1024 * 1024 });
      log += `[${step} ps stdout]\n${stdout.trimEnd()}\n[stderr]\n${stderr.trimEnd() || '(无输出)'}\n`;
      if (/simulation\(s\) aborted|timestep too small|fatal error|Error on line|Error:/i.test(stdout + stderr)) throw new Error('辅助电路 SPICE 提前中止');
      const rows = (await readFile(path.join(dir, 'peripheral.dat'), 'utf8')).trim().split(/\r?\n/).slice(1).map(line => line.trim().split(/\s+/).map(Number));
      if (rows.length < 100 || rows.some((r, i) => r.length !== 7 || r.some(v => !Number.isFinite(v)) || (i > 0 && r[0] <= rows[i - 1][0])) || rows.at(-1)![0] < 2.999e-9) throw new Error('辅助电路求解数据不完整');
      const names = peripheralNodeNames(config.bench);
      const nodes = names.length ? (await readFile(path.join(dir, 'peripheral-nodes.dat'), 'utf8')).trim().split(/\r?\n/).slice(1).map(line => line.trim().split(/\s+/).map(Number)) : [];
      if (names.length && (nodes.length !== rows.length || nodes.some((r, i) => r.length !== names.length + 1 || r.some(v => !Number.isFinite(v)) || r[0] !== rows[i][0]))) throw new Error('辅助电路内部节点未与主波形对齐');
      return { netlist, rows: rows.map(r => [r[0] * 1e9, ...r.slice(1)] as PeripheralRow), nodes: names.length ? { names, rows: nodes.map(r => [r[0] * 1e9, ...r.slice(1)]) } : undefined };
    };
    const coarse = await solve(2), fine = await solve(1);
    let j = 0, refinementMv = 0;
    for (const r of fine.rows) {
      while (j < coarse.rows.length - 2 && coarse.rows[j + 1][0] < r[0]) j++;
      const a = coarse.rows[j], b = coarse.rows[j + 1], f = (r[0] - a[0]) / (b[0] - a[0]);
      if (f < 0 || f > 1) continue;
      for (const k of [1, 2]) refinementMv = Math.max(refinementMv, Math.abs(r[k] - a[k] - f * (b[k] - a[k])) * 1000);
    }
    log += '\n[测量] 使用完整 1 ps 向量。感测截止=SAE 起点+0.5 ns；有效电平为 0.2/0.8 VDD；延迟要求至截止点不再退出有效状态。供电能量为全 0～3 ns 的带符号 VDD·I 积分，不是完整 SRAM 访问能量。';
    const stride = Math.ceil(fine.rows.length / 1200);
    return { mosSnapshot:await readCourseMos(dir,fine.netlist),config, nodes: fine.nodes ? { names: fine.nodes.names, rows: fine.nodes.rows.filter((_, i) => i % stride === 0 || i === fine.nodes!.rows.length - 1) } : undefined, waveform: fine.rows.filter((_, i) => i % stride === 0 || i === fine.rows.length - 1), measurement: measurePeripheral(fine.rows, config), refinementMv, netlist: fine.netlist, log, at: new Date().toISOString(), engine: 'ngspice · LEVEL 1' };
  } catch (err) {
    if (err && typeof err === 'object' && 'stdout' in err) log += '\n[失败 stdout]\n' + String(err.stdout ?? '') + '\n[失败 stderr]\n' + String('stderr' in err ? err.stderr ?? '' : '');
    throw new SpiceSimulationError(err instanceof Error ? err.message : '辅助电路仿真失败', log);
  } finally { if (path.dirname(dir) === runtime && path.basename(dir).startsWith('sram-peripheral-')) await rm(dir, { recursive: true, force: true }); }
}
