import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
let server;
let client;
let track;
let activeJobs;
let calls;
const originalFetch = globalThis.fetch;

test.before(async () => {
  globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  globalThis.sessionStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  globalThis.window = {
    location: { href: '' },
    localStorage: globalThis.localStorage,
    matchMedia: () => ({ matches: false, addEventListener: () => {} }),
  };
  server = await createServer({
    root,
    configFile: false,
    appType: 'custom',
    logLevel: 'silent',
    server: { middlewareMode: true },
  });
  client = await server.ssrLoadModule('/src/api/client.js');
  track = await server.ssrLoadModule('/src/customer/TrackRequest.jsx');
  activeJobs = await server.ssrLoadModule('/src/serviceprovider/ActiveJobs.jsx');
});

test.after(async () => {
  await server?.close();
  globalThis.fetch = originalFetch;
});

test.beforeEach(() => {
  calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options });
    return { ok: true, status: 200, json: async () => ({ ok: true }) };
  };
});

test('web Track retains approved additional payments like mobile', async () => {
  await client.getTrackingCards();
  const url = new URL(calls[0].url);
  assert.equal(url.pathname, '/api/service-requests/tracking');
  assert.equal(url.searchParams.get('includeAwaitingPayment'), 'true');
});

test('account switching persists the selected role for the next login', async () => {
  await client.setActiveMode('service_provider');
  const url = new URL(calls[0].url);
  assert.equal(url.pathname, '/api/users/me');
  assert.equal(calls[0].options.method, 'PATCH');
  assert.deepEqual(JSON.parse(calls[0].options.body), { activeMode: 'service_provider' });
});

test('initial quotations stay Pending while additional-payment quotations stay Active', () => {
  const initial = track.mapCard('sent')({
    id: 'quotation-1',
    requestId: 'SR-0104',
    requestNumber: 'SR-0104',
    cardType: 'quotation',
    statusLabel: 'Quotation received',
    laborCost: 800,
    partsCost: 200,
    serviceFee: 50,
    total: 1050,
  });
  assert.equal(initial.status, 'sent');
  assert.equal(initial.kind, 'quotation');

  const additional = track.mapCard('approved')({
    id: 'payment-1',
    requestId: 'SR-0104',
    requestNumber: 'SR-0104',
    cardType: 'payment',
    paymentRequestId: 'payment-request-1',
    paymentAmount: 250,
  });
  assert.equal(additional.status, 'approved');
  assert.equal(additional.kind, 'additional_payment');
});

test('quotation approval and rejection use the shared response contract', async () => {
  await client.respondToQuotation('SR-0104', { approve: true });
  assert.deepEqual(JSON.parse(calls[0].options.body), { approve: true });
  await client.respondToQuotation('SR-0104', {
    approve: false,
    reason: '  The price is beyond my budget.  ',
  });
  assert.deepEqual(JSON.parse(calls[1].options.body), {
    approve: false,
    reason: 'The price is beyond my budget.',
  });
  await assert.rejects(
    client.respondToQuotation('SR-0104', { approve: false, reason: '  ' }),
    /reason/i
  );
  assert.equal(calls.length, 2);
});

test('additional-payment rejection trims its reason and rejects blank input locally', async () => {
  await assert.rejects(
    client.answerPaymentRequest('SR-0104', 'payment-request-1', 'reject', { reason: ' ' }),
    /reason/i
  );
  assert.equal(calls.length, 0);
  await client.answerPaymentRequest('SR-0104', 'payment-request-1', 'reject', {
    reason: '  Too expensive.  ',
  });
  assert.deepEqual(JSON.parse(calls[0].options.body), { reason: 'Too expensive.' });
});

test('Pay Later uses the existing deferral endpoint', async () => {
  await client.deferPaymentRequest('SR-0104', 'payment-request-1');
  const url = new URL(calls[0].url);
  assert.equal(
    url.pathname,
    '/api/service-requests/SR-0104/payment-requests/payment-request-1/pay-later'
  );
  assert.equal(calls[0].options.method, 'POST');
});

