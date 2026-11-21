import { test } from 'node:test';
import assert from 'node:assert/strict';
import { postSimulation, SimulationRequestError } from '../src/simulationRequest.ts';

test('simulation requests post the experiment snapshot and preserve successful engine data', async () => {
  const payload = { params: { cl: 10 } }, result = { engine: 'ngspice', log: 'analysis complete', waveform: [[0, 1]] };
  const request: typeof fetch = async (url, init) => {
    assert.equal(url, '/api/sram');
    assert.equal(init?.method, 'POST');
    assert.deepEqual(JSON.parse(init?.body as string), payload);
    assert.ok(init?.signal);
    return Response.json(result);
  };
  assert.deepEqual(await postSimulation('/api/sram', payload, { request }), result);
});

test('simulation HTTP failures preserve engine logs and busy diagnostics', async () => {
  for (const [status, error, log] of [[400, '收敛失败', 'ngspice convergence diagnostic'], [429, '仿真正在运行，请稍后重试', null]] as const) {
    const request: typeof fetch = async () => Response.json({ error, log }, { status });
    await assert.rejects(postSimulation('/api/spice', {}, { request }), e => e instanceof SimulationRequestError && e.message === error && e.log === log);
  }
});

test('offline requests give an actionable diagnosis and permit a later retry', async () => {
  let calls = 0;
  const request: typeof fetch = async () => { if (++calls === 1) throw new TypeError('Failed to fetch'); return Response.json({ engine: 'ngspice' }); };
  await assert.rejects(postSimulation('/api/digital', {}, { request }), /无法连接本地仿真服务/);
  assert.deepEqual(await postSimulation('/api/digital', {}, { request }), { engine: 'ngspice' });
});

test('HTML, malformed JSON and invalid response shapes do not reach plot rendering', async () => {
  for (const body of ['<html>service unavailable</html>', '{', 'null', '[]']) {
    const request: typeof fetch = async () => new Response(body, { status: 503 });
    await assert.rejects(postSimulation('/api/cmfb', {}, { request }), SimulationRequestError);
  }
});

test('a hung connection times out and aborts its request', async () => {
  let signal: AbortSignal | null | undefined;
  const request: typeof fetch = async (_, init) => { signal = init?.signal; return new Promise<Response>(() => {}); };
  await assert.rejects(postSimulation('/api/spice', {}, { request, timeoutMs: 20 }), /超时/);
  assert.equal(signal?.aborted, true);
});

test('timeout also covers a response whose headers arrived but body never completed', async () => {
  const request: typeof fetch = async () => new Response(new ReadableStream({ start() {} }));
  await assert.rejects(postSimulation('/api/sram-peripheral', {}, { request, timeoutMs: 20 }), /超时/);
});
