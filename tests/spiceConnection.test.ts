import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkSpiceHealth } from '../src/spiceConnection.ts';

const response = (body: unknown, status = 200): typeof fetch => async () => Response.json(body, { status });

test('SPICE connection distinguishes unavailable service, missing engine and ready engine', async () => {
  const disconnected: typeof fetch = async () => { throw new TypeError('Failed to fetch'); };
  assert.equal(await checkSpiceHealth(disconnected), 'service-offline');
  assert.equal(await checkSpiceHealth(response({ app: 'signal-lab', spice: false })), 'engine-missing');
  assert.equal(await checkSpiceHealth(response({ app: 'signal-lab', spice: true })), 'ready');
});

test('SPICE health rejects HTTP errors, HTML and unrelated or malformed JSON', async () => {
  const html: typeof fetch = async () => new Response('<html>Vite page</html>');
  for (const request of [html, response({ app: 'signal-lab', spice: true }, 503), response({ spice: true }), response({ app: 'signal-lab', spice: 'true' }), response(null)]) {
    assert.equal(await checkSpiceHealth(request), 'service-offline');
  }
});

test('A later health check recovers after a transient disconnect without a page reload', async () => {
  let requests = 0;
  const reconnect: typeof fetch = async () => {
    if (++requests === 1) throw new TypeError('Failed to fetch');
    return Response.json({ app: 'signal-lab', spice: true });
  };
  assert.equal(await checkSpiceHealth(reconnect), 'service-offline');
  assert.equal(await checkSpiceHealth(reconnect), 'ready');
});
