const test = require('node:test');
const assert = require('node:assert/strict');

const mockModule = (request, exports) => {
  const filename = require.resolve(request);
  require.cache[filename] = { id: filename, filename, loaded: true, exports };
};

let recipientCalls = 0;
const Request = {
  parseRequestId: (value) => {
    const match = /^SR-(\d+)$/i.exec(String(value || ''));
    return match ? Number(match[1]) : null;
  },
  findByRequestNo: async () => ({
    request_id: 'request-db-1',
    request_number: 7,
    customer_id: 'customer-1',
    request_status: 'New',
    category: 'Phone Device',
    date: '2099-01-01',
    time: '10:00 AM',
  }),
  listActiveEngagementsOnDate: async () => [],
  addRecipients: async () => {
    recipientCalls += 1;
  },
};
const Provider = {
  findByUserId: async (id) => ({ user_id: id, verification_status: 'verified' }),
};
const Workflow = {
  listUnavailableSlotsFor: async () =>
    Array.from({ length: 8 }, (_, index) => ({
      provider_id: 'provider-1',
      slot: `${String(9 + index).padStart(2, '0')}:00`,
    })),
};

mockModule('../src/models/servicerequest_model', Request);
mockModule('../src/models/provider_model', Provider);
mockModule('../src/models/workflow_model', Workflow);
mockModule('../src/config', { googleMaps: { apiKey: '' } });
mockModule('../src/utils/storage', { getProviderFileUrl: async () => null });
mockModule('../src/utils/ai_diagnosis', { diagnose: async () => null });

const { submit } = require('../src/controllers/servicerequest_controllers');

const invokeSubmit = async () => {
  const res = { json() {} };
  let forwardedError;
  await submit(
    {
      user: { user_id: 'customer-1' },
      params: { requestId: 'SR-0007' },
      body: { providerIds: ['provider-1'] },
    },
    res,
    (error) => {
      forwardedError = error;
    }
  );
  if (forwardedError) throw forwardedError;
};

test.beforeEach(() => {
  recipientCalls = 0;
});

test('a direct web submission rejects a provider unavailable for the saved appointment', async () => {
  await assert.rejects(invokeSubmit(), (error) => {
    assert.equal(error.status, 409);
    assert.match(error.message, /unavailable on the selected schedule/);
    return true;
  });
  assert.equal(recipientCalls, 0);
});
