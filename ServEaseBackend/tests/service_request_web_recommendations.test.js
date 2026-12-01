const test = require('node:test');
const assert = require('node:assert/strict');

// Exercise the web and mobile recommendation controllers against the same data,
// without a database, geocoding service, or network.
const mockModule = (request, exports) => {
  const filename = require.resolve(request);
  require.cache[filename] = { id: filename, filename, loaded: true, exports };
};

let providers;
let updates;
let engagements;
const draft = {
  request_id: 'request-1',
  request_number: 7,
  customer_id: 'customer-1',
  category: 'IT-Related Devices',
  date: '2026-12-01',
  time: '12:00:00',
  latitude: 14.5995,
  longitude: 120.9842,
  service_location_type: 'shop',
  search_radius_km: 15,
  request_status: 'New',
};

const Request = {
  parseRequestId: (value) => {
    const match = /^SR-(\d+)$/i.exec(String(value || ''));
    return match ? Number(match[1]) : null;
  },
  findByRequestNo: async () => ({ ...draft }),
  update: async (requestNumber, patch) => {
    updates.push({ requestNumber, patch });
    return { ...draft, ...patch };
  },
  listVerifiedProviders: async () => providers,
  findUsersByIds: async (ids) =>
    Object.fromEntries(ids.map((id) => [id, { name: `Provider ${id}`, address: '' }])),
  listRatingsForProviders: async () => ({}),
  listActiveEngagementsOnDate: async () => engagements,
};

mockModule('../src/models/servicerequest_model', Request);
mockModule('../src/models/provider_model', {});
mockModule('../src/models/workflow_model', { listUnavailableSlotsFor: async () => [] });
mockModule('../src/config', { googleMaps: { apiKey: '' } });
mockModule('../src/utils/storage', { getProviderFileUrl: async () => null });
mockModule('../src/utils/ai_diagnosis', { diagnose: async () => null });

const { recommendedProviders, recommendedForDraft } = require('../src/controllers/servicerequest_controllers');

const invoke = async (handler, request) => {
  const res = {
    json(payload) {
      this.body = payload;
      return this;
    },
  };
  let forwardedError;
  await handler(request, res, (error) => {
    forwardedError = error;
  });
  if (forwardedError) throw forwardedError;
  return res.body;
};

const webRequest = (query = {}) => ({
  user: { user_id: 'customer-1' },
  params: { requestId: 'SR-0007' },
  query,
});

const mobileRequest = {
  user: { user_id: 'customer-1' },
  query: {
    category: 'it-related-devices',
    latitude: '14.5995',
    longitude: '120.9842',
    preferredDate: '2026-12-01',
    preferredTime: '12:00',
    serviceLocationType: 'shop',
    radiusKm: '50',
  },
};

test.beforeEach(() => {
  updates = [];
  engagements = [];
  providers = [{
    user_id: 'it-provider',
    specializations: ['IT-Related Device Repair'],
    company_name: 'IT Provider',
    company_address: '',
    years_of_experience: 5,
    availability: null,
    offers_home_service: true,
    home_service_radius_km: 20,
    profile_photo: null,
  }];
});

test('web radius override is applied and persisted on the existing draft', async () => {
  const body = await invoke(recommendedProviders, webRequest({ radiusKm: '50' }));

  assert.equal(body.radiusKm, 50);
  assert.deepEqual(body.providers.map((provider) => provider.id), ['it-provider']);
  assert.deepEqual(updates, [{ requestNumber: 7, patch: { search_radius_km: 50 } }]);
});

test('web recommendations retain the saved radius when no override is supplied', async () => {
  const body = await invoke(recommendedProviders, webRequest());

  assert.equal(body.radiusKm, 15);
  assert.deepEqual(updates, []);
});

test('web and mobile return the same provider when distance cannot be measured', async () => {
  const web = await invoke(recommendedProviders, webRequest({ radiusKm: '50' }));
  const mobile = await invoke(recommendedForDraft, mobileRequest);

  assert.equal(web.providers[0].distanceKm, null);
  assert.equal(mobile.providers[0].distanceKm, null);
  assert.deepEqual(
    web.providers.map((provider) => provider.id),
    mobile.providers.map((provider) => provider.id)
  );
});

test('web and mobile ignore a different engagement stored as Postgres TIME', async () => {
  engagements = [{ provider_id: 'it-provider', time: '13:00:00' }];

  const web = await invoke(recommendedProviders, webRequest({ radiusKm: '50' }));
  const mobile = await invoke(recommendedForDraft, mobileRequest);

  assert.deepEqual(web.providers.map((provider) => provider.id), ['it-provider']);
  assert.deepEqual(mobile.providers.map((provider) => provider.id), ['it-provider']);
});

test('web and mobile exclude a matching engagement stored as Postgres TIME', async () => {
  engagements = [{ provider_id: 'it-provider', time: '12:00:00' }];

  const web = await invoke(recommendedProviders, webRequest({ radiusKm: '50' }));
  const mobile = await invoke(recommendedForDraft, mobileRequest);

  assert.deepEqual(web.providers, []);
  assert.deepEqual(mobile.providers, []);
});
