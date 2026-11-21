export type SpiceStatus = 'checking' | 'ready' | 'service-offline' | 'engine-missing';
export type SpiceQueue = { running: number; waiting: number; slots: number };
export type SpiceConnection = { status: SpiceStatus; checking: boolean; reconnect: () => void; queue?: SpiceQueue; recommendedParallelism?: number };

export const spiceStatusLabels: Record<SpiceStatus, string> = {
  checking: '检查引擎…',
  ready: '本地引擎可用',
  'service-offline': '本地服务未连接',
  'engine-missing': '未找到 ngspice',
};

// A failed request is different from a running service without an engine.
export async function readSpiceHealth(request: typeof fetch = fetch, signal?: AbortSignal): Promise<{status:SpiceStatus;queue?:SpiceQueue;recommendedParallelism?:number}> {
  try {
    const response = await request('/api/health', { cache: 'no-store', signal });
    if (!response.ok) return {status:'service-offline'};
    const data = await response.json();
    if (data?.app !== 'signal-lab' || typeof data.spice !== 'boolean') return {status:'service-offline'};
    const queue = data.queue;
    const validQueue = queue && [queue.running,queue.waiting,queue.slots].every(n=>Number.isInteger(n)&&n>=0);
    const recommended = data.recommendedParallelism;
    return {status:data.spice ? 'ready' : 'engine-missing', ...(validQueue ? {queue} : {}),
      ...(Number.isInteger(recommended) && recommended>0 ? {recommendedParallelism:recommended} : {})};
  } catch {
    return {status:'service-offline'};
  }
}
export async function checkSpiceHealth(request: typeof fetch = fetch, signal?: AbortSignal): Promise<SpiceStatus> {
  return (await readSpiceHealth(request, signal)).status;
}