test('Pay Now scopes due and payment records to the selected additional request', async () => {
  await client.getPaymentDue('SR-0104', { paymentRequestId: 'payment-request-1' });
  assert.equal(new URL(calls[0].url).searchParams.get('paymentRequestId'), 'payment-request-1');
  await client.payForRequest('SR-0104', {
    amount: 250,
    method: 'gcash',
    stage: 'additional',
    paymentRequestId: 'payment-request-1',
  });
  assert.deepEqual(JSON.parse(calls[1].options.body), {
    amount: 250,
    method: 'gcash',
    stage: 'additional',
    paymentRequestId: 'payment-request-1',
  });
});

test('provider Jobs loads all unsettled additional-payment requests', async () => {
  await client.getProviderJobQuotations();
  const url = new URL(calls[0].url);
  assert.equal(url.pathname, '/api/provider/jobs/quotations');
  assert.equal(url.searchParams.get('includePaymentRequests'), 'true');
});

test('provider availability uses the customer device calendar', async () => {
  const now = new Date();
  const pad = (value) => String(value).padStart(2, '0');
  const expectedDate = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const expectedSlot = `${pad(now.getHours())}:00`;
  await client.browseServiceProviders({ available: true, sort: 'rating' });
  await client.getServiceProviderDetails('provider-1');
  const paths = ['/api/service-providers', '/api/service-providers/provider-1'];
  for (const [index, path] of paths.entries()) {
    const url = new URL(calls[index].url);
    assert.equal(url.pathname, path);
    assert.equal(url.searchParams.get('date'), expectedDate);
    assert.equal(url.searchParams.get('slot'), expectedSlot);
  }
});

test('initial payment and deferred extras remain visible on customer tracking cards', () => {
  const initial = track.mapCard('sent')({
    id: 'timeline-1',
    requestId: 'SR-0104',
    requestNumber: 'SR-0104',
    cardType: 'timeline',
    statusLabel: 'Awaiting initial payment',
    initialPaymentPaid: false,
    deferredAdditionalAmount: 200,
    timeline: [],
  });
  assert.equal(initial.status, 'sent');
  assert.equal(initial.awaitingPayment, true);
  assert.equal(initial.initialPaymentPaid, false);
  assert.equal(initial.deferredAdditionalAmount, 200);
  assert.equal(initial.badge, 'Awaiting initial payment');

  const additional = track.mapCard('approved')({
    id: 'payment-1',
    requestId: 'SR-0104',
    requestNumber: 'SR-0104',
    cardType: 'payment',
    paymentRequestId: 'payment-request-1',
    paymentStatus: 'approved',
    paymentAmount: 250,
    canNegotiate: false,
  });
  assert.equal(additional.additionalPayment.paymentStatus, 'approved');
  assert.equal(additional.additionalPayment.canNegotiate, false);
});

test('provider job mapping honors shared isPaid and finalAmount fields', () => {
  const base = {
    id: 'SR-0104',
    requestNumber: 'SR-0104',
    customerName: 'Customer',
    stages: ['Assessing', 'Completed'],
    currentStepLabel: 'Completed',
  };
  const settled = activeJobs.toJobCard({ ...base, status: 'Done', isPaid: true, finalAmount: 0 });
  assert.equal(settled.closed, true);
  assert.equal(settled.pendingPayment, false);

  const unpaid = activeJobs.toJobCard({ ...base, status: 'Active', isPaid: false, finalAmount: 500 });
  assert.equal(unpaid.closed, false);
  assert.equal(unpaid.pendingPayment, true);
  assert.equal(unpaid.remainingBalance, 500);
});


test('provider ratings use the same summary and paged review endpoints as mobile', async () => {
  await client.getMyReviewSummary();
  await client.getMyReviews({ rating: 4, page: 2, limit: 10 });
  assert.equal(new URL(calls[0].url).pathname, '/api/providers/me/reviews/summary');
  const reviewsUrl = new URL(calls[1].url);
  assert.equal(reviewsUrl.pathname, '/api/providers/me/reviews');
  assert.equal(reviewsUrl.search, '?page=2&limit=10&rating=4');
});

