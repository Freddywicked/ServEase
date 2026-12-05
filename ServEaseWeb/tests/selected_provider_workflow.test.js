import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
const storage = () => {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
    clear: () => values.clear(),
  };
};

let server;
let client;
let providerRequest;
let calls;
const originalFetch = globalThis.fetch;

test.before(async () => {
  globalThis.localStorage = storage();
  globalThis.sessionStorage = storage();
  globalThis.window = { location: { href: '' } };
  server = await createServer({
    root,
    configFile: false,
    appType: 'custom',
    logLevel: 'silent',
    server: { middlewareMode: true },
  });
  client = await server.ssrLoadModule('/src/api/client.js');
  providerRequest = await server.ssrLoadModule('/utils/providerRequest.js');
});

test.after(async () => {
  await server?.close();
  globalThis.fetch = originalFetch;
});

test.beforeEach(() => {
  sessionStorage.clear();
  calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options });
    return { ok: true, status: 200, json: async () => ({ request: { id: 'SR-0007' } }) };
  };
});

const options = [
  { value: 'Home Repair', label: 'Home Repair' },
  { value: 'Automotive', label: 'Automotive' },
  { value: 'IT-Related Devices', label: 'IT-Related Devices' },
  { value: 'Phone Device', label: 'Phone Device' },
];
const provider = {
  id: 'provider-1',
  name: 'Provider One',
  categories: [{ key: 'phone-device', label: 'Phone Device' }],
};

test('one provider category maps to and preselects the web form value', () => {
  assert.equal(providerRequest.preselectedCategoryForProvider(options, provider), 'Phone Device');
  assert.deepEqual(providerRequest.categoriesForProvider(options, provider), [options[3]]);
});

test('multiple provider categories remain restricted and require a choice', () => {
  const multiCategoryProvider = {
    ...provider,
    categories: [options[2], options[3]].map((category, index) => ({
      key: index === 0 ? 'it-related-devices' : 'phone-device',
      label: category.label,
    })),
  };
  assert.equal(providerRequest.preselectedCategoryForProvider(options, multiCategoryProvider), null);
  assert.deepEqual(providerRequest.categoriesForProvider(options, multiCategoryProvider), [options[2], options[3]]);
});

test('the selected provider persists with the draft and clears when the flow ends', () => {
  client.setDraftProvider(provider);
  client.setDraftRequestId('SR-0007');
  assert.deepEqual(client.getDraftProvider(), provider);
  assert.equal(client.getDraftRequestId(), 'SR-0007');

  client.clearDraftRequestId();
  assert.equal(client.getDraftProvider(), null);
  assert.equal(client.getDraftRequestId(), null);
});

test('direct AI exits submit the existing draft only to the selected provider', async () => {
  client.setDraftProvider(provider);
  const selected = await client.submitDraftToSelectedProvider('SR-0007');

  assert.deepEqual(selected, provider);
  assert.equal(calls.length, 1);
  assert.equal(new URL(calls[0].url).pathname, '/api/service-requests/SR-0007/submit');
  assert.deepEqual(JSON.parse(calls[0].options.body), { providerIds: ['provider-1'] });
});

test('direct submission cannot run without a selected provider', async () => {
  await assert.rejects(client.submitDraftToSelectedProvider('SR-0007'), /Choose a service provider/);
  assert.equal(calls.length, 0);
});
