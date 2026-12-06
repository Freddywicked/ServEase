import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
const storage = () => {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
    clear: () => values.clear(),
  };
};

let server;
let payment;
let calls;
let responses;
const originalFetch = globalThis.fetch;

test.before(async () => {
  globalThis.localStorage = storage();
  globalThis.sessionStorage = storage();
  globalThis.window = {
    location: { href: '', assign: () => {} },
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
  payment = await server.ssrLoadModule('/src/customer/Payment.jsx');
});

test.after(async () => {
  await server?.close();
  globalThis.fetch = originalFetch;
});

test.beforeEach(() => {
  globalThis.localStorage.clear();
  globalThis.sessionStorage.clear();
  calls = [];
  responses = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options });
    const body = responses.shift() ?? { payment: { status: 'pending' } };
    return { ok: true, status: 200, json: async () => body };
  };
});

const backendReceipt = (stage) => ({
  receiptNo: `RCP-${stage.toUpperCase()}`,
  requestNumber: 'SR-0104',
  paidAt: '2026-10-26T10:30:00Z',
  customerName: 'Customer One',
  providerName: 'Provider One',
  subtotal: stage === 'initial' ? 250 : stage === 'additional' ? 200 : 800,
  parts: stage === 'initial' ? 50 : 0,
  serviceFee: stage === 'initial' ? 15 : stage === 'final' ? 40 : 0,
  total: stage === 'initial' ? 315 : stage === 'additional' ? 200 : 840,
  method: 'gcash',
  reference: `pay_${stage}`,
  initialPercent: stage === 'initial' ? 20 : null,
});

test('all payment stages render backend receipt data in the shared modal', () => {
  const expected = {
    initial: ['Initial Fee', 'Initial repair payment', 'Your 20% initial payment has been processed.'],
    additional: ['Additional Fee', 'Additional repair payment', 'Your additional payment has been processed.'],
    final: ['Final Payment Fee', 'Final repair payment', 'Your final payment has been processed.'],
  };

  for (const stage of Object.keys(expected)) {
    const receipt = payment.buildReceipt(
      { receipt: backendReceipt(stage) },
      'gcash',
      { stage },
    );
    assert.equal(receipt.total, backendReceipt(stage).total);
    assert.equal(receipt.customerName, 'Customer One');
    assert.equal(receipt.providerName, 'Provider One');
    assert.equal(receipt.reference, `pay_${stage}`);

    const html = renderToStaticMarkup(React.createElement(payment.PaymentReceiptModal, {
      receipt,
      subtitle: payment.STAGE_COPY[stage].subtitle,
    }));
    assert.match(html, /role="dialog"/);
    assert.match(html, /Payment Processed/);
    assert.ok(html.includes(expected[stage][0]));
    assert.ok(html.includes(expected[stage][1]));
    assert.ok(html.includes(expected[stage][2]));
    assert.ok(html.includes(`RCP-${stage.toUpperCase()}`));
    assert.ok(html.includes(`pay_${stage}`));
  }
});

test('a final cash payment uses the completion wording and cash method', () => {
  const receipt = payment.buildReceipt(
    { receipt: { ...backendReceipt('final'), method: 'cash' } },
    'cash',
    { stage: 'final' },
  );
  const html = renderToStaticMarkup(React.createElement(payment.PaymentReceiptModal, {
    receipt,
    isCashFinal: true,
    subtitle: payment.STAGE_COPY.final.subtitle,
  }));
  assert.match(html, /Payment Completed/);
  assert.match(html, /Payment completed\./);
  assert.match(html, /Cash/);
});

test('checkout return polls the backend and restores then clears the pending receipt', async () => {
  payment.rememberPendingReceipt({
    requestId: 'SR-0104',
    stage: 'additional',
    method: 'gcash',
    total: 200,
  });
  responses.push({ payment: { status: 'paid', stage: 'additional', receipt: backendReceipt('additional') } });

  const restored = await payment.loadPendingReceipt();
  assert.equal(new URL(calls[0].url).pathname, '/api/service-requests/SR-0104/payment-status');
  assert.equal(restored.requestId, 'SR-0104');
  assert.equal(restored.stage, 'additional');
  assert.equal(restored.receipt.receiptNo, 'RCP-ADDITIONAL');
  assert.equal(restored.receipt.total, 200);
  assert.equal(globalThis.sessionStorage.getItem('servease:pending-receipt'), null);
});

test('confirmation ignores an earlier stage receipt and waits for the requested stage', async () => {
  responses.push(
    { payment: { status: 'paid', stage: 'initial', receipt: backendReceipt('initial') } },
    { payment: { status: 'paid', stage: 'final', receipt: backendReceipt('final') } },
  );

  const result = await payment.waitForPaidPayment('SR-0104', 'final', 2, 0);
  assert.equal(calls.length, 2);
  assert.equal(result.stage, 'final');
  assert.equal(result.receipt.receiptNo, 'RCP-FINAL');
});
