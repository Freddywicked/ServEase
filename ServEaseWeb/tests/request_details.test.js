import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
let server;
let providerRequests;
let customerDetails;
let repairDetails;
let activeJobs;
let track;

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
  providerRequests = await server.ssrLoadModule('/src/serviceprovider/IncomingServiceRequest.jsx');
  customerDetails = await server.ssrLoadModule('/src/customer/MyRequestDetails.jsx');
  repairDetails = await server.ssrLoadModule('/src/customer/ViewRepairDetails.jsx');
  activeJobs = await server.ssrLoadModule('/src/serviceprovider/ActiveJobs.jsx');
  track = await server.ssrLoadModule('/src/customer/TrackRequest.jsx');
});

test.after(async () => {
  await server?.close();
});

const submittedRequest = (serviceLocationType) => ({
  id: 'SR-0187',
  status: 'Pending',
  category: 'Automotive',
  description: 'Black smoke comes from the exhaust when accelerating.',
  appointmentDate: '2026-12-12',
  appointmentTime: '10:00 AM',
  serviceLocationType,
  ai: null,
  attachments: [],
  providers: [{ name: 'Fred Besmonte', status: 'sent', quote: null }],
});

test('provider request cards render the customer concern for home and shop requests', () => {
  for (const serviceLocationType of ['home', 'shop']) {
    const request = submittedRequest(serviceLocationType);
    const html = renderToStaticMarkup(
      React.createElement(providerRequests.CustomerConcern, { request })
    );
    assert.ok(html.includes('Customer Concern'));
    assert.ok(html.includes(request.description));
  }
});

test('customer request details remain visible without an open quotation', () => {
  for (const serviceLocationType of ['home', 'shop']) {
    const request = submittedRequest(serviceLocationType);
    const view = customerDetails.toRequestView(request);
    assert.equal(view.description, request.description);
    assert.equal(view.quotation, undefined);

    const html = renderToStaticMarkup(
      React.createElement(customerDetails.RequestSummary, { request: view })
    );
    assert.ok(html.includes(request.description));
    assert.ok(html.includes(serviceLocationType === 'home' ? 'Home-based' : 'Shop-based'));
    assert.ok(html.includes('2026-12-12 at 10:00 AM'));
  }
});

test('an open quotation does not replace the submitted request details', () => {
  const request = submittedRequest('shop');
  request.providers[0] = {
    name: 'Fred Besmonte',
    status: 'quoted',
    quote: { labor: 800, parts: 200, serviceFee: 50, total: 1050 },
  };
  const view = customerDetails.toRequestView(request);
  assert.equal(view.description, request.description);
  assert.equal(view.quotation.total, 1050);
});

test('customer tracking cards retain the submitted concern', () => {
  const card = track.mapCard('sent')({
    id: 'diagnosis-1',
    requestId: 'SR-0187',
    requestNumber: 'SR-0187',
    cardType: 'diagnosis',
    description: 'Black smoke comes from the exhaust when accelerating.',
    serviceLocationType: 'shop',
  });
  assert.equal(card.description, 'Black smoke comes from the exhaust when accelerating.');
});

test('provider Active Jobs keeps the original concern visible after payment', () => {
  const description = 'Black smoke comes from the exhaust when accelerating.';
  const job = activeJobs.toJobCard({
    id: 'SR-0187',
    requestNumber: 'SR-0187',
    customerName: 'Customer One',
    category: 'Automotive',
    description,
    status: 'Active',
    stages: ['Assessing', 'Completed'],
    currentStepLabel: 'Assessing',
    serviceLocationType: 'shop',
  });
  assert.equal(job.description, description);

  const html = renderToStaticMarkup(
    React.createElement(activeJobs.JobCard, { job, onUpdate: () => {}, onNotify: () => {} })
  );
  assert.ok(html.includes('Customer Concern'));
  assert.ok(html.includes(description));
});

test('customer Active Repair Details maps and renders the original concern', () => {
  const description = 'Black smoke comes from the exhaust when accelerating.';
  const details = repairDetails.mapDetails({
    requestNumber: 'SR-0187',
    providerName: 'Fred Besmonte',
    description,
    serviceLocationType: 'home',
    statusLabel: 'In progress',
    steps: [],
  });
  assert.equal(details.description, description);

  const html = renderToStaticMarkup(
    React.createElement(repairDetails.RepairConcern, { description: details.description })
  );
  assert.ok(html.includes('Your Concern'));
  assert.ok(html.includes(description));
});
