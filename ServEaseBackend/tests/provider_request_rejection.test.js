const test = require('node:test');
const assert = require('node:assert/strict');

const mockModule = (request, exports) => {
  const filename = require.resolve(request);
  require.cache[filename] = { id: filename, filename, loaded: true, exports };
};

let row;
let recipient;
let requestUpdates;
let notifications;

const Request = {
  formatRequestId: (number) => `SR-${String(number).padStart(4, '0')}`,
  parseRequestId: (value) => (/^SR-0144$/i.test(String(value)) ? 144 : null),
  findByRequestNo: async () => row,
  findRecipient: async () => recipient,
  listForCustomer: async () => [row],
  listRecipients: async () => [recipient],
  listQuotations: async () => [],
  findUsersByIds: async () => ({
    'customer-1': { name: 'Customer One' },
    'provider-1': { name: 'Provider One' },
  }),
  updateRecipient: async (requestId, providerId, patch) => {
    Object.assign(recipient, patch);
    return recipient;
  },
  update: async (requestNumber, patch) => {
    requestUpdates.push({ requestNumber, patch });
    Object.assign(row, patch);
    return row;
  },
};

const Workflow = {
  listScheduleProposals: async () => [],
  listPaymentRequests: async () => [],
  listProgressUpdates: async () => [],
  listPayments: async () => [],
  notify: async (notification) => {
    notifications.push(notification);
  },
};

mockModule('../src/models/servicerequest_model', Request);
mockModule('../src/models/workflow_model', Workflow);
mockModule('../src/models/provider_model', { findProfile: async () => null });
mockModule('../src/config/supabase', { supabase: {} });
mockModule('../src/config', { paymongo: { secretKey: '', baseUrl: 'https://example.invalid' } });
mockModule('../src/utils/paymongo', {});
mockModule('../src/utils/storage', {
  getProviderFileUrl: async () => null,
  getUserPhotoUrl: async () => null,
});
mockModule('../src/utils/ai_sentiment', { analyzeSentiment: async () => 'neutral' });
mockModule('../src/utils/ai_diagnosis', { diagnose: async () => ({}) });

const { rejectRequest } = require('../src/controllers/servicerequest_controllers');
const { getTracking } = require('../src/controllers/workflow_controllers');

const invoke = async (handler, req) => {
  const res = {
    json(payload) {
      this.body = payload;
      return this;
    },
  };
  let forwardedError;
  await handler({ query: {}, body: {}, ...req }, res, (error) => {
    forwardedError = error;
  });
  if (forwardedError) throw forwardedError;
  return res;
};

const customerTracking = async () =>
  (await invoke(getTracking, { user: { user_id: 'customer-1' } })).body;

test.beforeEach(() => {
  row = {
    request_id: 'request-144',
    request_number: 144,
    customer_id: 'customer-1',
    provider_id: null,
    request_status: 'Pending',
    service_location_type: 'shop',
    category: 'Home Repair',
    description: 'The engine is making a loud tapping noise.',
    ai_diagnosis: null,
  };
  recipient = {
    request_id: 'request-144',
    provider_id: 'provider-1',
    status: 'sent',
    declined_reason: null,
  };
  requestUpdates = [];
  notifications = [];
});

test('web provider rejection moves the customer request from Pending to Closed', async () => {
  const before = await customerTracking();
  assert.equal(before.sent.length, 1);
  assert.equal(before.declined.length, 0);

  const response = await invoke(rejectRequest, {
    user: { user_id: 'provider-1' },
    params: { requestId: 'SR-0144' },
    body: { reason: 'I am unavailable on the requested date.' },
  });

  assert.deepEqual(response.body, { ok: true });
  assert.equal(recipient.status, 'declined');
  assert.equal(row.request_status, 'Declined');
  assert.deepEqual(requestUpdates, [
    { requestNumber: 144, patch: { request_status: 'Declined' } },
  ]);
  assert.equal(notifications.length, 1);

  const after = await customerTracking();
  assert.equal(after.sent.length, 0);
  assert.equal(after.declined.length, 1);
  assert.deepEqual(after.declined[0], {
    requestId: 'SR-0144',
    requestNumber: 'SR-0144',
    providerId: 'provider-1',
    providerName: 'Provider One',
    serviceLocationType: 'shop',
    category: 'Home Repair',
    serviceCategory: 'Home Repair',
    description: 'The engine is making a loud tapping noise.',
    id: 'SR-0144-declined',
    cardType: 'declined',
    statusLabel: 'Declined',
    closedBy: 'provider',
    closedAction: 'declined',
    reason: 'I am unavailable on the requested date.',
  });
});
