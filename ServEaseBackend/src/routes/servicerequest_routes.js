// src/routes/servicerequest_routes.js
// Exports two routers that match the functions in the web app's api/client.js.
const express = require('express');
const multer = require('multer');
const controller = require('../controllers/servicerequest_controllers');
const Provider = require('../models/provider_model');
const asyncHandler = require('../utils/async_handler');
const ApiError = require('../utils/api_error');
const { authenticate } = require('../middleware/auth');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 }, // legacy single-photo endpoint
  fileFilter: (req, file, cb) => {
    if (!file.mimetype.startsWith('image/')) {
      const error = new Error('Only image files are allowed.');
      error.status = 400;
      return cb(error);
    }
    return cb(null, true);
  },
});

// Request creation accepts the old `photo` field as well as the web app's `photos` / `video`.
// Multer's global size limit allows videos; the per-image 5 MB rule is checked below.
const uploadMedia = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024, files: 6 },
  fileFilter: (req, file, cb) => {
    const isPhoto = ['photo', 'photos'].includes(file.fieldname) && file.mimetype.startsWith('image/');
    const isVideo = file.fieldname === 'video' && file.mimetype.startsWith('video/');
    if (!isPhoto && !isVideo) {
      const error = new Error('Attach images in photo/photos and a video in video.');
      error.status = 400;
      return cb(error);
    }
    return cb(null, true);
  },
});

const runMediaUpload = (middleware) => (req, res, next) =>
  middleware(req, res, (err) => {
    if (err) {
      err.status = err.status || 400;
      if (err.code === 'LIMIT_FILE_SIZE') err.message = 'Videos must be 50 MB or smaller.';
      return next(err);
    }
    const files = req.files ? Object.values(req.files).flat() : req.file ? [req.file] : [];
    if (files.some((file) => file.mimetype.startsWith('image/') && file.size > 5 * 1024 * 1024)) {
      return next(new ApiError(400, 'Each photo must be 5 MB or smaller.'));
    }
    return next();
  });

// Runs multer and turns its errors into clean 400 responses.
const uploadPhoto = (req, res, next) =>
  upload.single('photo')(req, res, (err) => {
    if (!err) return next();
    err.status = err.status || 400;
    if (err.code === 'LIMIT_FILE_SIZE') err.message = 'The photo must be 5 MB or smaller.';
    return next(err);
  });

const uploadRequestMedia = runMediaUpload(
  uploadMedia.fields([
    { name: 'photo', maxCount: 1 },
    { name: 'photos', maxCount: 4 },
    { name: 'video', maxCount: 1 },
  ])
);
const uploadVideo = runMediaUpload(uploadMedia.single('video'));

// Provider endpoints are only for users who have a service provider profile.
const requireProvider = asyncHandler(async (req, res, next) => {
  const provider = await Provider.findByUserId(req.user.user_id);
  if (!provider) throw new ApiError(403, 'Only service providers can do this');
  next();
});

// The workflow endpoints (tracking, quotation answers, payments, ratings) live in
// workflow_controllers.js and use the tables from migrations/002_core_workflow_tables.sql.
const workflow = require('../controllers/workflow_controllers');

