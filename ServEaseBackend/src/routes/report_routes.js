const router = require('express').Router();
const multer = require('multer');
const { authenticate } = require('../middleware/auth');
const reports = require('../controllers/report_controllers');
const ApiError = require('../utils/api_error');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024, files: 6 },
  fileFilter: (req, file, cb) => {
    const isImage = ['image', 'images'].includes(file.fieldname) && file.mimetype.startsWith('image/');
    const isVideo = file.fieldname === 'video' && file.mimetype.startsWith('video/');
    if (!isImage && !isVideo) {
      const error = new Error('Attach images in image/images and a video in video.');
      error.status = 400;
      return cb(error);
    }
    cb(null, true);
  },
});

const uploadMedia = (req, res, next) =>
  upload.fields([
    { name: 'image', maxCount: 1 }, // legacy web form
    { name: 'images', maxCount: 4 },
    { name: 'video', maxCount: 1 },
  ])(req, res, (error) => {
    if (error) {
      error.status = error.status || 400;
      if (error.code === 'LIMIT_FILE_SIZE') error.message = 'Videos must be 50 MB or smaller.';
      if (['LIMIT_FILE_COUNT', 'LIMIT_UNEXPECTED_FILE'].includes(error.code)) {
        error.message = 'You can attach up to 4 images and 1 video.';
      }
      return next(error);
    }
    const files = Object.values(req.files || {}).flat();
    if (files.some((file) => file.mimetype.startsWith('image/') && file.size > 5 * 1024 * 1024)) {
      return next(new ApiError(400, 'Each image must be 5 MB or smaller.'));
    }
    if (files.filter((file) => file.mimetype.startsWith('image/')).length > 4) {
      return next(new ApiError(400, 'You can attach up to 4 images.'));
    }
    next();
  });

router.post('/', authenticate, uploadMedia, reports.submitReport);

module.exports = router;
