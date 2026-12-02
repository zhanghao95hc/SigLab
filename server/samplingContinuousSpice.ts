import { simulateSchematic } from './schematicSpice.ts';
import { continuousSamplingSchematic,measureContinuousSampling,continuousSteadyResidual,continuousSamplingNumerics } from '../src/samplingContinuous.ts';
import type { ContinuousSamplingResult } from '../src/samplingContinuous.ts';
import { validateParams } from '../src/models.ts';

export async function simulateContinuousSampling(input:unknown,engine?:string|null):Promise<ContinuousSamplingResult> {
 const params=validateParams('sampling',input),circuit=await simulateSchematic(continuousSamplingSchematic(params),engine,undefined,
  continuousSamplingNumerics);
 circuit.log+='\n[连续采样数值设置]\n时钟边沿为采样周期的 1%，长于 TRAN 最大步长；平顶脉宽已扣除一个边沿时间，保持实际阈值采集占空比。\n开关切换使用收紧的电流、相对误差及电荷容差；具体 .options 完整保存在本次网表。相末读数位于实际下降沿前 1 ps。';
 const warmupCycles=16,samples=measureContinuousSampling(circuit,params).slice(warmupCycles);
 if(samples.length!==64)throw Error('连续采样结果未包含 64 个完整采集相');
 return {params,circuit,samples,warmupCycles,steadyResidualV:continuousSteadyResidual(samples,params),maxErrorV:Math.max(...samples.map(s=>Math.abs(s.error))),
  netlist:circuit.netlist,log:circuit.log,engine:'ngspice',at:circuit.at};
}
