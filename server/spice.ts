import { readCourseMos } from './courseMos.ts';
import { validateMosNumerics } from '../src/mosNumerics.ts';
import type { MosNumerics } from '../src/mosNumerics.ts';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { makeNetlist } from '../src/netlists.ts';
import type { Params } from '../src/models.ts';
import { makeOpampMosNetlist, opampMosDevices } from '../src/opampMos.ts';
import type { MosOperatingPoint, SpiceCircuit, SpiceResult } from '../src/spiceTypes.ts';
import { validateSpiceCircuit } from '../src/spiceTypes.ts';
import { linearFrequencyResponse, withLinearTransient } from '../src/mosLinear.ts';
import { validateMosDesign } from '../src/mosDesign.ts';
import type { MosDesign } from '../src/mosDesign.ts';
import { measureLargeSignal, measureStep, waveformDifference } from '../src/spiceAnalysis.ts';
import { validateMosStimulus } from '../src/mosStimulus.ts';
import type { MosStimulus } from '../src/mosStimulus.ts';
const run = promisify(execFile);
const root = path.resolve(import.meta.dirname, '..');
// Installed bundles can be read-only, so the launcher can supply a writable scratch directory.
export const spiceRuntime = path.resolve(process.env.SIGNAL_LAB_RUNTIME || path.join(root, '.runtime'));
export class SpiceSimulationError extends Error {
  readonly log: string;
  constructor(message: string, log: string) { super(message); this.name = 'SpiceSimulationError'; this.log = log; }
}
function formatLog(stdout: string, stderr: string) {
  return `[stdout]\n${stdout.trimEnd() || '(无输出)'}\n\n[stderr]\n${stderr.trimEnd() || '(无输出)'}`;
}
const spiceVersions = new Map<string, string | null>();
function detectedSpiceVersion(stdout: string, stderr: string): string | null {
  return (stdout + '\n' + stderr).match(/\bngspice[-\s]+(\d+(?:\.\d+)*(?:[-+][A-Za-z0-9.]+)?)/i)?.[1] ?? null;
}
export async function getSpiceVersion(executable: string): Promise<string | null> {
  if (spiceVersions.has(executable)) return spiceVersions.get(executable)!;
  try {
    const { stdout, stderr } = await run(executable, ['--version'], { timeout: 5000, windowsHide: true });
    const version = detectedSpiceVersion(stdout, stderr);
    spiceVersions.set(executable, version);
    return version;
  } catch { return null; }
}
export async function findSpice(): Promise<string | null> {
  const candidates = [process.env.NGSPICE_PATH, path.join(root, 'tools/ngspice/Spice64/bin/ngspice_con.exe'), 'ngspice'];
  for (const candidate of candidates) {
    if (!candidate) continue;
    try {
      const { stdout, stderr } = await run(candidate, ['--version'], { timeout: 5000, windowsHide: true });
      spiceVersions.set(candidate, detectedSpiceVersion(stdout, stderr));
      return candidate;
    } catch { /* try next */ }
  }
  return null;
}
function parseTable(data: string, minColumns = 3) {
  return data.split(/\r?\n/).map(l => l.trim().split(/\s+/).map(Number)).filter(r => r.length >= minColumns && r.every(Number.isFinite));
}
export async function simulate(id: string, p: Params, executable?: string | null, circuit: SpiceCircuit = 'default', inputDesign?: MosDesign, inputStimulus?: MosStimulus, inputNumerics?: MosNumerics): Promise<SpiceResult> {
  validateSpiceCircuit(id, circuit);
  const mosOpamp = circuit === 'opamp-mos', design = mosOpamp ? validateMosDesign(inputDesign) : undefined;
  const stimulus = mosOpamp ? validateMosStimulus(inputStimulus) : undefined;
  const numerics = mosOpamp ? validateMosNumerics(inputNumerics) : undefined;
  const stepNs = numerics?.maxStepNs ?? .5;
  const netlist = mosOpamp ? makeOpampMosNetlist(p, stepNs, design, stimulus) : makeNetlist(id, p), engine = executable ?? await findSpice();
  if (!engine) throw new Error('未找到 ngspice。可下载网表运行，或按 README 配置 NGSPICE_PATH 后重启。');
  const runtime = spiceRuntime;
  await mkdir(runtime, { recursive: true });
  const dir = await mkdtemp(path.join(runtime, 'spice-'));
  let log = '';
  try {
    await writeFile(path.join(dir, 'experiment.cir'), netlist);
    const { stdout, stderr } = await run(engine, ['-b', 'experiment.cir'], { cwd: dir, timeout: 15000, windowsHide: true, maxBuffer: 1024 * 1024 });
    log = formatLog(stdout, stderr);
    if (/simulation\(s\) aborted|timestep too small|fatal error|Error on line/i.test(stdout + '\n' + stderr)) throw new Error('SPICE 提前中止，结果不完整。请检查网表和数值设置。');
    const [ac, transient, loop] = await Promise.all([readFile(path.join(dir, mosOpamp ? 'mos-ac.dat' : 'ac.dat'), 'utf8'), readFile(path.join(dir, mosOpamp ? 'mos-tran.dat' : 'tran.dat'), 'utf8'), mosOpamp ? readFile(path.join(dir, 'mos-loop.dat'), 'utf8') : Promise.resolve('')]);
    const mosSnapshot = await readCourseMos(dir,netlist);
    const op: Record<string, number> = {};
    for (const [key, pattern] of Object.entries({ vd: /v\(out\)\s*=\s*([\d.eE+\-]+)/i, id: /@m1\[id\]\s*=\s*([\d.eE+\-]+)/i, gm: /@m1\[gm\]\s*=\s*([\d.eE+\-]+)/i })) {
      const match = stdout.match(pattern); if (match) op[key] = Number(match[1]);
    }
    let devices: MosOperatingPoint[] | undefined;
    if (mosOpamp) {
      const value = (name: string) => {
        const prefix = name.toLowerCase() + ' =';
        const line = stdout.split(/\r?\n/).find(row => row.trim().toLowerCase().startsWith(prefix));
        const result = line ? Number(line.split('=')[1]) : NaN;
        if (!Number.isFinite(result)) throw new Error(`MOS 工作点数据不完整：${name}`);
        return result;
      };
      for (const name of ['v1', 'vout', 'tail', ...(p.mode === 1 ? ['vb'] : [])]) op[name] = value(`v(${name})`);
      op.idd = value('supply_current');
      devices = opampMosDevices(p.mode, design).map(m => {
        const prefix = '@' + m.id.toLowerCase();
        const current = value(prefix + '[id]'), gm = value(prefix + '[gm]'), gds = value(prefix + '[gds]');
        const vgs = value(prefix + '[vgs]'), vds = value(prefix + '[vds]'), vdsat = value(prefix + '[vdsat]');
        const margin = Math.abs(vds) - Math.abs(vdsat);
        const caps = Object.fromEntries(['cgs', 'cgd', 'cgb', 'cbd', 'cbs', 'gbd', 'gbs', 'gmbs'].map(key => [key, value(prefix + '[' + key + ']')])) as Pick<MosOperatingPoint, 'cgs' | 'cgd' | 'cgb' | 'cbd' | 'cbs' | 'gbd' | 'gbs' | 'gmbs'>;
        return { id: m.id, type: m.type, current, gm, gds, vgs, vds, vdsat, margin, ...caps, region: Math.abs(current) < 1e-12 || Math.abs(vgs) <= .45 ? '截止' : margin >= 0 ? '饱和' : '三极管' };
      });
    }
    let acData = parseTable(ac);
    const tranData = parseTable(transient);
    const targetRows=mosOpamp?parseTable(await readFile(path.join(dir,'mos-target.dat'),'utf8')):undefined;
    const dcTarget=targetRows?.[0]?.[2];
    if(mosOpamp&&(targetRows?.length!==1||!Number.isFinite(dcTarget)))throw Error('独立 DC 目标求解结果无效');
    const currentData = mosOpamp ? parseTable(await readFile(path.join(dir, 'mos-current.dat'), 'utf8')) : undefined;
    const nodeData = mosOpamp ? parseTable(await readFile(path.join(dir, 'mos-nodes.dat'), 'utf8'), 2) : undefined;
    if (nodeData && (nodeData.length !== tranData.length || nodeData.some((row, i) => row.length !== 2 || row.some(v => !Number.isFinite(v)) || row[0] !== tranData[i][0]))) throw new Error('MOS 动画内部节点数据不完整或时间不一致');
    const largeSignal = currentData ? measureLargeSignal(tranData, currentData, p.cc, p.cl, p.mode) : undefined;
    if (mosOpamp) {
      const loopData = parseTable(loop);
      if (!loopData.length || loopData.length !== acData.length || loopData.some((row, i) => Math.abs(row[0] / acData[i][0] - 1) > 1e-8)) throw new Error('MOS 环路与闭环 AC 数据不完整或频点不一致');
      acData = loopData.map((row, i) => [...row, ...acData[i].slice(1)]);
    }
    if (!acData.length || !tranData.length) throw new Error('SPICE 未生成有效数据');
    let linear: SpiceResult['linear'], convergence: SpiceResult['convergence'];
    if (mosOpamp && devices) {
      const extracted = linearFrequencyResponse(p, devices, acData);
      extracted.netlist = withLinearTransient(extracted.netlist, stimulus!, stepNs);
      await writeFile(path.join(dir, 'linear.cir'), extracted.netlist);
      let linearTransient: number[][] | undefined;
      let poleLog = '', poleStatus = extracted.poleStatus, acVerified = false;
      try {
        const diagnostic = await run(engine, ['-b', 'linear.cir'], { cwd: dir, timeout: 15000, windowsHide: true, maxBuffer: 1024 * 1024 });
        poleLog = formatLog(diagnostic.stdout, diagnostic.stderr);
        const [linearClosed, linearLoop] = await Promise.all(['linear-closed.dat', 'linear-loop.dat'].map(async file => parseTable(await readFile(path.join(dir, file), 'utf8'))));
        if (linearClosed.length !== acData.length || linearLoop.length !== acData.length) throw new Error('等效网表 AC 核对数据不完整');
        for (let i = 0; i < acData.length; i++) {
          extracted.maxGainErrorDb = Math.max(extracted.maxGainErrorDb, Math.abs(linearLoop[i][1] - acData[i][1]), Math.abs(linearClosed[i][1] - acData[i][3]));
          extracted.maxPhaseErrorDeg = Math.max(extracted.maxPhaseErrorDeg, Math.abs(linearLoop[i][2] - acData[i][2]), Math.abs(linearClosed[i][2] - acData[i][4]));
        }
        linearTransient = parseTable(await readFile(path.join(dir, 'linear-tran.dat'), 'utf8'));
        if (!linearTransient.length || linearTransient.at(-1)![0] < 20.9e-6) throw new Error('工作点线性瞬态未完成');
        acVerified = true;
        poleLog += '\n[AC 核对] 等效网表也由 ngspice 独立求解；最大幅度/相位差已计入界面。';
        const found = [...diagnostic.stdout.matchAll(/pole\(\d+\)\s*=\s*([\d.eE+\-]+),\s*([\d.eE+\-]+)/g)].map(m => ({ re: Number(m[1]), im: Number(m[2]) }));
        const physical = found.filter(z => Math.hypot(z.re, z.im) > 1e-3);
        const agrees = physical.length === extracted.poles.length && physical.every(z => extracted.poles.some(q => Math.hypot(q.re - z.re, q.im - z.im) / Math.hypot(z.re, z.im) < 1e-4));
        poleStatus += agrees ? '；ngspice 非零极点核对一致' : '；ngspice PZ 未能完整核对';
        if (found.length > physical.length) poleLog += '\n[核对] PZ 额外零频点不属于完整 C/G 节点矩阵的特征根，未纳入物理极点。';
      } catch (error) {
        const failure = error as { stdout?: string; stderr?: string };
        poleLog += '\n' + (error instanceof Error ? error.message : '等效网络求解失败');
        if (typeof failure?.stdout === 'string' || typeof failure?.stderr === 'string') poleLog += '\n' + formatLog(failure.stdout ?? '', failure.stderr ?? '');
      }
      if (!acVerified) { log += '\n\n[等效网表核对失败]\n' + poleLog; throw new Error('工作点等效网表 AC / 瞬态核对未完成，请查看日志。'); }
      linear = { ...extracted, poleStatus, log: poleLog, transient: linearTransient, deviation: waveformDifference(tranData, linearTransient!, tranData[0][2]) };
      // Measure convergence using full solver data, before display decimation.
      // The second run only needs transient data, but uses exactly the same circuit.
      const halfNetlist = makeOpampMosNetlist(p, stepNs / 2, design, stimulus).replace(/\* Keep the unity-follower DC bias;[\s\S]*?\* Resolve the fast compensation-buffer ringing before plotting the step\./, '* Half-step transient verification.');
      await writeFile(path.join(dir, 'half-step.cir'), halfNetlist);
      const half = await run(engine, ['-b', 'half-step.cir'], { cwd: dir, timeout: 15000, windowsHide: true, maxBuffer: 1024 * 1024 });
      const fine = parseTable(await readFile(path.join(dir, 'mos-tran.dat'), 'utf8'));
      if (!fine.length || fine.at(-1)![0] < 20.9e-6) throw new Error('减半步长验证未完成');
      const fineCurrents = parseTable(await readFile(path.join(dir, 'mos-current.dat'), 'utf8'));
      const peak = (rows: number[][]) => rows.reduce((v, row) => row[0] >= 1e-6 ? Math.max(v, Math.sign(stimulus!.stepMv) * (row[2] - rows[0][2])) : v, 0);
      convergence = { stepNs, halfStepNs: stepNs / 2, waveformDeltaV: waveformDifference(tranData, fine).maxAbsV, peakDeltaPct: Math.abs(peak(fine) - peak(tranData)) / (Math.abs(stimulus!.stepMv) / 1000) * 100, finalDeltaV: Math.abs(fine.at(-1)![2] - tranData.at(-1)![2]), fineStep: measureStep(fine,1e-6,dcTarget), fineLargeSignal: measureLargeSignal(fine, fineCurrents, p.cc, p.cl, p.mode) };
      log += '\n\n[减半步长验证]\n' + formatLog(half.stdout, half.stderr) + '\n\n[提取模型闭环极点]\n' + poleLog;
    }
    const model = mosOpamp ? `${p.mode === 1 ? 'Ahuja · 10' : '普通 Miller · 7'} 管 CMOS · LEVEL 1` : id === 'intro' ? '无源 RC 线性电路' : id === 'sampling' ? '电压控制理想开关 + RC 储能' : id === 'mos' ? 'MOS LEVEL 1 晶体管级教学模型' : `${p.mode === 1 ? 'Ahuja 电流缓冲' : '普通 Miller'} · gm-R-C 线性宏模型 v2`;
    const display = (data: number[][]) => data.filter((row, i) => i === data.length - 1 || (id === 'opamp' && row[0] <= 4e-6) || i % Math.max(1, Math.floor(data.length / 1200)) === 0);
    if (linear?.transient) linear.transient = display(linear.transient);
    return { mosSnapshot, id, circuit, params: p, design, stimulus, numerics, largeSignal, nodes: nodeData ? { names: ['nmir'], rows: display(nodeData) } : undefined, currents: currentData ? display(currentData) : undefined, engine: `ngspice ${stdout.match(/ngspice-(\d+)/)?.[1] || ''}`.trim(), model, op, devices, linear, convergence, measurementWaveform:tranData,step: mosOpamp ? measureStep(tranData,1e-6,dcTarget) : undefined, ac: acData, transient: display(tranData), netlist, log, at: new Date().toISOString() };
  } catch (error) {
    const failure = error as { stdout?: unknown; stderr?: unknown; code?: unknown; signal?: unknown } | null;
    const processFailed = failure && (typeof failure.stdout === 'string' || typeof failure.stderr === 'string');
    const message = processFailed ? `SPICE 执行失败（${failure.code || failure.signal || '进程错误'}），请查看仿真日志。` : error instanceof Error ? error.message : '仿真失败';
    const failureLog = processFailed ? formatLog(typeof failure.stdout === 'string' ? failure.stdout : '', typeof failure.stderr === 'string' ? failure.stderr : '') : `[system]\n${message}`;
    const output = log ? log + '\n\n[失败诊断]\n' + failureLog : failureLog;
    throw new SpiceSimulationError(message, output);
  } finally {
    const resolved = path.resolve(dir);
    if (resolved.startsWith(path.resolve(runtime) + path.sep)) await rm(resolved, { recursive: true, force: true });
  }
}
