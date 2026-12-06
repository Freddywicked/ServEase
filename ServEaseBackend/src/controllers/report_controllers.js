const ApiError = require('../utils/api_error');
const asyncHandler = require('../utils/async_handler');
const Report = require('../models/report_model');
const Workflow = require('../models/workflow_model');
const User = require('../models/user_model');
const Provider = require('../models/provider_model');
const { uploadReportAttachment, getReportAttachmentUrl } = require('../utils/storage');

const normalizeType = (value) => {
  const type = String(value || '').trim().toLowerCase();
  if (['system', 'system_error'].includes(type)) return 'system_error';
  if (['user', 'user_report'].includes(type)) return 'user_report';
  throw new ApiError(400, 'Report type must be system_error or user_report');
};

const normalizeReporterRole = (value) => {
  const role = String(value || 'customer').trim().toLowerCase();
  if (role === 'customer') return role;
  if (['service_provider', 'serviceprovider', 'provider'].includes(role)) return 'service_provider';
  throw new ApiError(400, 'Reporter role must be customer or service_provider');
};

const requiredText = (value, label, maxLength) => {
  const text = String(value || '').trim();
  if (!text) throw new ApiError(400, `${label} is required`);
  if (text.length > maxLength) throw new ApiError(400, `${label} must be ${maxLength} characters or fewer`);
  return text;
};

const optionalId = (value) => {
  const id = String(value || '').trim();
  return id || null;
};

const reportCode = (row) =>
  `${row.report_type === 'system_error' ? 'B' : 'R'}-${String(row.report_number || 0).padStart(4, '0')}`;

const publicReport = (row) => ({
  id: row.report_id,
  report_code: reportCode(row),
  type: row.report_type,
  status: row.status,
  created_at: row.created_at,
});

const adminReport = (row, attachments = []) => ({
  id: row.report_id,
  report_code: reportCode(row),
  report_type: row.report_type,
  type: row.report_type,
  status: row.status,
  reporter: row.reporter
    ? { ...row.reporter, role: row.reporter_role }
    : { name: 'Deleted user', role: row.reporter_role },
  reporter_role: row.reporter_role,
  reported_user: row.reported_user || (row.reported_user_name ? { name: row.reported_user_name, role: null } : null),
  reported_user_name: row.reported_user_name,
  service_request_id: row.service_request_id,
  subject: row.subject,
  details: row.details,
  admin_note: row.admin_note || '',
  reviewed_at: row.reviewed_at,
  created_at: row.created_at,
  updated_at: row.updated_at,
  attachments,
});

const signedAttachments = async (row) => {
  const stored = Array.isArray(row.attachments) ? row.attachments : [];
  return Promise.all(
    stored.map(async (item) => ({
      url: await getReportAttachmentUrl(item.path),
      media_type: item.media_type || 'image',
      name: item.original_name || 'Attachment',
    }))
  ).then((items) => items.filter((item) => item.url));
};

