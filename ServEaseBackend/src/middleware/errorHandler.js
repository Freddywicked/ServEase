const httpError = (status, message, details) => {
  const error = new Error(message);
  error.status = status;
  if (details) error.details = details;
  return error;
};

const send = (res, status, message, details) => {
  const extra = details ? { details } : {};
  res.status(status).json({ message, ...extra, error: { message, ...extra } });
};

// For any route that doesn't exist.
const notFoundHandler = (req, res) => {
  send(res, 404, `Route not found: ${req.method} ${req.originalUrl}`);
};

const errorHandler = (err, req, res, next) => {
  // File upload errors (multer) are the client's fault, not a server crash.
  if (err.name === 'MulterError') {
    err.status = 400;
    if (err.code === 'LIMIT_FILE_SIZE') err.message = 'Each file must be 5 MB or smaller.';
  }
  // Malformed JSON body.
  if (err.type === 'entity.parse.failed') {
    err.status = 400;
    err.message = 'Invalid JSON in request body.';
  }

  const status = err.status || err.statusCode || 500;
  if (status >= 500) console.error(err);

  // ApiError messages
  const isOperationalError = err.name === 'ApiError' || err.expose === true;
  const message =
    status >= 500 && process.env.NODE_ENV === 'production' && !isOperationalError
      ? 'Something went wrong.'
      : err.message || 'Something went wrong.';

  send(res, status, message, err.details);
};

module.exports = { httpError, notFoundHandler, errorHandler };