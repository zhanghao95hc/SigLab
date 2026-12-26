import { attemptEvidence } from './attemptEvidence.ts';
import { archiveSimulation } from './resultArchive.ts';
import { validateSimulationProvenance } from './simulationProvenance.ts';
import type { SimulationProvenance } from './simulationProvenance.ts';
import { courseMosSource,beginCourseMos,finishCourseMos,failCourseMos,publishCourseMos } from './courseMosStore.ts';
export class SimulationRequestError extends Error {
  stage?:import('./attemptEvidence.ts').FailureStage;
  netlist?:string;
  log: string | null;
  provenance?: SimulationProvenance;
  constructor(message: string, log: string | null = null, provenance?:SimulationProvenance, evidence?:unknown) { super(message); Object.assign(this,attemptEvidence(evidence)); this.log = log; this.provenance=provenance; }
}

type Endpoint = '/api/course-validation' | '/api/sampling-continuous' | '/api/schematic-noise' | '/api/folded-performance' | '/api/course-reference' | '/api/schematic' | '/api/spice' | '/api/cmfb' | '/api/sram' | '/api/sram-peripheral' | '/api/digital' | '/api/folded' | '/api/bias-generator' | '/api/sram-column' | '/api/bias-system';
export type SimulationEndpoint = Endpoint;
type Options = { timeoutMs?: number; request?: typeof fetch; archive?: boolean };

/** Bound the entire request, including reading JSON; keep engine diagnostics on HTTP failures. */
export async function postSimulation<T>(endpoint: Endpoint, payload: unknown, { timeoutMs = 60000, request = fetch, archive = true }: Options = {}): Promise<T> {
  const source=courseMosSource(endpoint,payload),notify=typeof window!=='undefined';if(notify){beginCourseMos(source);window.dispatchEvent(new Event('signal-lab:simulation-request'));}
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new SimulationRequestError('等待本地仿真服务超时。引擎可能仍在结束本次运行，请稍后重试。'));
      controller.abort();
    }, timeoutMs);
  });
  try {
    return await Promise.race([expired, (async () => {
      const response = await request(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), signal: controller.signal });
      let data: unknown;
      try { data = await response.json(); }
      catch { throw new SimulationRequestError(`本地仿真服务返回了无法读取的结果（HTTP ${response.status}）。请确认教程服务正在运行后重试。`); }
      if (typeof data !== 'object' || data === null || Array.isArray(data)) throw new SimulationRequestError('本地仿真服务返回的结果格式不正确，请重试。');
      const diagnostic = data as { error?: unknown; log?: unknown; provenance?:unknown };
      const provenance=diagnostic.provenance===undefined?undefined:validateSimulationProvenance(diagnostic.provenance);
      if (!response.ok) throw new SimulationRequestError(typeof diagnostic.error === 'string' ? diagnostic.error : `本地仿真请求失败（HTTP ${response.status}），请稍后重试。`, typeof diagnostic.log === 'string' ? diagnostic.log : null,provenance,diagnostic);
      if(controller.signal.aborted)throw new SimulationRequestError('本次请求已超时，请重新运行。');
      if(archive&&typeof diagnostic.log==='string'&&typeof (data as Record<string,unknown>).netlist==='string')archiveSimulation(endpoint,payload,data as Record<string,unknown>);
      if(notify)publishCourseMos(source,data as Record<string,unknown>);
      return data as T;
    })()]);
  } catch (error) {
    if(notify)failCourseMos(source,error instanceof Error?error.message:'仿真失败',error instanceof SimulationRequestError?error.log:null);
    if (error instanceof SimulationRequestError) throw error;
    throw new SimulationRequestError('无法连接本地仿真服务。请检查教程服务是否正在运行，连接恢复后可直接重试。');
  } finally { clearTimeout(timer);if(notify)finishCourseMos(source); }
}
