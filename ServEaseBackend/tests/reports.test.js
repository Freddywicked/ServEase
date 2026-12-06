const test = require('node:test');
const assert = require('node:assert/strict');

const mockModule = (request, exports) => {
  const filename = require.resolve(request);
  require.cache[filename] = { id: filename, filename, loaded: true, exports };
};

let created;
let listQuery;
let statusUpdate;
let notificationCalls;
let updateReturnsRow = true;
let storedRow;
const Report = {
  create: async (fields) => {
    created = fields;
    return { ...fields, report_id: 'report-1', report_number: 7, created_at: '2026-12-05T10:00:00Z' };
  },
  listForAdmin: async (query) => {
    listQuery = query;
    return { rows: storedRow ? [storedRow] : [], total: storedRow ? 1 : 0 };
  },
  findById: async () => storedRow,
  updateStatus: async (id, update) => {
    statusUpdate = { id, ...update };
    if (!updateReturnsRow) return null;
    return { ...storedRow, ...update, status: update.status, admin_note: update.adminNote };
  },
};
const reportedUser = {
  user_id: 'customer-2',
  name: 'Customer Two',
  username: 'customer2',
  role: 'customer',
  active_mode: 'customer',
};
mockModule('../src/models/report_model', Report);
mockModule('../src/models/workflow_model', {
  notify: async (args) => {
    notificationCalls.push(args);
    return { notification_id: `notification-${notificationCalls.length}` };
  },
});
mockModule('../src/models/user_model', {
  findByUsername: async () => reportedUser,
  findById: async () => reportedUser,
});
mockModule('../src/models/provider_model', { findByUserId: async () => ({ user_id: 'provider-1' }) });
mockModule('../src/utils/storage', {
  uploadReportAttachment: async (userId, file) => `${userId}/${file.originalname}`,
  getReportAttachmentUrl: async (path) => `signed:${path}`,
});
const controller = require('../src/controllers/report_controllers');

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
  created = null;
  listQuery = null;
  statusUpdate = null;
  notificationCalls = [];
  updateReturnsRow = true;
  storedRow = {
    report_id: 'report-1', report_number: 7, report_type: 'user_report',
    reporter_id: 'provider-1', reporter_role: 'service_provider',
    reporter: { name: 'Provider One', role: 'customer' },
    reported_user: reportedUser, reported_user_name: reportedUser.name,
    subject: 'Unsafe conduct', details: 'Details', attachments: [
      { path: 'provider-1/photo.jpg', media_type: 'image', original_name: 'photo.jpg' },
      { path: 'provider-1/video.mp4', media_type: 'video', original_name: 'video.mp4' },
    ],
    status: 'pending', admin_note: '', created_at: '2026-12-05T10:00:00Z',
  };
});

test('provider mobile report resolves the user and stores image/video attachments', async () => {
  const res = await invoke(controller.submitReport, {
    user: { user_id: 'provider-1', active_mode: 'service_provider' },
    body: {
      type: 'user_report', reporter_role: 'service_provider', subject: ' Unsafe conduct ',
      details: ' Details ', reported_user_name: '@Customer2',
    },
    files: {
      images: [{ originalname: 'photo.jpg', mimetype: 'image/jpeg' }],
      video: [{ originalname: 'video.mp4', mimetype: 'video/mp4' }],
    },
  });
  assert.equal(res.statusCode, 201);
  assert.equal(res.body.report.report_code, 'R-0007');
  assert.equal(created.reporter_role, 'service_provider');
  assert.equal(created.reported_user_id, 'customer-2');
  assert.deepEqual(created.attachments.map((item) => item.media_type), ['image', 'video']);
});

test('customer system report reaches the same admin report store', async () => {
  const res = await invoke(controller.submitReport, {
    user: { user_id: 'customer-1', active_mode: 'customer' },
    body: { type: 'system_error', reporter_role: 'customer', subject: 'Crash', details: 'App closes' },
    files: {},
  });
  assert.equal(res.statusCode, 201);
  assert.equal(created.report_type, 'system_error');
  assert.equal(created.reporter_id, 'customer-1');
  assert.equal(created.status, undefined); // database default is pending
});

test('admin list preserves filters and detail returns fresh signed media URLs', async () => {
  const list = await invoke(controller.getAdminReports, {
    query: { tab: 'user', search: 'unsafe', page: '2', pageSize: '5' },
  });
  assert.deepEqual(listQuery, { tab: 'user', search: 'unsafe', page: 2, pageSize: 5 });
  assert.equal(list.body.total, 1);
  assert.equal(list.body.reports[0].report_code, 'R-0007');
  assert.equal(list.body.reports[0].reporter.role, 'service_provider');

  const detail = await invoke(controller.getAdminReport, { params: { id: 'report-1' } });
  assert.deepEqual(detail.body.report.attachments, [
    { url: 'signed:provider-1/photo.jpg', media_type: 'image', name: 'photo.jpg' },
    { url: 'signed:provider-1/video.mp4', media_type: 'video', name: 'video.mp4' },
  ]);
});

test('admin resolution records the note and notifies only the reporting provider role', async () => {
  const res = await invoke(controller.updateAdminReportStatus, {
    user: { user_id: 'admin-1' }, params: { id: 'report-1' },
    body: { status: 'resolved', admin_note: 'Account warned' },
  });
  assert.equal(statusUpdate.reviewedBy, 'admin-1');
  assert.equal(statusUpdate.adminNote, 'Account warned');
  assert.equal(res.body.report.status, 'resolved');
  assert.equal(res.body.notificationSent, true);
  assert.deepEqual(notificationCalls, [{
    userId: 'provider-1',
    type: 'report_resolved',
    message: 'Your report R-0007 has been resolved.',
    audience: 'provider',
  }]);
});

test('dismissal notifies only the customer who submitted the report', async () => {
  storedRow.reporter_id = 'customer-1';
  storedRow.reporter_role = 'customer';
  const res = await invoke(controller.updateAdminReportStatus, {
    user: { user_id: 'admin-1' }, params: { id: 'report-1' },
    body: { status: 'dismissed' },
  });

  assert.equal(res.body.report.status, 'dismissed');
  assert.deepEqual(notificationCalls, [{
    userId: 'customer-1',
    type: 'report_dismissed',
    message: 'Your report R-0007 has been reviewed and dismissed.',
    audience: 'customer',
  }]);
});

test('an already reviewed report does not send a duplicate notification', async () => {
  updateReturnsRow = false;
  storedRow.status = 'resolved';
  await assert.rejects(
    invoke(controller.updateAdminReportStatus, {
      user: { user_id: 'admin-1' }, params: { id: 'report-1' },
      body: { status: 'dismissed' },
    }),
    (error) => error.status === 409
  );
  assert.equal(notificationCalls.length, 0);
});

test('invalid reports are rejected before anything is stored', async () => {
  await assert.rejects(
    invoke(controller.submitReport, {
      user: { user_id: 'customer-1' }, body: { type: 'user_report', subject: 'Missing details' }, files: {},
    }),
    (error) => error.status === 400
  );
  assert.equal(created, null);
});
