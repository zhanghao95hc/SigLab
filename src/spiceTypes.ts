import type { SimulationProvenance } from './simulationProvenance.ts';
import type { CourseMosSnapshot } from './courseMos.ts';
import type { Params } from './models.ts';
import type { MosDesign } from './mosDesign.ts';
import type { MosStimulus } from './mosStimulus.ts';
import type { MosNumerics } from './mosNumerics.ts';
export type NodeWaveform = { names: string[]; rows: number[][] };
export type WaveformDifference = { maxAbsV: number; finalDifferenceV: number; endUs: number };
export type SpiceCircuit = 'default' | 'opamp-mos';
export type MosOperatingPoint = { id: string; type: 'NMOS' | 'PMOS'; current: number; gm: number; gds: number; vgs: number; vds: number; vdsat: number; margin: number; region: '截止' | '饱和' | '三极管'; cgs: number; cgd: number; cgb: number; cbd: number; cbs: number; gbd: number; gbs: number; gmbs: number };
export type StepMeasurement = { reference?:'dc'|'tail'; initialV: number; finalV: number; inputV: number; deltaV: number; staticErrorV: number; tailSpanV: number; finalConfirmed: boolean; overshootPct: number | null; envelope: number[][] };
export type EdgeMeasurement = { averageVus: number | null; t10Us: number | null; t90Us: number | null; peakForwardVus: number; peakReverseVus: number };
export type CapacitorMeasurement = { peakAbsA: number; chargeC: number; voltageChargeC: number; chargeErrorC: number };
export type LargeSignalMeasurement = { edge: EdgeMeasurement; cc: CapacitorMeasurement; cl: CapacitorMeasurement };
export type LinearModel = { ac: number[][]; transient?: number[][]; deviation?: WaveformDifference; maxGainErrorDb: number; maxPhaseErrorDeg: number; nodeCaps: { node: string; pf: number }[]; netlist: string; poles: { re: number; im: number }[]; poleResidual: number; poleStatus: string; log: string };
export type SpiceResult = { provenance?:SimulationProvenance; measurementWaveform?:number[][]; mosSnapshot?:CourseMosSnapshot; id: string; circuit: SpiceCircuit; params: Params; design?: MosDesign; stimulus?: MosStimulus; numerics?: MosNumerics; engine: string; model: string; op: Record<string, number>; devices?: MosOperatingPoint[]; linear?: LinearModel; step?: StepMeasurement; largeSignal?: LargeSignalMeasurement; currents?: number[][]; nodes?: NodeWaveform; convergence?: { waveformDeltaV?: number; peakDeltaPct: number; finalDeltaV: number; stepNs: number; halfStepNs: number; fineStep: StepMeasurement; fineLargeSignal?: LargeSignalMeasurement }; ac: number[][]; transient: number[][]; netlist: string; log: string; at: string };

export function sameOpampMosParams(a: Params, b: Params) { return a.mode === b.mode && a.cc === b.cc && a.cl === b.cl; }

export function validateSpiceCircuit(id: string, value: unknown): SpiceCircuit {
  if (value === undefined || value === 'default') return 'default';
  if (id === 'opamp' && value === 'opamp-mos') return 'opamp-mos';
  throw new Error('仿真电路选项无效');
}
