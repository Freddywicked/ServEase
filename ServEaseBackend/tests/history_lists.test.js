const test = require('node:test');
const assert = require('node:assert/strict');

// Verify the new web list DTOs without changing the response consumed by mobile.
const mockModule = (request, exports) => {
  const filename = require.resolve(request);
  require.cache[filename] = { id: filename, filename, loaded: true, exports };
};

const completedRow = {
  request_id: 'request-1',
  request_number: 1,
  customer_id: 'customer-1',
  provider_id: 'provider-1',
  request_status: 'Completed',
  service_location_type: 'shop',
  category: 'Home Repair',
  ai_diagnosis: { probableCause: 'Leaking pipe' },
  created_at: '2026-11-17T08:00:00Z',
  updated_at: '2026-11-17T12:00:00Z',
};
const activeRow = {
  ...completedRow,
  request_id: 'request-2',
  request_number: 2,
  request_status: 'In Progress',
  created_at: '2026-11-18T08:00:00Z',
};
const accepted = { request_id: 'request-1', provider_id: 'provider-1', status: 'accepted' };
const quote = {
  request_id: 'request-1',
  provider_id: 'provider-1',
  labor_cost: 750,
  parts_cost: 750,
  service_fee: 75,
};

let customerRows;
let providerInvolved;
let payments;

const Request = {
  formatRequestId: (number) => `SR-${String(number).padStart(4, '0')}`,
  listForCustomer: async () => customerRows,
  listRecipients: async (requestId) => [accepted].filter((r) => r.request_id === requestId),
  findUsersByIds: async () => ({
    'customer-1': { name: 'Customer One' },
    'provider-1': { name: 'Provider One' },
  }),
  listRecipientsForProvider: async () => providerInvolved,
  findByIds: async (ids) => [completedRow].filter((row) => ids.includes(row.request_id)),
  listQuotationsForProvider: async () => [quote],
};
const Workflow = {
  listPayments: async (requestIds) => payments.filter((p) => requestIds.includes(p.request_id)),
  listProgressUpdates: async () => [],
  listPaymentRequests: async () => [],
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

const { getCustomerHistory, getProviderHistory } = require('../src/controllers/workflow_controllers');

const invoke = async (handler, userId, query = {}) => {
  const res = {
    json(payload) {
      this.body = payload;
      return this;
    },
  };
  let forwardedError;
  await handler({ user: { user_id: userId }, query }, res, (error) => {
    forwardedError = error;
  });
  if (forwardedError) throw forwardedError;
  return res.body;
};

test.beforeEach(() => {
  customerRows = [activeRow, completedRow];
  providerInvolved = [accepted];
  payments = [
    {
      payment_id: 'initial',
      request_id: 'request-1',
      amount: 315,
      stage: 'initial',
      status: 'paid',
      created_at: '2026-11-17T09:00:00Z',
    },
    {
      payment_id: 'final',
      request_id: 'request-1',
      amount: 1260,
      stage: 'final',
      status: 'paid',
      created_at: '2026-11-17T11:00:00Z',
    },
    {
      payment_id: 'pending',
      request_id: 'request-1',
      amount: 500,
      stage: 'additional',
      status: 'pending',
      created_at: '2026-11-17T10:00:00Z',
    },
  ];
});

test('customer request history returns one closed-request row with only paid amounts', async () => {
  const body = await invoke(getCustomerHistory, 'customer-1', { type: 'requests' });

  assert.equal(body.items.length, 1);
  assert.deepEqual(body.items[0], {
    id: 'SR-0001',
    requestNumber: 'SR-0001',
    type: 'request',
    title: 'Leaking pipe',
    providerName: 'Provider One',
    date: '2026-11-17T08:00:00Z',
    status: 'Completed',
    amount: 1575,
  });
});

test('customer legacy history still returns separate repairs and transactions', async () => {
  const body = await invoke(getCustomerHistory, 'customer-1', { type: 'all' });

  assert.deepEqual(body.items.map((item) => item.type), ['transaction', 'transaction', 'repair']);
  assert.equal(body.items.filter((item) => item.type === 'transaction').length, 2);
  assert.equal(body.items.some((item) => item.id === 'pending'), false);
});

test('provider web items and mobile history expose the same finished request', async () => {
  const body = await invoke(getProviderHistory, 'provider-1');

  assert.equal(body.items.length, 1);
  assert.equal(body.history.length, 1);
  assert.equal(body.items[0].requestNumber, body.history[0].requestNumber);
  assert.equal(body.items[0].title, 'Home Repair');
  assert.equal(body.items[0].customerName, 'Customer One');
  assert.equal(body.items[0].status, 'Completed');
  assert.equal(body.items[0].amount, 1500);
  assert.equal(body.history[0].netEarnings, 1500);
});

test('provider history keeps completed but unpaid work out of both lists', async () => {
  payments = payments.filter((payment) => payment.stage === 'initial');

  const body = await invoke(getProviderHistory, 'provider-1');

  assert.deepEqual(body.items, []);
  assert.deepEqual(body.history, []);
});
