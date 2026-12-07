const test = require('node:test');
const assert = require('node:assert/strict');

const mockModule = (request, exports) => {
  const filename = require.resolve(request);
  require.cache[filename] = { id: filename, filename, loaded: true, exports };
};

let updates;
let notificationCalls;
let applicationRows;
const supabase = {
  from(table) {
    assert.equal(table, 'service_providers');
    return {
      update(fields) {
        updates.push(fields);
        return this;
      },
      eq(field, value) {
        assert.equal(field, 'user_id');
        assert.equal(value, 'applicant-1');
        return this;
      },
      select: async () => ({ data: applicationRows, error: null }),
    };
  },
};

mockModule('../src/config/supabase', { supabase });
mockModule('../src/utils/storage', { BUCKET: 'provider-documents' });
mockModule('../src/models/workflow_model', {
  notify: async (notification) => {
    notificationCalls.push(notification);
    return { notification_id: `notification-${notificationCalls.length}` };
  },
});

const admin = require('../src/controllers/admin_controllers');

const invoke = async (handler, body = {}) => {
  const res = {
    statusCode: 200,
    json(payload) {
      this.body = payload;
      return this;
    },
  };
  let error;
  await handler({ params: { id: 'applicant-1' }, body }, res, (err) => {
    error = err;
  });
  if (error) throw error;
  return res;
};

test.beforeEach(() => {
  updates = [];
  notificationCalls = [];
  applicationRows = [{ user_id: 'applicant-1', verification_status: 'verified' }];
});

test('approving an application notifies the applicant on the customer dashboard', async () => {
  const res = await invoke(admin.approveApplication);

  assert.deepEqual(updates, [{ verification_status: 'verified', rejection_reason: null }]);
  assert.deepEqual(notificationCalls, [{
    userId: 'applicant-1',
    type: 'application_approved',
    message: 'Your Service Provider application has been approved. You can now switch to your Service Provider account.',
    audience: 'customer',
  }]);
  assert.equal(res.body.provider.verification_status, 'verified');
});

test('declining an application includes the admin reason in the customer notification', async () => {
  applicationRows = [{ user_id: 'applicant-1', verification_status: 'rejected' }];
  const res = await invoke(admin.rejectApplication, { reason: '  The ID photo is unreadable.  ' });

  assert.deepEqual(updates, [{
    verification_status: 'rejected',
    rejection_reason: 'The ID photo is unreadable.',
  }]);
  assert.deepEqual(notificationCalls, [{
    userId: 'applicant-1',
    type: 'application_rejected',
    message: 'Your Service Provider application was declined. Reason: The ID photo is unreadable.',
    audience: 'customer',
  }]);
  assert.equal(res.body.provider.verification_status, 'rejected');
});

test('an invalid rejection does not update the application or send a notification', async () => {
  await assert.rejects(
    invoke(admin.rejectApplication, { reason: '   ' }),
    (error) => error.status === 400
  );
  assert.equal(updates.length, 0);
  assert.equal(notificationCalls.length, 0);
});

test('a missing application returns 404 without sending a notification', async () => {
  applicationRows = [];
  await assert.rejects(
    invoke(admin.approveApplication),
    (error) => error.status === 404
  );
  assert.equal(notificationCalls.length, 0);
});
