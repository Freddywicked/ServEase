// Docs: https://docs.paymongo.com/reference/create_checkout_sessions
const crypto = require('crypto');
const config = require('../config');

const PAYMONGO_API = config.paymongo.baseUrl;
const TIMEOUT_MS = 15000;

const authHeader = () =>
  `Basic ${Buffer.from(`${config.paymongo.secretKey}:`).toString('base64')}`;

const call = async (path, { method = 'GET', body } = {}) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${PAYMONGO_API}${path}`, {
      method,
      signal: controller.signal,
      headers: {
        Authorization: authHeader(),
        'content-type': 'application/json',
        accept: 'application/json',
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      if (res.status === 401) {
        throw new Error('PayMongo authentication failed. Check the configured secret API key.');
      }
      const detail = data?.errors?.[0]?.detail || data?.errors?.[0]?.code || `HTTP ${res.status}`;
      throw new Error(`PayMongo: ${detail}`);
    }
    return data?.data;
  } finally {
    clearTimeout(timer);
  }
};

const METHOD_TYPES = { gcash: ['gcash'], qrph: ['qrph'], card: ['card'] };
const createCheckoutSession = ({ amount, method, description, referenceNumber, successUrl, cancelUrl }) =>
  call('/checkout_sessions', {
    method: 'POST',
    body: {
      data: {
        attributes: {
          line_items: [
            {
              currency: 'PHP',
              amount: Math.round(amount * 100),
              name: description,
              quantity: 1,
            },
          ],
          payment_method_types: METHOD_TYPES[method] || ['card', 'gcash', 'qrph'],
          description,
          reference_number: referenceNumber,
          success_url: successUrl,
          cancel_url: cancelUrl,
          send_email_receipt: false,
          show_description: true,
          show_line_items: true,
        },
      },
    },
  });

const getCheckoutSession = (sessionId) => call(`/checkout_sessions/${sessionId}`);
const sessionIsPaid = (session) => {
  const attrs = session?.attributes || {};
  if (Array.isArray(attrs.payments) && attrs.payments.some((p) => p?.attributes?.status === 'paid')) return true;
  if (attrs.payment_intent?.attributes?.status === 'succeeded') return true;
  return false;
};

const verifyWebhookSignature = (rawBody, signatureHeader) => {
  if (!config.paymongo.webhookSecret) return true;
  const parts = Object.fromEntries(
    String(signatureHeader || '')
      .split(',')
      .map((kv) => kv.split('='))
  );
  if (!parts.t) return false;
  const expected = crypto
    .createHmac('sha256', config.paymongo.webhookSecret)
    .update(`${parts.t}.${rawBody}`)
    .digest('hex');
  const sig = config.paymongo.secretKey.startsWith('sk_live') ? parts.li : parts.te;
  if (!sig || sig.length !== expected.length) return false;
  return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(sig));
};

module.exports = { createCheckoutSession, getCheckoutSession, sessionIsPaid, verifyWebhookSignature };
