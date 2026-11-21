export const maxParallelSimulations = 32;
export const schematicRequestLimit = 2 * 1024 * 1024;
export const schematicBatchRequestLimit = 16 * 1024 * 1024;

export function validateParallelism(raw: unknown): number {
 if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 0 || raw > maxParallelSimulations)
  throw Error('仿真并行设置无效');
 return raw;
}

// Zero means automatic. Preserve a serial fallback until the server advertises its capacity.
export function simulationParallelism(preference: number, slots?: number, recommended = 4): number {
 return Math.max(1, Math.min(preference || recommended, slots ?? 1, maxParallelSimulations));
}

export async function runSimulationBatch<T>(
 items: readonly T[], parallelism: number, stopped: () => boolean, run: (item: T) => Promise<void>,
) {
 let next = 0, failed = false;
 async function worker() {
  try {
   while (!failed && !stopped() && next < items.length) {
    await run(items[next++]);
   }
  } catch (error) {
   failed = true;
   throw error;
  }
 }
 const workers = Array.from({length:Math.min(items.length,Math.max(1,parallelism))}, worker);
 const results = await Promise.allSettled(workers);
 const failure = results.find(result => result.status === 'rejected');
 if (failure) throw failure.reason;
}
