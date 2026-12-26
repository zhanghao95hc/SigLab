import { buildId, courseVersion } from './buildInfo.ts';

// Bump these identifiers when numerical behavior changes, independently of UI builds.
export const simulationProtocols = {
 model: 'signal-lab-edu-models-v1',
 measurement: 'signal-lab-measurements-v3',
 sampling: 'signal-lab-mc-v1',
} as const;

export function usesLegacyMeasurement(version?:string){
 return version==='signal-lab-measurements-v1'||version==='signal-lab-measurements-v2';
}

export type SimulationProvenance = {
 schemaVersion: 1;
 buildId: string;
 courseVersion: string;
 modelVersion: string;
 measurementVersion: string;
 samplingVersion: string;
 solver: { name: 'ngspice' | 'behavioral'; version: string | null };
 platform?: string;
};

function identifier(value: unknown): string {
 if (typeof value !== 'string' || !value.trim() || value.length > 256 || /[\u0000-\u001f]/.test(value)) {
  throw Error('仿真版本记录无效');
 }
 return value;
}

export function validateSimulationProvenance(raw: unknown): SimulationProvenance {
 const p = raw as SimulationProvenance;
 if (!p || p.schemaVersion !== 1 || !p.solver || !['ngspice', 'behavioral'].includes(p.solver.name)) {
  throw Error('仿真版本记录无效');
 }
 return {
  schemaVersion: 1,
  buildId: identifier(p.buildId),
  courseVersion: identifier(p.courseVersion),
  modelVersion: identifier(p.modelVersion),
  measurementVersion: identifier(p.measurementVersion),
  samplingVersion: identifier(p.samplingVersion),
  solver: { name: p.solver.name, version: p.solver.version === null ? null : identifier(p.solver.version) },
  ...(p.platform === undefined ? {} : { platform: identifier(p.platform) }),
 };
}

export function createSimulationProvenance(
 solver: SimulationProvenance['solver'],
 overrides: Partial<Pick<SimulationProvenance, 'modelVersion' | 'measurementVersion' | 'samplingVersion'>> = {},
 platform?: string,
): SimulationProvenance {
 return validateSimulationProvenance({
  schemaVersion: 1, buildId, courseVersion,
  modelVersion: simulationProtocols.model,
  measurementVersion: simulationProtocols.measurement,
  samplingVersion: simulationProtocols.sampling,
  ...overrides,
  solver,
  ...(platform === undefined ? {} : { platform }),
 });
}

export function compatibleSimulationProvenance(
 saved: SimulationProvenance | undefined,
 current: SimulationProvenance,
 legacyBuildId?: string,
): boolean {
 if (!saved) return legacyBuildId === current.buildId;
 const previous = validateSimulationProvenance(saved), next = validateSimulationProvenance(current);
 if (previous.modelVersion !== next.modelVersion || previous.measurementVersion !== next.measurementVersion ||
     previous.samplingVersion !== next.samplingVersion || previous.solver.name !== next.solver.name ||
     previous.solver.version !== next.solver.version ||
     previous.platform !== undefined && next.platform !== undefined && previous.platform !== next.platform) return false;
 // With an unidentified engine, only the originating build can safely resume.
 return previous.solver.version !== null || previous.buildId === next.buildId;
}
