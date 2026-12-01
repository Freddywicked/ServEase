const test = require('node:test');
const assert = require('node:assert/strict');

const configPath = require.resolve('../src/config');
require.cache[configPath] = {
  id: configPath,
  filename: configPath,
  loaded: true,
  exports: {
    paymongo: {
      baseUrl: 'https://paymongo.example/v1',
      secretKey: 'sk_test_configured',
      webhookSecret: '',
    },
  },
};

const ApiError = require('../src/utils/api_error');
const { errorHandler } = require('../src/middleware/errorHandler');
const paymongo = require('../src/utils/paymongo');

const errorResponse = (err) => {
  const res = {
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; },
  };
  errorHandler(err, {}, res, () => {});
  return res;
};

test('production preserves deliberate API errors but hides unexpected exceptions', () => {
  const previousEnv = process.env.NODE_ENV;
  const previousConsoleError = console.error;
  process.env.NODE_ENV = 'production';
  console.error = () => {};
  try {
    const operational = errorResponse(new ApiError(502, 'Could not start the payment: authentication failed'));
    assert.equal(operational.statusCode, 502);
    assert.equal(operational.body.message, 'Could not start the payment: authentication failed');
    assert.equal(operational.body.error.message, operational.body.message);

    const unexpected = errorResponse(new Error('Sensitive internal details'));
    assert.equal(unexpected.statusCode, 500);
    assert.equal(unexpected.body.message, 'Something went wrong.');
  } finally {
    process.env.NODE_ENV = previousEnv;
    console.error = previousConsoleError;
  }
});

test('PayMongo 401 responses explain that the server API key must be checked', async () => {
  const originalFetch = global.fetch;
  global.fetch = async () => ({
    ok: false,
    status: 401,
    json: async () => ({ errors: [{ detail: 'Received non-200 response: 404' }] }),
  });
  try {
    await assert.rejects(
      paymongo.createCheckoutSession({
        amount: 83.79,
        method: 'qrph',
        description: 'Test',
        referenceNumber: 'test-reference',
        successUrl: 'https://example.invalid/success',
        cancelUrl: 'https://example.invalid/cancel',
      }),
      /PayMongo authentication failed\. Check the configured secret API key\./
    );
  } finally {
    global.fetch = originalFetch;
  }
});
