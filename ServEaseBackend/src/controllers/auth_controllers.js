const bcrypt = require('bcryptjs');
const { OAuth2Client } = require('google-auth-library');
const ApiError = require('../utils/api_error');
const asyncHandler = require('../utils/async_handler');
const { signToken } = require('../utils/jwt');
const { validateRegistration, parseOtpChannel } = require('../utils/validators');
const { unwrap } = require('../utils/db');
const { supabase } = require('../config/supabase');
const config = require('../config');
const User = require('../models/user_model');
const otp = require('../services/otp');

const googleClient = new OAuth2Client();
const PHONE_RE = /^(09|\+639)\d{9}$/; // same rule as utils/validators.js

// BR-01: one account per email.
const assertEmailAvailable = async (email) => {
  if (await User.findByEmail(email, 'user_id')) throw new ApiError(409, 'Email is already registered');
};

// One account per phone number. Checks both "+639..." and older "09..." rows,
// so the user finds out BEFORE an OTP is sent/used, not after.
const assertPhoneAvailable = async (phoneE164) => {
  const variants = [phoneE164, `0${phoneE164.slice(3)}`];
  const rows = unwrap(
    await supabase.from('users').select('user_id').in('phone_number', variants).limit(1)
  );
  if (rows && rows.length) throw new ApiError(409, 'Phone number is already registered');
};

// The signup screens don't collect a username, so derive one from the email.
const usernameFromEmail = (email) =>
  email.split('@')[0].toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 24) || 'user';

const generateUsername = async (email) => {
  const base = usernameFromEmail(email);
  let candidate = base;
  let suffix = 1;
  while (await User.findByUsername(candidate, 'user_id')) {
    suffix += 1;
    candidate = `${base}${suffix}`;
  }
  return candidate;
};

// Sign-up step 1
const requestOtp = asyncHandler(async (req, res) => {
  const data = validateRegistration(req.body);
  const channel = parseOtpChannel(req.body);
  await assertEmailAvailable(data.email);
  await assertPhoneAvailable(data.phone_number);
  await otp.sendOtp({ email: data.email, phone: data.phone_number, channel });
  res.json({
    channel,
    message: channel === 'email' ? 'OTP sent to your email address' : 'OTP sent to your phone number',
  });
});

// Sign-up step 2
const register = asyncHandler(async (req, res) => {
  const data = validateRegistration(req.body);
  const code = String(req.body.otp ?? '').trim();
  if (!/^\d{6}$/.test(code)) throw new ApiError(400, 'Please enter the 6-digit code');

  await assertEmailAvailable(data.email);
  await assertPhoneAvailable(data.phone_number);

  const valid = await otp.verifyOtp(data.email, code, data.phone_number);
  if (!valid) throw new ApiError(400, 'Invalid or expired OTP');

  const username = await generateUsername(data.email);
  const { password, ...fields } = data; // never store the plain password
  const password_hash = await bcrypt.hash(password, 10);
  const user = await User.createCustomer({ ...fields, username, password_hash });

  res.status(201).json({ token: signToken(user), user: await User.withPhotoUrl(user) });
});

// Login with email OR username + password.
const login = asyncHandler(async (req, res) => {
  const identifier = String(req.body.email || req.body.username || '').trim().toLowerCase();
  const { password } = req.body;
  if (!identifier || !password) throw new ApiError(400, 'Email/username and password are required');

  const user = identifier.includes('@')
    ? await User.findByEmail(identifier)
    : await User.findByUsername(identifier);

  // Same error message whether the account or the password is wrong.
  const valid = user && (await bcrypt.compare(String(password), user.password_hash));
  if (!valid) throw new ApiError(401, 'Invalid credentials');

  // Checked after the password so the message can't be used to probe which accounts exist.
  if (user.is_disabled) throw new ApiError(403, 'This account has been disabled. Please contact support.');

  const provider = await User.findProvider(user.user_id);
  res.json({
    token: signToken(user),
    user: await User.withPhotoUrl(user),
    provider: provider ? { verification_status: provider.verification_status } : null,
  });
});

// Mobile login session JWT around 7 days.
const me = asyncHandler(async (req, res) => {
  const provider = await User.findProvider(req.user.user_id);
  res.json({
    token: signToken(req.user),
    user: await User.withPhotoUrl(req.user),
    provider: provider ? { verification_status: provider.verification_status } : null,
  });
});

