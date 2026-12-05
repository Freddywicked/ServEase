const router = require('express').Router();
const multer = require('multer');
const providers = require('../controllers/provider_controllers');
const { authenticate } = require('../middleware/auth');
const asyncHandler = require('../utils/async_handler');
const ApiError = require('../utils/api_error');
const Provider = require('../models/provider_model');
const { parseRadiusKm } = require('../utils/radius');

const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5 MB per image, same as the form

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE, files: 7 },
  fileFilter: (req, file, cb) => {
    if (!file.mimetype.startsWith('image/')) {
      const error = new Error('Only image files are allowed.');
      error.status = 400;
      return cb(error);
    }
    return cb(null, true);
  },
});

// Runs multer, and turns its errors into clean 400 responses.
const uploadFields = (req, res, next) =>
  upload.fields([
    { name: 'validId', maxCount: 1 },
    { name: 'selfie', maxCount: 1 },
    { name: 'supportingDocs', maxCount: 5 },
  ])(req, res, (err) => {
    if (!err) return next();
    err.status = err.status || 400;
    if (err.code === 'LIMIT_FILE_SIZE') err.message = 'Each image must be 5 MB or smaller.';
    return next(err);
  });

// Single profile photo, field "photo" — same size/type rules and error handling as uploadFields.
const uploadPhoto = (req, res, next) =>
  upload.single('photo')(req, res, (err) => {
    if (!err) return next();
    err.status = err.status || 400;
    if (err.code === 'LIMIT_FILE_SIZE') err.message = 'The photo must be 5 MB or smaller.';
    return next(err);
  });

router.get('/me', authenticate, providers.me);
router.post('/apply', authenticate, uploadFields, providers.apply);

router.get('/me/reviews/summary', authenticate, providers.getMyReviewSummary);
router.get('/me/reviews', authenticate, providers.getMyReviews);

// GET /api/providers/me/profile
// Everything the mobile Profile screen (ServiceProviderProfile.js) shows. Only fields that are
// safe to show are sent. The verification documents (valid ID, selfie, supporting docs)
// are never included.
router.get('/me/profile', authenticate, providers.getMyProfile);

// PATCH /api/providers/me/profile — body: any of { email, address, availabilityDays,
// availabilityHours, companyName, companyAddress }. Returns the updated profile.
router.patch('/me/profile', authenticate, providers.updateMyProfile);

// POST /api/providers/me/photo — multipart, field "photo" -> { photoUrl }
router.post('/me/photo', authenticate, uploadPhoto, providers.uploadMyPhoto);

// PATCH /api/providers/me  body: { homeServiceRadiusKm: 5-100 }
// The provider changes how far they will travel for home service. Only providers who
// offered home service in their application have a range to edit.
router.patch(
  '/me',
  authenticate,
  asyncHandler(async (req, res) => {
    const profile = await Provider.findProfile(req.user.user_id);
    if (!profile) throw new ApiError(403, 'Provider account required');
    if (!profile.offers_home_services) throw new ApiError(400, 'You do not offer home service');
    if (req.body.homeServiceRadiusKm === undefined) throw new ApiError(400, 'homeServiceRadiusKm is required');
    const km = parseRadiusKm(req.body.homeServiceRadiusKm);
    await Provider.updateHomeServiceRadius(req.user.user_id, km);
    res.json({ homeServiceRadiusKm: km });
  })
);

// "Manage Calendar" on the provider dashboards (mobile + web): which date/slot
// pairs the provider marked unavailable. Serves both payload shapes.
const workflow = require('../controllers/workflow_controllers');
router.get('/availability', authenticate, workflow.getAvailability);
router.put('/availability', authenticate, workflow.setAvailability);

// Incoming service requests for the logged-in provider: /api/providers/requests/...
router.use('/requests', require('./servicerequest_routes').provider);

module.exports = router;