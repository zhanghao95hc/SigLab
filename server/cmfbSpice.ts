import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { cmfbCycles, cmfbParameters, cmfbSensorSamples, validateCmfb } from '../src/cmfb.ts';
import type { CmfbConfig, CmfbSpiceResult } from '../src/cmfb.ts';
import { sampleAt } from '../src/workbenchWaveforms.ts';
import { makeCmfbNetlist } from '../src/cmfbNetlist.ts';
import { findSpice, SpiceSimulationError, spiceRuntime } from './spice.ts';
const run = promisify(execFile);
export function sampleCmfbWaveform(rows: number[][], c: CmfbConfig) {
  const { period, dead } = cmfbParameters(c);
  const points=rows.map(row=>({x:row[0],y:row[1]}));
  return cmfbSensorSamples(c).map(ideal => {
    const time = ideal.cycle * period - dead / 8;
    const fb=sampleAt(points,time);
    if(fb===null)throw new Error('SC-CMFB 采样窗口数据不完整');
    return { cycle: ideal.cycle, fb, ideal: ideal.fb };
  });
}
export async function simulateCmfb(input: CmfbConfig, executable?: string | null): Promise<CmfbSpiceResult> {
  const config = validateCmfb(input), engine = executable ?? await findSpice();
  if (!engine) throw new Error('未找到 ngspice，请检查本地引擎连接。');
  const runtime = spiceRuntime; await mkdir(runtime, { recursive: true });
  const dir = await mkdtemp(path.join(runtime, 'cmfb-')); let log = '';
  try {
    const solve = async (steps: number) => {
      const netlist = makeCmfbNetlist(config, steps); await writeFile(path.join(dir, 'cmfb.cir'), netlist);
      const { stdout, stderr } = await run(engine, ['-b', 'cmfb.cir'], { cwd: dir, timeout: 15000, windowsHide: true, maxBuffer: 1024 * 1024 });
      log += `[${steps} steps/cycle stdout]\n${stdout.trimEnd()}\n[stderr]\n${stderr.trimEnd() || '(无输出)'}\n`;
      if (/simulation\(s\) aborted|timestep too small|fatal error|Error on line/i.test(stdout + stderr)) throw new Error('SC-CMFB 仿真提前中止');
      const rows = (await readFile(path.join(dir, 'cmfb.dat'), 'utf8')).trim().split(/\r?\n/).slice(1).map(l => l.trim().split(/\s+/).map(Number));
      if (!rows.length || rows.some(r => r.length !== 6 || r.some(v => !Number.isFinite(v))) || rows.at(-1)![0] < cmfbCycles * cmfbParameters(config).period * .999) throw new Error('SC-CMFB 波形数据不完整');
      return { rows, samples: sampleCmfbWaveform(rows, config), netlist };
    };
    const coarse = await solve(1000), fine = await solve(2000);
    const maxChargeErrorMv = Math.max(...fine.samples.map(s => Math.abs(s.fb - s.ideal))) * 1000;
    const maxRefinementMv = Math.max(...fine.samples.map((s, i) => Math.abs(s.fb - coarse.samples[i].fb))) * 1000;
    // Bounded display/export waveform; measurements above use the complete solver vectors.
    const waveform = fine.rows.filter((_, i, rows) => i % Math.ceil(rows.length / 4000) === 0 || i === rows.length - 1);
    log += '\n[测量] 在每周期末 φ2 断开与注入脉冲结束后插值采样。步长减半误差与理想充分建立电荷模型误差分别统计。';
    return { version: 1, config, at: new Date().toISOString(), engine: 'ngspice', scope: '开关级 SC-CMFB 传感网络；输出由理想电压源规定，未闭合 OTA 共模环路', samples: fine.samples, measurementWaveform:fine.rows, waveform, waveformColumns: ['time_s', 'vfb_V', 'vout_p_V', 'vout_n_V', 'phi1_V', 'phi2_V'], waveformNote: '波形为等索引抽取的显示/导出副本，至多约 4001 点，未保留所有开关边沿；保持窗测量与误差统计使用完整求解向量。', maxChargeErrorMv, maxRefinementMv, maxStepNs: cmfbParameters(config).period / 2000 * 1e9, log, netlist: fine.netlist };
  } catch (err) {
    if (err && typeof err === 'object' && 'stdout' in err) log += '\n[失败 stdout]\n' + String(err.stdout ?? '') + '\n[失败 stderr]\n' + String('stderr' in err ? err.stderr ?? '' : '');
    throw new SpiceSimulationError(err instanceof Error ? err.message : 'SC-CMFB 仿真失败', log);
  } finally { if (path.dirname(dir) === runtime && path.basename(dir).startsWith('cmfb-')) await rm(dir, { recursive: true, force: true }); }
}