// ----- customer: mounted at /api/service-requests -----
const customer = express.Router();
customer.post('/', authenticate, uploadRequestMedia, controller.create);
customer.get('/', authenticate, controller.listMine);
// Static paths must come before '/:requestId' — 'active'/'tracking' would
// otherwise be parsed as a request id (and 400 on parseRequestId).
customer.get('/active', authenticate, workflow.getActiveRepair);
customer.get('/tracking', authenticate, workflow.getTracking);
// Customer History screen (web): closed requests + paid payments.
customer.get('/history', authenticate, workflow.getCustomerHistory);
// Web create-request form: categories, location types, time slots, radius range, map start.
customer.get('/options', authenticate, controller.listCreateOptions);
customer.get('/time-slots', authenticate, controller.getAppointmentSlots);
// Mobile create-request flow: the photo and the AI diagnosis happen BEFORE the request
// row exists (it is created on submit), so these take no :requestId.
customer.post('/photos', authenticate, uploadPhoto, controller.uploadPhoto);
customer.post('/videos', authenticate, uploadVideo, controller.uploadVideo);
customer.post('/diagnose', authenticate, controller.diagnoseDraft);
customer.get('/:requestId', authenticate, controller.getOne);
customer.post('/:requestId/ai-diagnosis', authenticate, controller.aiDiagnosis);
customer.post('/:requestId/skip-ai', authenticate, controller.skipAi);
customer.delete('/:requestId/draft', authenticate, controller.cancelDraft);
customer.post('/:requestId/resolve', authenticate, controller.resolve);
customer.get('/:requestId/providers', authenticate, controller.recommendedProviders);
customer.post('/:requestId/submit', authenticate, controller.submit);
// Customer answers to provider-initiated actions (Track screen) + payment/rating.
customer.post('/:requestId/schedule-proposals/:proposalId/accept', authenticate, workflow.answerScheduleProposal('accepted'));
customer.post('/:requestId/schedule-proposals/:proposalId/reject', authenticate, workflow.answerScheduleProposal('rejected'));
customer.post('/:requestId/payment-requests/:paymentRequestId/approve', authenticate, workflow.answerPaymentRequest('approved'));
customer.post('/:requestId/payment-requests/:paymentRequestId/reject', authenticate, workflow.answerPaymentRequest('rejected'));
customer.post('/:requestId/payment-requests/:paymentRequestId/pay-later', authenticate, workflow.deferPaymentRequest);
// Counter-offer on an additional payment (Negotiate modal on the Track screen); the request stays pending.
customer.post('/:requestId/payment-requests/:paymentRequestId/negotiate', authenticate, workflow.negotiatePaymentRequest);
customer.post('/:requestId/quotation/respond', authenticate, workflow.respondToQuotation);
customer.post('/:requestId/payment', authenticate, workflow.payForRequest);
customer.get('/:requestId/payment-status', authenticate, workflow.getPaymentStatus);
// Server-computed amounts per payment stage — the web Payment screen shows these
// instead of trusting values passed through router state.
customer.get('/:requestId/payment-due', authenticate, workflow.getPaymentDue);
customer.post('/:requestId/rating', authenticate, workflow.rateRequest);
// Web "View Repair Details": every step the provider updated, with its notes and photos / videos.
customer.get('/:requestId/repair-details', authenticate, workflow.getRepairDetails);
// Mobile History Details: the whole request (timeline, payments, final-payment receipt, review state).
customer.get('/:requestId/history', authenticate, workflow.getCustomerHistoryDetails);

// ----- service provider: mounted at /api/providers/requests AND /api/provider/service-requests -----
const provider = express.Router();
provider.get('/', authenticate, requireProvider, controller.listIncoming);
provider.get('/:requestId', authenticate, requireProvider, controller.getIncoming);
provider.post('/:requestId/quote', authenticate, requireProvider, controller.sendQuote);
provider.post('/:requestId/reject', authenticate, requireProvider, controller.rejectRequest);
// The mobile app's provider screens call these paths (api/servicerequest_api.js).
provider.post('/:requestId/accept', authenticate, requireProvider, workflow.acceptRequest);
provider.post('/:requestId/decline', authenticate, requireProvider, workflow.declineRequest);
provider.post('/:requestId/quotation', authenticate, requireProvider, workflow.sendQuotation);
provider.post('/:requestId/schedule-proposals', authenticate, requireProvider, workflow.proposeSchedule);
provider.post('/:requestId/payment-requests', authenticate, requireProvider, workflow.requestAdditionalPayment);
provider.post('/:requestId/progress', authenticate, requireProvider, workflow.updateJobProgress);
provider.post('/:requestId/complete', authenticate, requireProvider, workflow.completeJob);

module.exports = { customer, provider };

// Wired up in src/routes/api_routes.js (/api/service-requests -> customer)
// and src/routes/provider_routes.js (/api/providers/requests -> provider).