const test = require('node:test');
const assert = require('node:assert/strict');

const mockModule = (request, exports) => {
  const filename = require.resolve(request);
  require.cache[filename] = { id: filename, filename, loaded: true, exports };
};

let notificationQueries;
let deviceRegistrations;
let rows;
const makeNotificationQuery = () => {
  const state = { equality: [], audienceFilter: null, excludedTypes: null };
  const visibleRows = () => rows.filter((row) => {
    const audience = state.audienceFilter?.match(/audience\.eq\.(customer|provider)/)?.[1];
    if (audience && row.audience && row.audience !== audience) return false;
    const excluded = state.excludedTypes?.slice(1, -1).split(',') || [];
    return !excluded.includes(row.type);
  });
  const query = {
    select() { return this; },
    update() { return this; },
    eq(field, value) { state.equality.push([field, value]); return this; },
    not(field, operator, value) {
      assert.equal(field, 'type');
      assert.equal(operator, 'in');
      state.excludedTypes = value;
      return this;
    },
    or(value) { state.audienceFilter = value; return this; },
    order() { return this; },
    is() { return this; },
    limit: async () => ({ data: visibleRows(), error: null }),
    then(resolve, reject) {
      const data = visibleRows();
      return Promise.resolve({ data, count: data.length, error: null }).then(resolve, reject);
    },
  };
  notificationQueries.push(state);
  return query;
};
const supabase = {
  from(table) {
    assert.equal(table, 'notifications');
    return makeNotificationQuery();
  },
};
const Request = {
  findByIds: async () => [],
  formatRequestId: (number) => `SR-${String(number).padStart(4, '0')}`,
};
const Workflow = {
  upsertDeviceToken: async (...args) => deviceRegistrations.push(args),
};

mockModule('../src/config/supabase', { supabase });
mockModule('../src/models/servicerequest_model', Request);
mockModule('../src/models/workflow_model', Workflow);
mockModule('../src/models/provider_model', { findProfile: async () => null });
mockModule('../src/config', { paymongo: { secretKey: '', baseUrl: 'https://example.invalid' } });
mockModule('../src/utils/paymongo', {});
mockModule('../src/utils/storage', {
  getProviderFileUrl: async () => null,
  getUserPhotoUrl: async () => null,
});
mockModule('../src/utils/ai_sentiment', { analyzeSentiment: async () => 'neutral' });

const controller = require('../src/controllers/workflow_controllers');

const invoke = async (handler, req) => {
  const res = {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; },
  };
  let error;
  await handler(req, res, (err) => { error = err; });
  if (error) throw error;
  return res;
};

test.beforeEach(() => {
  notificationQueries = [];
  deviceRegistrations = [];
  rows = [{
    notification_id: 'notification-1',
    type: 'report_resolved',
    message: 'Your report R-0007 has been resolved.',
    audience: 'customer',
    request_id: null,
    read_at: null,
    created_at: '2026-12-06T10:00:00Z',
  }];
});

test('notification lists preserve the user scope and add the explicit role scope', async () => {
  const res = await invoke(controller.listNotifications, {
    user: { user_id: 'dual-role-user' },
    query: { audience: 'customer', limit: '10' },
  });

  assert.deepEqual(notificationQueries[0].equality, [['user_id', 'dual-role-user']]);
  assert.equal(notificationQueries[0].audienceFilter, 'audience.is.null,audience.eq.customer');
  assert.match(notificationQueries[0].excludedTypes, /payment_received/);
  assert.equal(res.body.notifications[0].audience, 'customer');
});

test('provider unread counts exclude the customer report audience', async () => {
  const res = await invoke(controller.getUnreadNotificationCount, {
    user: { user_id: 'dual-role-user' },
    query: { audience: 'provider' },
  });

  assert.equal(notificationQueries[0].audienceFilter, 'audience.is.null,audience.eq.provider');
  assert.match(notificationQueries[0].excludedTypes, /request_accepted/);
  assert.equal(res.body.count, 0);
});

test('device registration stores the current role for dual-role push targeting', async () => {
  const res = await invoke(controller.registerDevice, {
    user: { user_id: 'dual-role-user', active_mode: 'service_provider' },
    body: { fcmToken: 'fcm-1', platform: 'android' },
  });

  assert.deepEqual(deviceRegistrations, [['dual-role-user', 'fcm-1', 'android', 'provider']]);
  assert.equal(res.body.audience, 'provider');
});
