const ApiError = require('../utils/api_error');
const asyncHandler = require('../utils/async_handler');
const { verifyToken } = require('../utils/jwt');
const User = require('../models/user_model');

const VERIFIED = 'verified';

const authenticate = asyncHandler(async (req, res, next) => {
  const [scheme, token] = (req.headers.authorization || '').split(' ');
  if (scheme !== 'Bearer' || !token) throw new ApiError(401, 'Authentication required');

  let payload;
  try {
    payload = verifyToken(token);
  } catch (err) {
    if (err.name === 'TokenExpiredError') throw new ApiError(401, 'Session expired, please log in again');
    if (err.name === 'JsonWebTokenError') throw new ApiError(401, 'Invalid token');
    throw err; // e.g. JWT_SECRET missing is a server problem, not a 401
  }

  const user = await User.findById(payload.sub);
  if (!user) throw new ApiError(401, 'Account no longer exists');

  req.user = user;
  next();
});

const requireAdmin = (req, res, next) => {
  if (req.user?.role !== 'admin') return next(new ApiError(403, 'Admins only'));
  next();
};

// For routes only verified providers may use (BR-05). Use after `authenticate`.
const requireVerifiedProvider = asyncHandler(async (req, res, next) => {
  const provider = await User.findProvider(req.user.user_id);
  if (!provider) throw new ApiError(403, 'Provider account required');
  if (provider.verification_status !== VERIFIED) {
    throw new ApiError(403, 'Your provider account is still pending verification');
  }
  req.provider = provider;
  next();
});

module.exports = { authenticate, requireAdmin, requireVerifiedProvider };