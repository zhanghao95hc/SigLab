import { compileNoise, buildNoiseData } from '../src/noise.ts';
import type { NoiseConfig } from '../src/noise.ts';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, mkdtemp, writeFile, readFile, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { compileSchematic, parseEngineering, mosOpFields } from '../src/schematic.ts';
import type { Schematic, CircuitResult, MosOperatingPoint } from '../src/schematic.ts';
import { findSpice, SpiceSimulationError, spiceRuntime } from './spice.ts';
const run = promisify(execFile), runtime = spiceRuntime;
// ngspice's OpenMP team is limited per process so concurrent workbench jobs share cores.
const schematicEngineEnv = { ...process.env, OMP_THREAD_LIMIT:'1' };
import { withSchematicNumerics } from '../src/schematicNumerics.ts';
import type { SchematicNumerics } from '../src/schematicNumerics.ts';
export type { SchematicNumerics } from '../src/schematicNumerics.ts';
export async function simulateSchematic(input: Schematic, executable?: string | null, noise?:NoiseConfig, numerics?:SchematicNumerics): Promise<CircuitResult> {
 let stage:import('../src/attemptEvidence.ts').FailureStage='validation';
 let netlist:string|undefined;
 let dir:string|undefined,log='';
 try {
  const circuit = noise?compileNoise(input,noise):compileSchematic(input);
  if (circuit.errors.length) throw Error(circuit.errors.join('；'));
  if(numerics!==undefined)circuit.netlist=withSchematicNumerics(circuit.netlist,numerics);
  netlist=circuit.netlist;
  stage='prepare';
  const engine = executable ?? await findSpice();
  if (!engine) throw Error('未找到 ngspice，请检查本地引擎。');
  await mkdir(runtime, { recursive: true });
  const workspace = await mkdtemp(path.join(runtime, 'schematic-'));
  dir=workspace;
  await writeFile(path.join(workspace, 'circuit.cir'), circuit.netlist);
  stage='solve';
  const result = await run(engine, ['-b', 'circuit.cir'], { cwd: dir, timeout: 20000, windowsHide: true, maxBuffer: 1024 * 1024, env:schematicEngineEnv });
  log = `[stdout]\n${result.stdout}\n[stderr]\n${result.stderr || '(无输出)'}`;
  if (/simulation\(s\) aborted|timestep too small|fatal error|Error on line|singular matrix|no such vector/i.test(log)) throw Error('引擎未完成求解，请检查偏置、DC 通路及日志。');
  stage='read';
  const readTable = async (file: string, columns: number) => {
   const filename = path.join(workspace, file);
   if ((await stat(filename)).size > 32 * 1024 * 1024) throw Error('波形数据超过首版 32 MiB 限制，请增大步长。');
   const rows = (await readFile(filename, 'utf8')).trim().split(/\r?\n/).slice(1).map(l => l.trim().split(/\s+/).map(Number));
   if (!rows.length || rows.some(r => r.length !== columns || r.some(n => !Number.isFinite(n)))) throw Error('引擎返回的波形不完整或包含无效数值。');
   return rows;
  };
  const op = await readTable('operating.dat', circuit.nodes.length + 1), ac = circuit.graph.analysis.kind === 'ac';
  const mosOperatingPoints: MosOperatingPoint[] = await Promise.all(circuit.mosDevices.map(async ({nodes: _nodes, ...device}, i) => {
   const table = await readTable(`mos-${i}.dat`, mosOpFields.length + 1);
   if (table.length !== 1) throw Error('MOS 工作点数据应为单一 DC 偏置点。');
   const values = Object.fromEntries(mosOpFields.map((k,j)=>[k,table[0][j+1]])) as MosOperatingPoint['values'];
   // MOS1 reports model-normalized ID for PMOS; expose the physical D -> S sign.
   if(device.device.kind === 'PMOS') values.id *= -1;
   return {...device,values};
  }));
  const all = await readTable('wave.dat', circuit.nodes.length * (ac ? 2 : 1) + 1), a = circuit.graph.analysis;
  let branchCurrents:CircuitResult['branchCurrents'];
  if(circuit.currentSources.length){
   const sources=circuit.currentSources.map(s=>s.id),sourceOp=await readTable('source-op.dat',sources.length+1),rows=await readTable('source-wave.dat',sources.length*(ac?2:1)+1);
   if(rows.length!==all.length||rows.some((r,i)=>Math.abs(r[0]-all[i][0])>Math.max(1e-15,Math.abs(all[i][0])*1e-10)))throw Error('电压源电流与电压波形的采样轴不一致');
   branchCurrents={sources,operatingPoint:Object.fromEntries(sources.map((s,i)=>[s,sourceOp[0][i+1]])),rows};
  }
  // A DEC grid need not land exactly on fstop. Check the last requested logarithmic point.
  const expectedEnd = a.kind === 'tran' ? parseEngineering(a.duration) : a.kind === 'ac' ? parseEngineering(a.start) * 10 ** (Math.floor(Math.log10(parseEngineering(a.stop) / parseEngineering(a.start)) * parseEngineering(a.points) + 1e-8) / parseEngineering(a.points)) : null;
  if (expectedEnd !== null && all.at(-1)![0] < expectedEnd * .99999) throw Error('仿真提前结束，未覆盖要求的时间或频率范围。');
  if (a.kind === 'dc' && all.length < Math.floor((parseEngineering(a.stop) - parseEngineering(a.start)) / parseEngineering(a.step)) + 1) throw Error('DC 扫描数据点不完整。');
  let noiseData:CircuitResult['noise'];if(noise){const filename=path.join(workspace,'noise-raw.dat');if((await stat(filename)).size>32*1024*1024)throw Error('噪声数据超过 32 MiB，请缩小频带或降低点数');const totals=await readTable('noise-total.dat',3);if(totals.length!==1)throw Error('噪声积分数据不完整');noiseData=buildNoiseData(await readFile(filename,'utf8'),totals[0],compileNoise(input,noise),all);}
  // Preserve every solver point. The editor plots a bounded copy, and CSV contains all rows.
  return { at: new Date().toISOString(), engine: 'ngspice', analysis: a, netlist: circuit.netlist, log, nodes: circuit.nodes, columns: [ac ? 'frequency_Hz' : a.kind === 'tran' ? 'time_s' : a.kind === 'dc' ? `${a.source}_sweep` : 'op', ...circuit.nodes.flatMap(n => ac ? [`${n}_real_V`, `${n}_imag_V`] : [`${n}_V`])], rows: all, originalPoints: all.length, operatingPoint: Object.fromEntries(circuit.nodes.map((n, i) => [n, op[0][i + 1]])), mosOperatingPoints, snapshot: circuit.graph,...(noiseData?{noise:noiseData}:{}),...(branchCurrents?{branchCurrents}:{}) };
 } catch (e) {
  if (e && typeof e === 'object' && 'stdout' in e) log += `\n[失败 stdout]\n${String(e.stdout)}\n[失败 stderr]\n${'stderr' in e ? String(e.stderr) : ''}`;
  throw Object.assign(new SpiceSimulationError(e instanceof Error ? e.message : '图形电路仿真失败', log.slice(0,1048576)),{stage,netlist});
 } finally { if (dir && path.dirname(dir) === runtime && path.basename(dir).startsWith('schematic-')) await rm(dir, { recursive: true, force: true }); }
}
