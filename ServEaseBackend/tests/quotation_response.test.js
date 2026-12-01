const test = require('node:test');
const assert = require('node:assert/strict');

const mockModule = (request, exports) => {
  const filename = require.resolve(request);
  require.cache[filename] = { id: filename, filename, loaded: true, exports };
};

let row;
let recipient;
let recipientUpdates;
let requestUpdates;
let notifications;

const Request = {
  formatRequestId: (number) => `SR-${String(number).padStart(4, '0')}`,
  parseRequestId: (value) => (/^SR-0144$/i.test(String(value)) ? 144 : null),
  findByRequestNo: async () => row,
  listRecipients: async () => [recipient],
  findUsersByIds: async () => ({ 'customer-1': { name: 'Customer One' } }),
  updateRecipient: async (requestId, providerId, patch) => {
    recipientUpdates.push({ requestId, providerId, patch });
    Object.assign(recipient, patch);
    return recipient;
  },
  update: async (requestNumber, patch) => {
    requestUpdates.push({ requestNumber, patch });
    Object.assign(row, patch);
    return row;
  },
};

mockModule('../src/models/servicerequest_model', Request);
mockModule('../src/models/workflow_model', {
  notify: async (notification) => { notifications.push(notification); },
});
mockModule('../src/models/provider_model', {});
mockModule('../src/config/supabase', { supabase: {} });
mockModule('../src/config', { paymongo: { secretKey: '' }, baseUrl: 'https://example.invalid' });
mockModule('../src/utils/paymongo', {});
mockModule('../src/utils/storage', { getProviderFileUrl: async () => null, getUserPhotoUrl: async () => null });
mockModule('../src/utils/ai_sentiment', { analyzeSentiment: async () => 'neutral' });
mockModule('../src/controllers/servicerequest_controllers', { providerDistanceTo: async () => () => 1.5 });

const { respondToQuotation } = require('../src/controllers/workflow_controllers');

const invoke = async () => {
  const req = {
    user: { user_id: 'customer-1' },
    params: { requestId: 'SR-0144' },
    body: { approve: true },
  };
  const res = {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; },
  };
  let error;
  await respondToQuotation(req, res, (nextError) => { error = nextError; });
  if (error) throw error;
  return res;
};

test.beforeEach(() => {
  row = {
    request_id: 'request-144', request_number: 144, customer_id: 'customer-1',
    provider_id: null, request_status: 'Pending',
  };
  recipient = { request_id: 'request-144', provider_id: 'provider-1', status: 'quoted' };
  recipientUpdates = [];
  requestUpdates = [];
  notifications = [];
});

test('quotation approval keeps the existing booking workflow', async () => {
  const res = await invoke();

  assert.equal(res.body.ok, true);
  assert.equal(res.body.approved, true);
  assert.equal(recipient.status, 'accepted');
  assert.equal(row.request_status, 'Approved');
  assert.equal(row.provider_id, 'provider-1');
  assert.equal(recipientUpdates.length, 1);
  assert.equal(requestUpdates.length, 1);
  assert.equal(notifications.length, 1);
});

test('repeated approval succeeds without updating or notifying twice', async () => {
  await invoke();
  const retry = await invoke();

  assert.deepEqual(retry.body, { ok: true, approved: true, alreadyApproved: true });
  assert.equal(recipientUpdates.length, 1);
  assert.equal(requestUpdates.length, 1);
  assert.equal(notifications.length, 1);
});

test('a request without a quoted or accepted provider is still rejected', async () => {
  recipient.status = 'sent';

  await assert.rejects(invoke(), {
    status: 409,
    message: 'There is no open quotation for this request',
  });
  assert.equal(recipientUpdates.length, 0);
  assert.equal(requestUpdates.length, 0);
  assert.equal(notifications.length, 0);
});