// POST /api/reports — shared by mobile and web customer/provider profiles.
const submitReport = asyncHandler(async (req, res) => {
  const body = req.body || {};
  const reportType = normalizeType(body.type || body.report_type);
  const reporterRole = normalizeReporterRole(body.reporter_role || body.reportedFrom || req.user.active_mode);
  const subject = requiredText(body.subject, 'Subject', 150);
  const details = requiredText(body.details || body.description, 'Details', 2000);
  const reportedUserName = String(
    body.reported_user_name || body.reportedUsername || body.reportedUserName || ''
  ).trim().replace(/^@/, '');

  if (reportType === 'user_report' && !reportedUserName && !optionalId(body.reported_user_id || body.reportedUserId)) {
    throw new ApiError(400, 'Enter the username of the user being reported');
  }
  if (reportedUserName.length > 100) throw new ApiError(400, 'Reported username must be 100 characters or fewer');
  if (reporterRole === 'service_provider' && !(await Provider.findByUserId(req.user.user_id))) {
    throw new ApiError(403, 'Provider account required to submit a provider-side report');
  }

  let reportedUser = null;
  const reportedUserId = optionalId(body.reported_user_id || body.reportedUserId);
  if (reportedUserId) {
    reportedUser = await User.findById(reportedUserId);
    if (!reportedUser) throw new ApiError(400, 'The reported user no longer exists');
  } else if (reportType === 'user_report' && reportedUserName) {
    reportedUser = await User.findByUsername(
      reportedUserName.toLowerCase(),
      'user_id, name, username, role, active_mode'
    );
  }
  if (reportedUser?.user_id === req.user.user_id) throw new ApiError(400, 'You cannot report your own account');

  const files = Object.values(req.files || {}).flat();
  const attachments = await Promise.all(
    files.map(async (file) => ({
      path: await uploadReportAttachment(req.user.user_id, file),
      media_type: file.mimetype.startsWith('video/') ? 'video' : 'image',
      original_name: file.originalname,
    }))
  );

  const row = await Report.create({
    report_type: reportType,
    reporter_id: req.user.user_id,
    reporter_role: reporterRole,
    reported_user_id: reportedUser?.user_id || null,
    reported_user_name: reportedUser?.name || reportedUserName || null,
    service_request_id: optionalId(body.service_request_id || body.serviceRequestId),
    subject,
    details,
    attachments,
  });
  res.status(201).json({ message: 'Report submitted', report: publicReport(row) });
});


const positiveInteger = (value, fallback, maximum = Number.MAX_SAFE_INTEGER) => {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed < 1) return fallback;
  return Math.min(parsed, maximum);
};

// GET /api/admin/reports?tab=all|user|system|resolved&search=&page=&pageSize=
const getAdminReports = asyncHandler(async (req, res) => {
  const tab = String(req.query.tab || 'all');
  if (!['all', 'user', 'system', 'resolved'].includes(tab)) throw new ApiError(400, 'Unknown report tab');
  const page = positiveInteger(req.query.page, 1);
  const pageSize = positiveInteger(req.query.pageSize, 5, 50);
  const { rows, total } = await Report.listForAdmin({
    tab,
    search: String(req.query.search || '').trim(),
    page,
    pageSize,
  });
  res.json({ reports: rows.map((row) => adminReport(row)), total, page, pageSize });
});

// GET /api/admin/reports/:id — fresh signed URLs for private report media.
const getAdminReport = asyncHandler(async (req, res) => {
  const row = await Report.findById(req.params.id);
  if (!row) throw new ApiError(404, 'Report not found');
  res.json({ report: adminReport(row, await signedAttachments(row)) });
});

// PATCH /api/admin/reports/:id/status { status: resolved|dismissed, admin_note }
const updateAdminReportStatus = asyncHandler(async (req, res) => {
  const status = String(req.body?.status || '').toLowerCase();
  if (!['resolved', 'dismissed'].includes(status)) {
    throw new ApiError(400, 'Status must be resolved or dismissed');
  }
  const adminNote = String(req.body?.admin_note ?? req.body?.adminNote ?? '').trim();
  if (adminNote.length > 2000) throw new ApiError(400, 'Admin note must be 2000 characters or fewer');

  const row = await Report.updateStatus(req.params.id, {
    status,
    adminNote,
    reviewedBy: req.user.user_id,
  });
  if (!row) {
    const existing = await Report.findById(req.params.id);
    if (!existing) throw new ApiError(404, 'Report not found');
    throw new ApiError(409, 'This report has already been reviewed');
  }
  const audience = row.reporter_role === 'service_provider' ? 'provider' : 'customer';
  const notification = await Workflow.notify({
    userId: row.reporter_id,
    type: `report_${status}`,
    message: status === 'resolved'
      ? `Your report ${reportCode(row)} has been resolved.`
      : `Your report ${reportCode(row)} has been reviewed and dismissed.`,
    audience,
  });
  res.json({
    message: `Report marked as ${status}`,
    notificationSent: Boolean(notification),
    report: adminReport(row, await signedAttachments(row)),
  });
});

module.exports = { submitReport, getAdminReports, getAdminReport, updateAdminReportStatus };