// Sign in (or sign up) with Google.
const googleLogin = asyncHandler(async (req, res) => {
  if (!config.google.clientIds.length) {
    throw new ApiError(500, 'Google sign-in is not configured on the server');
  }
  const idToken = String(req.body.id_token || '').trim();
  const accessToken = String(req.body.access_token || '').trim();
  if (!idToken && !accessToken) throw new ApiError(400, 'id_token or access_token is required');

  let payload;
  try {
    if (idToken) {
      const ticket = await googleClient.verifyIdToken({
        idToken,
        audience: config.google.clientIds, // only tokens issued for OUR app pass
      });
      payload = ticket.getPayload();
    } else {
      // tokeninfo
      // userinfo
      const info = await googleClient.getTokenInfo(accessToken);
      if (!config.google.clientIds.includes(info.aud)) throw new Error('unexpected audience');
      const profileClient = new OAuth2Client();
      profileClient.setCredentials({ access_token: accessToken });
      const { data } = await profileClient.request({
        url: 'https://www.googleapis.com/oauth2/v3/userinfo',
      });
      payload = {
        sub: data.sub,
        email: data.email,
        email_verified: data.email_verified === true || data.email_verified === 'true',
        name: data.name,
      };
    }
  } catch {
    throw new ApiError(401, 'Google sign-in failed. Please try again.');
  }

  // Unverified email.
  if (!payload?.email || payload.email_verified !== true) {
    throw new ApiError(401, 'Your Google account email is not verified');
  }
  const email = payload.email.toLowerCase();

  // 1) Known Google account.
  let user = await User.findByGoogleId(payload.sub);
  if (!user) {
    // 2) Same email already registered with a password.
    const existing = await User.findByEmail(email);
    if (existing) {
      await User.linkGoogleId(existing.user_id, payload.sub);
      user = existing;
    } else {
      // 3) Brand-new account.
      const username = await generateUsername(email);
      user = await User.createCustomer({
        name: String(payload.name || username).trim().slice(0, 100) || username,
        email,
        username,
        google_id: payload.sub,
      });
    }
  }

  if (user.is_disabled) throw new ApiError(403, 'This account has been disabled. Please contact support.');

  const provider = await User.findProvider(user.user_id);
  res.json({
    token: signToken(user),
    user: await User.withPhotoUrl(user),
    provider: provider ? { verification_status: provider.verification_status } : null,
    // Tells the client to open the complete-profile screen (phone + OTP).
    needs_phone: !user.phone_number,
  });
});

// Complete-profile step 1
const requestPhoneOtp = asyncHandler(async (req, res) => {
  const phone = String(req.body.phone_number || '').trim().replace(/[\s-]/g, '');
  if (!PHONE_RE.test(phone)) throw new ApiError(400, 'Enter a valid PH mobile number');
  const phoneE164 = phone.startsWith('09') ? `+63${phone.slice(1)}` : phone;

  await assertPhoneAvailable(phoneE164);
  await otp.sendOtp({ email: req.user.email, phone: phoneE164 });
  res.json({ message: 'OTP sent to your phone number' });
});

// Complete-profile step 2
const verifyPhoneOtp = asyncHandler(async (req, res) => {
  const phone = String(req.body.phone_number || '').trim().replace(/[\s-]/g, '');
  const code = String(req.body.otp ?? '').trim();
  if (!PHONE_RE.test(phone)) throw new ApiError(400, 'Enter a valid PH mobile number');
  if (!/^\d{6}$/.test(code)) throw new ApiError(400, 'Please enter the 6-digit code');
  const phoneE164 = phone.startsWith('09') ? `+63${phone.slice(1)}` : phone;

  await assertPhoneAvailable(phoneE164);
  const valid = await otp.verifyOtp(req.user.email, code, phoneE164);
  if (!valid) throw new ApiError(400, 'Invalid or expired OTP');

  const user = await User.setPhoneNumber(req.user.user_id, phoneE164);
  res.json({ message: 'Phone number verified', user });
});

module.exports = { requestOtp, register, login, me, googleLogin, requestPhoneOtp, verifyPhoneOtp };