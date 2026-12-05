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
    root, configFile: false, appType: 'custom', logLevel: 'silent', server: { middlewareMode: true },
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
    return { ok: true, status: 200, json: async () => ({ reports: [], total: 0 }) };
  };
});

test('web report wrapper preserves reporter role and canonical report fields', async () => {
  await client.submitReport({
    type: 'user_report', reporterRole: 'service_provider', subject: 'Conduct',
    details: 'Details', reportedUserName: 'customer2',
  });
  const { url, options } = calls[0];
  assert.equal(new URL(url).pathname, '/api/reports');
  assert.equal(options.method, 'POST');
  assert.equal(options.body.get('type'), 'user_report');
  assert.equal(options.body.get('reporter_role'), 'service_provider');
  assert.equal(options.body.get('reported_user_name'), 'customer2');
});

test('admin report API methods use list, detail and status routes', async () => {
  await client.getAdminReports({ tab: 'system', search: 'crash', page: 2, pageSize: 5 });
  await client.getAdminReport('report-1');
  await client.updateAdminReportStatus('report-1', { status: 'resolved', admin_note: 'Fixed' });
  assert.equal(new URL(calls[0].url).pathname + new URL(calls[0].url).search,
    '/api/admin/reports?tab=system&page=2&pageSize=5&search=crash');
  assert.equal(new URL(calls[1].url).pathname, '/api/admin/reports/report-1');
  assert.equal(new URL(calls[2].url).pathname, '/api/admin/reports/report-1/status');
  assert.equal(calls[2].options.method, 'PATCH');
});
