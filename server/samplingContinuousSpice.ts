import { simulateSchematic } from './schematicSpice.ts';
import { continuousSamplingSchematic,measureContinuousSampling,continuousSteadyResidual } from '../src/samplingContinuous.ts';
import type { ContinuousSamplingResult } from '../src/samplingContinuous.ts';
import { validateParams } from '../src/models.ts';

export async function simulateContinuousSampling(input:unknown,engine?:string|null):Promise<ContinuousSamplingResult> {
 const params=validateParams('sampling',input),circuit=await simulateSchematic(continuousSamplingSchematic(params),engine);
 const warmupCycles=16,samples=measureContinuousSampling(circuit,params).slice(warmupCycles);
 if(samples.length!==64)throw Error('连续采样结果未包含 64 个完整采集相');
 return {params,circuit,samples,warmupCycles,steadyResidualV:continuousSteadyResidual(samples,params),maxErrorV:Math.max(...samples.map(s=>Math.abs(s.error))),
  netlist:circuit.netlist,log:circuit.log,engine:'ngspice',at:circuit.at};
}
