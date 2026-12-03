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
      json: async () => ({ items: [] }),
    };
  };
});

test('history API methods use the existing customer and provider routes', async () => {
  await client.getCustomerHistory('requests');
  await client.getCustomerHistoryDetails('SR-0001');
  await client.getProviderHistory();
  await client.getProviderHistoryDetails('SR-0002');

  assert.deepEqual(
    calls.map(({ url }) => new URL(url).pathname + new URL(url).search),
    [
      '/api/service-requests/history?type=requests',
      '/api/service-requests/SR-0001/history',
      '/api/provider/history',
      '/api/provider/history/SR-0002',
    ],
  );
  assert.equal(calls.every(({ options }) => options.method === 'GET'), true);
});
