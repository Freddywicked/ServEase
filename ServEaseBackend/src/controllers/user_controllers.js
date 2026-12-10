const ApiError = require('../utils/api_error');
const asyncHandler = require('../utils/async_handler');
const User = require('../models/user_model');
const { parseRadiusKm } = require('../utils/radius');
const { EMAIL_RE } = require('../utils/validators');
const { uploadUserPhoto, getUserPhotoUrl } = require('../utils/storage');

const MODES = ['customer', 'service_provider'];

const VERIFIED = 'verified';
const updateMe = asyncHandler(async (req, res) => {
  const { name, email, address, activeMode, prefersHomeService, searchRadiusKm } = req.body || {};
  const hasProfile = name !== undefined || email !== undefined || address !== undefined;
  const hasMode = activeMode !== undefined;
  const hasPreferences = prefersHomeService !== undefined || searchRadiusKm !== undefined;

  if (!hasProfile && !hasMode && !hasPreferences) {
    throw new ApiError(400, 'Send name, email, address, activeMode, prefersHomeService and/or searchRadiusKm');
  }


  const profile = {};
  if (name !== undefined) {
    const trimmed = String(name).trim();
    if (!trimmed) {
      throw new ApiError(400, 'Please fix the highlighted fields', { name: 'Name is required' });
    }
    profile.name = trimmed;
  }
  if (email !== undefined) {
    const normalized = String(email).trim().toLowerCase();
    if (!EMAIL_RE.test(normalized)) {
      throw new ApiError(400, 'Please fix the highlighted fields', { email: 'Enter a valid email address' });
    }
    profile.email = normalized;
  }
  if (address !== undefined) {
    const trimmed = String(address).trim();
    if (!trimmed) {
      throw new ApiError(400, 'Please fix the highlighted fields', { address: 'Address is required' });
    }
    profile.address = trimmed;
  }

  if (hasMode && !MODES.includes(activeMode)) {
    throw new ApiError(400, `activeMode must be one of: ${MODES.join(', ')}`);
  }
  if (prefersHomeService !== undefined && typeof prefersHomeService !== 'boolean') {
    throw new ApiError(400, 'prefersHomeService must be true or false');
  }
  const radiusKm = searchRadiusKm !== undefined ? parseRadiusKm(searchRadiusKm) : undefined;

  if (hasMode && activeMode === 'service_provider') {
    const provider = await User.findProvider(req.user.user_id);
    if (!provider) throw new ApiError(403, 'Provider account required');
    if (provider.verification_status !== VERIFIED) {
      throw new ApiError(403, 'Your provider account is still pending verification');
    }
  }

  let user = req.user;
  if (hasProfile) user = await User.updateProfile(req.user.user_id, profile);
  if (hasMode) user = await User.setActiveMode(req.user.user_id, activeMode);
  if (hasPreferences) {
    user = await User.updatePreferences(req.user.user_id, { prefersHomeService, searchRadiusKm: radiusKm });
  }
  res.json({ user: await User.withPhotoUrl(user) });
});

const uploadMyPhoto = asyncHandler(async (req, res) => {
  if (!req.file) throw new ApiError(400, 'Choose a photo to upload');
  const path = await uploadUserPhoto(req.user.user_id, req.file);
  await User.setPhoto(req.user.user_id, path);
  res.json({ photoUrl: await getUserPhotoUrl(path) });
});

module.exports = { updateMe, uploadMyPhoto };