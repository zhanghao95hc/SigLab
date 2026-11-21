import type { MonteReport } from './monteCarlo.ts';
import type { SweepReport } from './workbenchSweep.ts';

export type BatchKind = 'sweep' | 'monte' | 'pvt';
export type BatchState = 'running' | 'stopping' | 'stopped' | 'complete' | 'interrupted';
export type RetryMode = 'failed' | 'unfinished';
export const batchIdPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
export type BatchSummary = {
 id: string; kind: BatchKind; cellId: string | null; name: string; at: string;
 state: BatchState; revision: number; attempt: number; parallelism: number; total: number; done: number;
 failed: number; unfinished: number; error: string | null;
};
export type ManagedBatch = {runIds:string[]} & (
 | (BatchSummary & { kind: 'sweep'; report: SweepReport })
 | (BatchSummary & { kind: 'pvt'; report: import('./workbenchPvt.ts').PvtReport })
 | (BatchSummary & { kind: 'monte'; report: MonteReport }));

export function retryCount(report: SweepReport | MonteReport, mode: RetryMode) {
 const states='rows' in report?report.rows.map(row=>row.state):report.samples.map(sample=>sample.state);
 return states.filter(state=>mode==='failed'?state==='failed':['waiting','planned','running','stopped','interrupted'].includes(state)).length;
}
