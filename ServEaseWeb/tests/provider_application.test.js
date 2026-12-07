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
  globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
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
    return { ok: true, status: 200, json: async () => ({ ok: true }) };
  };
});

const submitApplication = (offersHomeService) =>
  client.submitProviderApplication(
    {
      categories: ['home-repair'],
      homeRepairServices: [],
      services: [],
      yearsOfExperience: 3,
      offersHomeService,
      homeServiceRadiusKm: offersHomeService ? 35 : null,
    },
    {
      validId: new Blob(['id'], { type: 'image/jpeg' }),
      selfie: new Blob(['selfie'], { type: 'image/jpeg' }),
      supportingDocs: [],
    }
  );

test('provider application submits the selected home-service radius', async () => {
  await submitApplication(true);

  const body = calls[0].options.body;
  assert.equal(new URL(calls[0].url).pathname, '/api/providers/apply');
  assert.equal(body.get('offersHomeServices'), 'yes');
  assert.equal(body.get('homeServiceRadiusKm'), '35');
});

test('provider application omits the radius when home service is not offered', async () => {
  await submitApplication(false);

  const body = calls[0].options.body;
  assert.equal(body.get('offersHomeServices'), 'no');
  assert.equal(body.has('homeServiceRadiusKm'), false);
});
