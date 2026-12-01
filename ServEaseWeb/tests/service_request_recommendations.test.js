import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
let server;
let client;
let calls;
const originalFetch = globalThis.fetch;

test.before(async () => {
  globalThis.localStorage = {
    getItem: () => null,
    setItem: () => {},
    removeItem: () => {},
  };
  globalThis.window = { location: { href: '' } };
  server = await createServer({
    root,
    configFile: false,
    appType: 'custom',
    logLevel: 'silent',
    server: { middlewareMode: true },
  });
  client = await server.ssrLoadModule('/src/api/client.js');
});

test.after(async () => {
  await server?.close();
  globalThis.fetch = originalFetch;
});

test.beforeEach(() => {
  calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options });
    return {
      ok: true,
      status: 200,
      json: async () => ({ providers: [], radiusKm: 50 }),
    };
  };
});

test('provider recommendations send the slider radius to the backend', async () => {
  await client.getRecommendedProviders('SR-0007', { radiusKm: 50 });

  assert.equal(calls.length, 1);
  const url = new URL(calls[0].url);
  assert.equal(url.pathname, '/api/service-requests/SR-0007/providers');
  assert.equal(url.searchParams.get('radiusKm'), '50');
  assert.equal(calls[0].options.method, 'GET');
});

test('provider recommendations remain backward compatible without a radius override', async () => {
  await client.getRecommendedProviders('SR-0007');

  const url = new URL(calls[0].url);
  assert.equal(url.pathname, '/api/service-requests/SR-0007/providers');
  assert.equal(url.search, '');
});
