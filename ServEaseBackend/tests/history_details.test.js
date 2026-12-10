const test = require('node:test');
const assert = require('node:assert/strict');

// Exercise the real history endpoints with isolated models and no external services.
const mockModule = (request, exports) => {
  const filename = require.resolve(request);
  require.cache[filename] = { id: filename, filename, loaded: true, exports };
};

const row = {
  request_id: 'request-1',
  request_number: 1,
  customer_id: 'customer-1',
  provider_id: 'provider-1',
  request_status: 'Completed',
  category: 'Home Repair',
  description: 'Repair description',
  created_at: '2026-11-17T08:00:00Z',
  updated_at: '2026-11-17T12:00:00Z',
};
const recipient = { request_id: 'request-1', provider_id: 'provider-1', status: 'accepted' };
const quote = {
  request_id: 'request-1',
  provider_id: 'provider-1',
  labor_cost: 750,
  parts_cost: 750,
  service_fee: 75,
};
const paid = [
  { payment_id: 'initial', request_id: 'request-1', amount: 315, stage: 'initial', status: 'paid', created_at: '2026-11-17T09:00:00Z' },
  { payment_id: 'additional', request_id: 'request-1', amount: 100, stage: 'additional', status: 'paid', created_at: '2026-11-17T10:00:00Z' },
  { payment_id: 'final', request_id: 'request-1', amount: 1260, stage: 'final', status: 'paid', created_at: '2026-11-17T11:00:00Z' },
];
const users = {
  'customer-1': { name: 'Customer One', address: 'Customer address' },
  'provider-1': { name: 'Provider One', address: 'Provider address' },
};

mockModule('../src/models/servicerequest_model', {
  formatRequestId: (number) => `SR-${String(number).padStart(4, '0')}`,
  parseRequestId: (value) => (/^SR-0001$/i.test(String(value)) ? 1 : null),
  findByRequestNo: async () => row,
  findRecipient: async () => recipient,
  listRecipients: async () => [recipient],
  listQuotations: async () => [quote],
  listQuotationsForProvider: async () => [quote],
  findUsersByIds: async () => users,
  attachmentsFor: async () => ({ 'request-1': [] }),
  listRatingsForProviders: async () => ({ 'provider-1': null }),
});
mockModule('../src/models/workflow_model', {
  listProgressUpdates: async () => [],
  listPaymentRequests: async () => [],
  listPayments: async () => paid,
  findRatingForRequest: async () => null,
});
mockModule('../src/models/provider_model', { findProfile: async () => null });
mockModule('../src/config/supabase', { supabase: {} });
mockModule('../src/config', { paymongo: { secretKey: '', baseUrl: 'https://example.invalid' } });
mockModule('../src/utils/paymongo', {});
mockModule('../src/utils/storage', {
  getProviderFileUrl: async () => null,
  getUserPhotoUrl: async () => null,
});
mockModule('../src/utils/ai_sentiment', { analyzeSentiment: async () => 'neutral' });
mockModule('../src/controllers/servicerequest_controllers', {
  providerDistanceTo: async () => () => 1.5,
});

const {
  getCustomerHistoryDetails,
  getProviderHistoryDetails,
  getRepairDetails,
} = require('../src/controllers/workflow_controllers');

const invoke = async (handler, userId) => {
  const req = { user: { user_id: userId }, params: { requestId: 'SR-0001' } };
  const res = {
    json(payload) {
      this.body = payload;
      return this;
    },
  };
  let forwardedError;
  await handler(req, res, (error) => {
    forwardedError = error;
  });
  if (forwardedError) throw forwardedError;
  return res.body;
};

const expectedPayments = [
  { id: 'initial', stage: 'initial', label: 'Initial Payment', amount: 300, serviceFee: 15, total: 315, paidAt: '2026-11-17T09:00:00Z' },
  { id: 'additional', stage: 'additional', label: 'Additional Payment', amount: 100, serviceFee: 0, total: 100, paidAt: '2026-11-17T10:00:00Z' },
  { id: 'final', stage: 'final', label: 'Final Payment', amount: 1200, serviceFee: 60, total: 1260, paidAt: '2026-11-17T11:00:00Z' },
];

test('customer history separates repair amounts and fees while retaining gross total paid', async () => {
  const body = await invoke(getCustomerHistoryDetails, 'customer-1');

  assert.deepEqual(body.payments, expectedPayments);
  assert.equal(body.serviceFee, 75);
  assert.equal(body.totalPaid, 1675);
  assert.equal(body.receipt.subtotal, 1200);
  assert.equal(body.receipt.serviceFee, 60);
  assert.equal(body.receipt.total, 1260);
});

test('provider history includes stage amounts and aggregate net earnings', async () => {
  const body = await invoke(getProviderHistoryDetails, 'provider-1');

  assert.deepEqual(body.payments, expectedPayments);
  assert.equal(body.totalPayment, 1675);
  assert.equal(body.serviceFee, 75);
  assert.equal(body.netEarnings, 1600);
});

test('active repair details retain the original customer concern', async () => {
  const body = await invoke(getRepairDetails, 'customer-1');

  assert.equal(body.description, 'Repair description');
  assert.equal(body.requestNumber, 'SR-0001');
});
