import { createSimulationProvenance } from '../src/simulationProvenance.ts';
import type { SimulationProvenance } from '../src/simulationProvenance.ts';
import { getSpiceVersion } from './spice.ts';

export async function simulationProvenance(
 executable: string | null,
 overrides: Partial<Pick<SimulationProvenance, 'modelVersion' | 'measurementVersion' | 'samplingVersion'>> = {},
): Promise<SimulationProvenance> {
 const solver: SimulationProvenance['solver'] = executable
  ? { name: 'ngspice', version: await getSpiceVersion(executable) }
  : { name: 'behavioral', version: 'signal-lab-behavioral-v1' };
 return createSimulationProvenance(solver, overrides, process.platform + '-' + process.arch);
}
