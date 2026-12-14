const test = require('node:test');
const assert = require('node:assert/strict');

const mockModule = (request, exports) => {
  const filename = require.resolve(request);
  require.cache[filename] = { id: filename, filename, loaded: true, exports };
};

const config = {
  nodeEnv: 'production',
  otp: { ttlMinutes: 5, maxAttempts: 5, resendCooldownSeconds: 30 },
  philsms: { apiToken: 'test-token', senderId: 'PhilSMS', allowFallback: false },
};
mockModule('../src/config', config);
mockModule('../src/config/supabase', { supabase: {} });
mockModule('../src/services/email', { sendSignupOtpEmail: async () => {} });

const { sendOtpSms } = require('../src/services/otp');
const originalFetch = global.fetch;
const originalConsoleError = console.error;
const originalConsoleLog = console.log;

test.beforeEach(() => {
  config.nodeEnv = 'production';
  config.philsms.apiToken = 'test-token';
  config.philsms.senderId = 'PhilSMS';
  config.philsms.allowFallback = false;
  console.error = () => {};
  console.log = () => {};
});

test.afterEach(() => {
  global.fetch = originalFetch;
});

test.after(() => {
  console.error = originalConsoleError;
  console.log = originalConsoleLog;
});

test('PhilSMS receives the normalized recipient, bearer token, and a timeout', async () => {
  let request;
  global.fetch = async (url, options) => {
    request = { url, options };
    return { ok: true, status: 200, text: async () => JSON.stringify({ status: 'success' }) };
  };

  await sendOtpSms('+63 917 123 4567', '123456');

  const payload = JSON.parse(request.options.body);
  assert.equal(request.url, 'https://dashboard.philsms.com/api/v3/sms/send');
  assert.equal(request.options.headers.Authorization, 'Bearer test-token');
  assert.equal(payload.recipient, '639171234567');
  assert.equal(payload.sender_id, 'PhilSMS');
  assert.match(payload.message, /123456/);
  assert.equal(typeof request.options.signal.aborted, 'boolean');
});

test('a PhilSMS 403 becomes a safe operational error', async () => {
  global.fetch = async () => ({
    ok: false,
    status: 403,
    text: async () => JSON.stringify({ status: 'error', message: 'Failed' }),
  });

  await assert.rejects(sendOtpSms('09171234567', '123456'), {
    name: 'ApiError',
    status: 502,
    message: 'Failed to send the verification code. Please try again.',
  });
});

test('an HTTP 200 provider error is not treated as a successful send', async () => {
  global.fetch = async () => ({
    ok: true,
    status: 200,
    text: async () => JSON.stringify({ status: 'error', message: 'Insufficient credits' }),
  });

  await assert.rejects(sendOtpSms('09171234567', '123456'), { name: 'ApiError', status: 502 });
});

test('network failures become a safe operational error', async () => {
  global.fetch = async () => { throw new Error('socket closed'); };

  await assert.rejects(sendOtpSms('09171234567', '123456'), {
    name: 'ApiError',
    status: 502,
    message: 'Failed to send the verification code. Please try again.',
  });
});

test('production never reports success when the SMS token is missing', async () => {
  config.philsms.apiToken = '';
  let fetched = false;
  global.fetch = async () => { fetched = true; };

  await assert.rejects(sendOtpSms('09171234567', '123456'), {
    name: 'ApiError',
    status: 503,
    message: 'SMS verification is temporarily unavailable. Please try again later.',
  });
  assert.equal(fetched, false);
});

test('development retains the local OTP fallback when PhilSMS is unavailable', async () => {
  config.nodeEnv = 'development';
  config.philsms.allowFallback = true;
  global.fetch = async () => ({
    ok: false,
    status: 403,
    text: async () => JSON.stringify({ status: 'error', message: 'Failed' }),
  });

  await assert.doesNotReject(sendOtpSms('09171234567', '123456'));
});
