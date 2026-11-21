import { defaultMosNumerics } from './mosNumerics';
import type { MosNumerics } from './mosNumerics';
import type { Params } from './models';
import type { MosDesign } from './mosDesign';
import { defaultMosStimulus } from './mosStimulus';
import type { MosStimulus } from './mosStimulus';
import type { SpiceResult } from './spiceTypes';
import { postSimulation } from './simulationRequest';
export { SimulationRequestError as MosRequestError } from './simulationRequest';
export async function requestMos(params: Params, design: MosDesign, stimulus: MosStimulus = defaultMosStimulus, numerics: MosNumerics = defaultMosNumerics): Promise<SpiceResult> {
  return postSimulation<SpiceResult>('/api/spice', { id: 'opamp', circuit: 'opamp-mos', params, design, stimulus, numerics });
}
