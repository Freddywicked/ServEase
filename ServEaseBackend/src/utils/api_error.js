class ApiError extends Error {
  constructor(statusCode, message, details) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.status = statusCode;
    this.details = details; // e.g. per-field validation messages
    Error.captureStackTrace(this, this.constructor);
  }
}

module.exports = ApiError;