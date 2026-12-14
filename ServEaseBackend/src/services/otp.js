const crypto = require('node:crypto');
const config = require('../config');
const { supabase } = require('../config/supabase');
const { unwrap } = require('../utils/db');
const { sendSignupOtpEmail } = require('./email');
const ApiError = require('../utils/api_error');

const PHILSMS_BASE_URL = (process.env.PHILSMS_BASE_URL || 'https://dashboard.philsms.com/api/v3').replace(/\/+$/, '');
const PHILSMS_SEND_URL = `${PHILSMS_BASE_URL}/sms/send`;
const SMS_TIMEOUT_MS = 10_000;
const TABLE = 'signup_otps';
const RESEND_COOLDOWN_MS = config.otp.resendCooldownSeconds * 1000;

const httpError = (status, message) => new ApiError(status, message);

const generateOtpCode = () => crypto.randomInt(0, 1_000_000).toString().padStart(6, '0');
const hashCode = (code) => crypto.createHash('sha256').update(String(code)).digest('hex');
const emailKey = (email) => String(email).trim().toLowerCase();
const normalizePhPhone = (phone) => {
  const digits = String(phone).replace(/\D/g, '');
  if (digits.startsWith('09') && digits.length === 11) return `63${digits.slice(1)}`;
  if (digits.startsWith('9') && digits.length === 10) return `63${digits}`;
  return digits;
};

const sendOtpSms = async (phone, code) => {
  const message = `Your ServEase verification code is ${code}. It expires in ${config.otp.ttlMinutes} minutes. Do not share it with anyone.`;

  if (!config.philsms.apiToken) {
    if (config.nodeEnv === 'production') {
      console.error('[philsms] PHILSMS_API_TOKEN is not configured.');
      throw httpError(503, 'SMS verification is temporarily unavailable. Please try again later.');
    }
    console.log(`[sms-mock] OTP for ${phone}: ${code}`);
    return;
  }

  let response;
  let detail = '';
  try {
    response = await fetch(PHILSMS_SEND_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.philsms.apiToken}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        recipient: normalizePhPhone(phone),
        sender_id: config.philsms.senderId,
        type: 'plain',
        message,
      }),
      signal: AbortSignal.timeout(SMS_TIMEOUT_MS),
    });
    detail = await response.text();
  } catch (err) {
    console.error(`[philsms] SMS request failed: ${err.name}: ${err.message}`);
    if (config.philsms.allowFallback) {
      console.log(`[sms-fallback] OTP for ${phone}: ${code}`);
      return;
    }
    throw httpError(502, 'Failed to send the verification code. Please try again.');
  }

  // PhilSMS can answer HTTP 200 with an error inside the body, so check both.
  let body = null;
  try {
    body = JSON.parse(detail);
  } catch {
    /* not JSON */
  }
  const providerStatus = typeof body?.status === 'string' ? body.status.toLowerCase() : '';
  const failed = !response.ok || (providerStatus && providerStatus !== 'success');
  if (!failed) return;

  console.error(`[philsms] SMS rejected (HTTP ${response.status}): ${body?.message || detail || 'Unknown provider error'}`);
  if (config.philsms.allowFallback) {
    console.log(`[sms-fallback] OTP for ${phone}: ${code}`);
    return;
  }
  throw httpError(502, 'Failed to send the verification code. Please try again.');
};

// Step 1 of signup
const sendOtp = async ({ email, phone, channel = 'sms' }) => {
  const key = emailKey(email);
  const normalizedPhone = normalizePhPhone(phone);

  // Server-side resend cooldown (protects your SMS credits).
  const existing = unwrap(
    await supabase.from(TABLE).select('last_sent_at').eq('email', key).maybeSingle()
  );
  if (existing && Date.now() - new Date(existing.last_sent_at).getTime() < RESEND_COOLDOWN_MS) {
    throw httpError(429, 'Please wait a few seconds before requesting another code.');
  }

  const code = generateOtpCode();
  unwrap(
    await supabase.from(TABLE).upsert({
      email: key,
      phone: normalizedPhone,
      code_hash: hashCode(code),
      expires_at: new Date(Date.now() + config.otp.ttlMinutes * 60 * 1000).toISOString(),
      attempts: 0,
      last_sent_at: new Date().toISOString(),
    })
  );

  if (config.nodeEnv !== 'production') {
    console.log(`[dev] OTP for ${key} (${normalizedPhone}): ${code}`);
  }

  try {
    if (channel === 'email') await sendSignupOtpEmail(key, code);
    else await sendOtpSms(normalizedPhone, code);
  } catch (err) {
    // Sending failed: remove the row so "Try again" isn't blocked by the cooldown.
    await supabase.from(TABLE).delete().eq('email', key);
    throw err;
  }
};

// Step 2 of signup
const verifyOtp = async (email, code, phone) => {
  const key = emailKey(email);
  const entry = unwrap(await supabase.from(TABLE).select('*').eq('email', key).maybeSingle());
  if (!entry) return false;

  const remove = () => supabase.from(TABLE).delete().eq('email', key);

  if (Date.now() > new Date(entry.expires_at).getTime()) {
    await remove();
    return false;
  }
  if (entry.attempts >= config.otp.maxAttempts) {
    await remove();
    return false;
  }
  if (phone && normalizePhPhone(phone) !== entry.phone) return false;

  if (entry.code_hash !== hashCode(String(code).trim())) {
    await supabase.from(TABLE).update({ attempts: entry.attempts + 1 }).eq('email', key);
    return false;
  }

  await remove();
  return true;
};

module.exports = { generateOtpCode, normalizePhPhone, sendOtpSms, sendOtp, verifyOtp };