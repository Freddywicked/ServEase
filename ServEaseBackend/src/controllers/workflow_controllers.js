// src/controllers/workflow_controllers.js
// The core customer <-> provider workflow, built on the tables from
// migrations/002_core_workflow_tables.sql. These are the endpoints the mobile
// app already calls (api/servicerequest_api.js and api/providerWork_api.js):
//
//   customer: GET /service-requests/active, GET /service-requests/tracking,
//             POST .../schedule-proposals/:pid/accept|reject,
//             POST .../payment-requests/:pid/approve|reject,
//             POST .../quotation/respond, POST .../payment, POST .../rating
//   provider: POST /provider/service-requests/:id/accept|decline|quotation|
//                  schedule-proposals|payment-requests|progress|complete,
//             GET /provider/dashboard, GET /provider/jobs(/:id),
//             PATCH /provider/jobs/:id/status, POST /provider/jobs/:id/additional-parts,
//             GET /provider/earnings
//   both:     GET /notifications, GET /service-providers (browse),
//             GET/POST /conversations(/:id/messages), DELETE /conversations/:id
//
// Every state change also writes a NOTIFICATION row for the other party — that
// is how the two users "communicate" until FCM/Realtime is added.
const ApiError = require('../utils/api_error');
const asyncHandler = require('../utils/async_handler');
const Request = require('../models/servicerequest_model');
const Workflow = require('../models/workflow_model');
const Provider = require('../models/provider_model');
const { getProviderFileUrl, getUserPhotoUrl } = require('../utils/storage');
const { analyzeSentiment } = require('../utils/ai_sentiment');
const { supabase } = require('../config/supabase');
const {
  APPOINTMENT_HOURS,
  formatAppointmentSlot,
  isWholeDayBlocked,
} = require('../utils/appointment_slots');
const {
  INITIAL_FEE_RATE,
  quoteBreakdown,
  serviceFeeFor,
  initialAmountFor,
  hasPaidInitialPayment,
  feeSplit,
  encodeCustomerQuotationDecline,
  isCustomerQuotationDecline,
  decodeCustomerQuotationDecline,
} = require('../utils/pricing');

// The stage list the provider's Jobs screen offers; also the customer's timeline.
const JOB_STAGES = ['Assessing', 'Repairing', 'Quality Check', 'Completed'];

const peso = (n) => `PHP ${Number(n || 0).toFixed(2)}`;

// ---------- shared helpers ----------
const parseIdOr400 = (value) => {
  const requestNo = Request.parseRequestId(value);
  if (requestNo === null) throw new ApiError(400, 'Invalid request id');
  return requestNo;
};

// Loads a request and makes sure it belongs to the logged-in customer.
const getOwnedRequest = async (req) => {
  const row = await Request.findByRequestNo(parseIdOr400(req.params.requestId));
  if (!row || row.customer_id !== req.user.user_id) throw new ApiError(404, 'Service request not found');
  return row;
};

// Loads a request and makes sure the logged-in provider is a recipient of it.
const getProviderRequest = async (req) => {
  const row = await Request.findByRequestNo(parseIdOr400(req.params.requestId || req.params.jobId));
  if (!row) throw new ApiError(404, 'Service request not found');
  const recipient = await Request.findRecipient(row.request_id, req.user.user_id);
  if (!recipient) throw new ApiError(404, 'Service request not found');
  return { row, recipient };
};

const refOf = (row) => Request.formatRequestId(row.request_number);

const customerNameOf = async (row) => {
  const users = await Request.findUsersByIds([row.customer_id]);
  return users[row.customer_id]?.name || 'Customer';
};

// The provider this request is "with": the assigned one, else the first
// recipient that quoted/accepted, else the first recipient at all.
const pickProviderId = (row, recipients) =>
  row.provider_id ||
  (recipients.find((r) => r.status === 'quoted' || r.status === 'accepted') || recipients[0] || {}).provider_id ||
  null;

// ---------- payment receipt ----------
// The receipt the apps render in the "Payment Processed" modal (mobile
// Payment.js) and let the customer download. The receipt number is derived
// from the payment id, so it is stable and unique without an extra column.
// `reference` is the PayMongo payment / checkout id when one exists.
const receiptNoOf = (paymentId) => `RCP-${String(paymentId).replace(/-/g, '').slice(0, 8).toUpperCase()}`;

const paymentReceipt = async (row, payment) => {
  const recipients = await Request.listRecipients(row.request_id);
  const providerId = pickProviderId(row, recipients);
  const [users, quotations, payments] = await Promise.all([
    Request.findUsersByIds([row.customer_id, providerId].filter(Boolean)),
    Request.listQuotations(row.request_id),
    Workflow.listPayments([row.request_id]).catch(() => []),
  ]);
  const quote = quotations.find((q) => q.provider_id === providerId) || quotations[0] || null;
  // Platform-fee part of THIS payment (the Payment screen's receipt shows subtotal + service fee = total).
  const serviceFee = feeSplit(quote, payments).get(payment.payment_id) || 0;
  const total = Number(payment.amount);
  return {
    receiptNo: receiptNoOf(payment.payment_id),
    requestNumber: refOf(row),
    paidAt: payment.created_at,
    customerName: users[row.customer_id]?.name || 'Customer',
    providerName: users[providerId]?.name || 'Service provider',
    subtotal: Math.round((total - serviceFee) * 100) / 100,
    serviceFee,
    total,
    method: payment.method,
    initialPercent: payment.stage === 'initial' ? Math.round(INITIAL_FEE_RATE * 10000) / 100 : null,
    reference: payment.paymongo_payment_id || payment.checkout_session_id || '',
  };
};

// Paid additional payments are linked to their request going forward. Older, unlinked payments
// are allocated oldest-request-first so existing settled requests do not reappear after migration.
const additionalPaymentProgress = (paymentRequests, payments) => {
  const progress = new Map();
  let unallocated = 0;
  payments
    .filter((p) => p.status === 'paid' && p.stage === 'additional')
    .forEach((p) => {
      if (p.payment_request_id) {
        progress.set(p.payment_request_id, (progress.get(p.payment_request_id) || 0) + Number(p.amount || 0));
      } else {
        unallocated += Number(p.amount || 0);
      }
    });

  paymentRequests
    .filter((p) => p.status === 'approved')
    .slice()
    .sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')))
    .forEach((p) => {
      const paid = progress.get(p.payment_request_id) || 0;
      const applied = Math.min(Math.max(0, Number(p.amount || 0) - paid), unallocated);
      progress.set(p.payment_request_id, paid + applied);
      unallocated -= applied;
    });
  return progress;
};

const additionalRequestIsSettled = (paymentRequest, progress) =>
  (progress.get(paymentRequest.payment_request_id) || 0) + 0.001 >= Number(paymentRequest.amount || 0);

// What is still due per payment stage (server-computed, so the apps never decide the amount):
//   initial    = 20% of (labor + parts), plus 5% of that initial provider amount
//   additional = approved additional payments not paid yet (no service fee)
//   final      = total + approved additional - everything already paid; includes the remaining 5% fee
const computePaymentDue = async (row, additionalPaymentRequestId = null) => {
  const [recipients, quotations, paymentRequests, payments] = await Promise.all([
    Request.listRecipients(row.request_id),
    Request.listQuotations(row.request_id),
    Workflow.listPaymentRequests([row.request_id]),
    Workflow.listPayments([row.request_id]).then(reconcilePendingPayments),
  ]);

  const providerId = pickProviderId(row, recipients);
  const quote = quotations.find((q) => q.provider_id === providerId) || quotations[0] || null;
  const breakdown = quote ? quoteBreakdown(quote) : null;
  const quoteTotal = breakdown ? breakdown.total : 0;
  const initialCharge = breakdown ? initialAmountFor(breakdown.labor, breakdown.parts) : 0;
  const approvedExtras = paymentRequests
    .filter((p) => p.status === 'approved')
    .reduce((sum, p) => sum + Number(p.amount || 0), 0);
  const paidFor = (stage) =>
    payments
      .filter((p) => p.status === 'paid' && p.stage === stage)
      .reduce((sum, p) => sum + Number(p.amount || 0), 0);

  const total = quoteTotal + approvedExtras;
  const paid = payments.filter((p) => p.status === 'paid').reduce((sum, p) => sum + Number(p.amount || 0), 0);
  const round2 = (n) => Math.round(n * 100) / 100;
  let additionalDue = round2(Math.max(0, approvedExtras - paidFor('additional')));
  if (additionalPaymentRequestId) {
    const selected = paymentRequests.find((p) => p.payment_request_id === additionalPaymentRequestId);
    const progress = additionalPaymentProgress(paymentRequests, payments);
    additionalDue = selected && selected.status === 'approved' && !selected.deferred_at
      ? round2(Math.max(0, Number(selected.amount || 0) - (progress.get(selected.payment_request_id) || 0)))
      : 0;
  }

  return {
    total: round2(total),
    paid: round2(paid),
    serviceFee: breakdown ? breakdown.serviceFee : 0,
    due: {
      initial: round2(Math.max(0, initialCharge - paidFor('initial'))),
      additional: additionalDue,
      final: round2(Math.max(0, total - paid)),
    },
  };
};

// ============================ NOTIFICATIONS ============================

// One account can be both a customer and a service provider, and both kinds of
// notification are stored under the same user_id. The bell on each dashboard must only
// count / list its own role's, so notifications are classified by their `type`.
// ADD any other type your code passes to Workflow.notify() to the right list below
// (e.g. the type used when a customer sends a provider a NEW service request belongs in
// PROVIDER). A type in neither list shows on BOTH dashboards.
const PROVIDER_NOTIFICATION_TYPES = [
  'schedule_accepted', 'schedule_rejected', 'payment_approved', 'payment_rejected',
  'quotation_accepted', 'quotation_declined', 'payment_received', 'rating_received',
  'payment_negotiation',
];
const CUSTOMER_NOTIFICATION_TYPES = [
  'request_accepted', 'request_declined', 'quotation_received', 'schedule_proposal',
  'payment_request', 'progress_update', 'job_completed',
  'negotiation_accepted', 'negotiation_rejected',
];

const audienceOf = (req) => (['customer', 'provider'].includes(req.query.audience) ? req.query.audience : null);

// Drops the OTHER role's types from a notifications query.
const forAudience = (query, audience) => {
  if (audience === 'customer') return query.not('type', 'in', `(${PROVIDER_NOTIFICATION_TYPES.join(',')})`);
  if (audience === 'provider') return query.not('type', 'in', `(${CUSTOMER_NOTIFICATION_TYPES.join(',')})`);
  return query;
};

const listNotificationsForAudience = async (userId, limit, audience) => {
  const size = Math.min(Math.max(parseInt(limit, 10) || 10, 1), 50);
  const { data, error } = await forAudience(
    supabase.from('notifications').select('*').eq('user_id', userId),
    audience
  )
    .order('created_at', { ascending: false })
    .limit(size);
  if (error) throw new ApiError(500, 'Could not load notifications');
  return data || [];
};

// GET /api/notifications/unread-count?audience=customer|provider -> { count }
// The bell badge: notifications the user has not "seen" yet (seen_at is null).
const getUnreadNotificationCount = asyncHandler(async (req, res) => {
  const { count, error } = await forAudience(
    supabase
      .from('notifications')
      .select('notification_id', { count: 'exact', head: true })
      .eq('user_id', req.user.user_id)
      .is('seen_at', null),
    audienceOf(req)
  );
  if (error) throw new ApiError(500, 'Could not load the notification count');
  res.json({ count: count ?? 0 });
});

// PATCH /api/notifications/mark-seen?audience=customer|provider
// Tapping the bell clears the badge. Only sets seen_at; read_at (opened/read) is untouched.
const markNotificationsSeen = asyncHandler(async (req, res) => {
  const { error } = await forAudience(
    supabase
      .from('notifications')
      .update({ seen_at: new Date().toISOString() })
      .eq('user_id', req.user.user_id)
      .is('seen_at', null),
    audienceOf(req)
  );
  if (error) throw new ApiError(500, 'Could not update notifications');
  res.json({ ok: true });
});

// ---- Provider tab badges (mobile nav bar: Requests + Jobs) ----
// The numbers are notifications the provider has not "tab-seen" yet. They use their own column
// (notifications.tab_seen_at, see migrations/provider_tab_badges.sql) so tapping the bell
// (seen_at) and opening a tab clear their badges independently.
//   Requests = 'new_request'        (a customer sent this provider a request)
//   Jobs     = 'quotation_accepted' (a customer approved the provider's quotation -> a new job)
const TAB_BADGE_TYPES = {
  requests: ['new_request'],
  jobs: ['quotation_accepted'],
};

const countUnseenTabNotifications = async (userId, types) => {
  const { count, error } = await supabase
    .from('notifications')
    .select('notification_id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .in('type', types)
    .is('tab_seen_at', null);
  if (error) throw new ApiError(500, 'Could not load the tab counts');
  return count ?? 0;
};

const providerBadgeCounts = async (userId) => {
  const [requests, jobs] = await Promise.all([
    countUnseenTabNotifications(userId, TAB_BADGE_TYPES.requests),
    countUnseenTabNotifications(userId, TAB_BADGE_TYPES.jobs),
  ]);
  return { requests, jobs };
};

// GET /api/provider/badge-counts -> { requests, jobs }
const getProviderBadgeCounts = asyncHandler(async (req, res) => {
  res.json(await providerBadgeCounts(req.user.user_id));
});

// POST /api/provider/badge-counts/seen  body: { tab: 'requests' | 'jobs' } -> { requests, jobs }
// Called when the provider taps (or lands on) that tab: clears only that tab's badge.
const markProviderBadgeSeen = asyncHandler(async (req, res) => {
  const types = TAB_BADGE_TYPES[String(req.body.tab || '')];
  if (!types) throw new ApiError(400, "tab must be 'requests' or 'jobs'");
  const { error } = await supabase
    .from('notifications')
    .update({ tab_seen_at: new Date().toISOString() })
    .eq('user_id', req.user.user_id)
    .in('type', types)
    .is('tab_seen_at', null);
  if (error) throw new ApiError(500, 'Could not update the tab badge');
  res.json(await providerBadgeCounts(req.user.user_id));
});

// GET /api/notifications?limit -> { notifications: [{ id, type, message, requestId, readAt, createdAt }] }
const listNotifications = asyncHandler(async (req, res) => {
  const audience = audienceOf(req);
  // With ?audience=customer|provider (sent by the dashboards' bell) only that role's
  // notifications come back; without it the list is unchanged.
  const rows = audience
    ? await listNotificationsForAudience(req.user.user_id, req.query.limit, audience)
    : await Workflow.listNotifications(req.user.user_id, req.query.limit);
  // request_id is stored as the requests table UUID; the apps route with the
  // public "SR-0007" reference, so translate it here.
  const requestIds = [...new Set(rows.map((n) => n.request_id).filter(Boolean))];
  const requestRows = await Request.findByIds(requestIds);
  const refByUuid = Object.fromEntries(requestRows.map((r) => [r.request_id, refOf(r)]));
  res.json({
    notifications: rows.map((n) => ({
      id: n.notification_id,
      type: n.type,
      message: n.message,
      requestId: n.request_id ? refByUuid[n.request_id] || null : null,
      readAt: n.read_at,
      createdAt: n.created_at,
    })),
  });
});

// POST /api/notifications/:id/read — the web bell/dashboard marks a notification
// read when it is opened. 404s are fine to ignore: the row may have been pruned.
const markNotificationRead = asyncHandler(async (req, res) => {
  await Workflow.markNotificationRead(String(req.params.id || '').trim(), req.user.user_id);
  res.json({ ok: true });
});

// ============================ CUSTOMER ============================

// GET /api/service-requests/active -> { activeRepair, activeRepairs } (activeRepair null / [] = none)
// The dashboard's "Active Repair" card. A request is an ACTIVE REPAIR only once the provider quoted it,
// the customer approved the quotation (Approved / In Progress) AND paid it (a paid payment exists).
// Requests still Pending (sent, quoted, waiting for the customer) or approved-but-unpaid are NOT active.
// `activeRepair` is the newest one (kept for the web app); `activeRepairs` lists up to 5, newest first.
const ACTIVE_REPAIR_LIMIT = 5;
const getActiveRepair = asyncHandler(async (req, res) => {
  const inProgress = (await Request.listForCustomer(req.user.user_id)).filter((r) =>
    ['Approved', 'In Progress'].includes(r.request_status)
  );
  if (inProgress.length === 0) return res.json({ activeRepair: null, activeRepairs: [] });

  const payments = await Workflow.listPayments(inProgress.map((r) => r.request_id)).catch(() => []);
  const paidIds = new Set(payments.filter((p) => p.status === 'paid').map((p) => p.request_id));
  const rows = inProgress.filter((r) => paidIds.has(r.request_id)).slice(0, ACTIVE_REPAIR_LIMIT);
  if (rows.length === 0) return res.json({ activeRepair: null, activeRepairs: [] });

  const recipientLists = await Promise.all(rows.map((r) => Request.listRecipients(r.request_id)));
  const providerIds = rows.map((r, i) => pickProviderId(r, recipientLists[i]));
  const users = await Request.findUsersByIds(providerIds.filter(Boolean));
  const activeRepairs = rows.map((row, i) => ({
    requestId: refOf(row),
    requestNumber: refOf(row),
    status: row.request_status,
    statusLabel: row.request_status,
    category: row.category,
    // The customer's problem description (service_requests.description) for the dashboard card.
    description: row.description || '',
    providerName: users[providerIds[i]]?.name || null,
    createdAt: row.created_at,
  }));
  res.json({ activeRepair: activeRepairs[0], activeRepairs });
});

// ---------------------------- TRACKING (customer) ----------------------------
// One call feeds the whole Track screen: cards grouped by tab
// { sent, approved, ongoing, declined, done }. Card shapes are the ones
// documented above getTrackedRequests in the mobile app's servicerequest_api.js.

// The customer's tracking indicator depends on how the service is delivered (service_requests
// .service_location_type, 'home' | 'shop'; anything else is treated as shop). Every step is pushed
// by the service provider (POST .../progress or PATCH /provider/jobs/:id/status):
//   Shop-based: Assessing -> Repairing -> Quality Checking -> Completed
//   Home-based: Preparing -> Service Provider is on the way -> Arrived at the Customer's location -> Completed
const STEP_LABELS = {
  'Quality Check': 'Quality Checking',
  'On the way': 'Service Provider is on the way',
  Arrived: "Arrived at the Customer's location",
};
const HOME_PROVIDER_STAGES = ['Preparing', 'On the way', 'Arrived', 'Completed'];

const locationTypeOf = (row) => (row.service_location_type === 'home' ? 'home' : 'shop');
// Progress steps the provider may push for this request (see updateJobProgress / updateJobStatus).
const stagesFor = (row) => (locationTypeOf(row) === 'home' ? HOME_PROVIDER_STAGES : JOB_STAGES);

// [{ label, timestamp, description, done }] in the order of the request's own step list.
// A step the provider skipped is shown as done once a LATER step was pushed (it cannot be
// "arrived" while "preparing" is still grey), and a request already marked Completed always
// has its last step done.
const buildTimeline = (row, updates /* , approvedAt (kept for callers) */) => {
  const steps = stagesFor(row).map((step) => {
    const hit = updates.find((u) => u.step === step);
    return {
      label: STEP_LABELS[step] || step,
      timestamp: hit ? hit.created_at : null,
      description: hit?.notes || null,
      done: Boolean(hit),
    };
  });
  const last = steps.length - 1;
  if (row.request_status === 'Completed' && !steps[last].done) {
    steps[last].done = true;
    steps[last].timestamp = row.updated_at || null;
  }
  const lastDone = steps.reduce((max, step, i) => (step.done ? i : max), -1);
  for (let i = lastDone - 1; i >= 0; i -= 1) {
    if (!steps[i].done) {
      steps[i].done = true;
      steps[i].timestamp = steps[i + 1].timestamp;
    }
  }
  return steps;
};

const getTracking = asyncHandler(async (req, res) => {
  const rows = await Request.listForCustomer(req.user.user_id);
  const requestIds = rows.map((r) => r.request_id);
  const includeAwaitingPayment = ['1', 'true'].includes(String(req.query?.includeAwaitingPayment || '').toLowerCase());

  // The completed card's finalAmount is the REMAINING balance (total minus everything the
  // customer already paid — the 20% initial fee and any additional payments paid up front),
  // so this needs the payments table. A payments-table problem must still never blank out
  // the whole Track screen, so that fetch falls back to an empty list.
  const [recipientLists, quotationLists, proposals, paymentRequests, progressRows, paymentRows] =
    await Promise.all([
      Promise.all(rows.map((r) => Request.listRecipients(r.request_id))),
      Promise.all(rows.map((r) => Request.listQuotations(r.request_id))),
      Workflow.listScheduleProposals(requestIds),
      Workflow.listPaymentRequests(requestIds),
      Workflow.listProgressUpdates(requestIds),
      Workflow.listPayments(requestIds).then(reconcilePendingPayments).catch(() => []),
    ]);

  const providerIds = [
    ...new Set(recipientLists.flat().map((r) => r.provider_id).filter(Boolean)),
  ];
  const users = await Request.findUsersByIds(providerIds);

  const groups = { sent: [], approved: [], ongoing: [], declined: [], done: [] };

  rows.forEach((row, i) => {
    const recipients = recipientLists[i];
    const quotes = Object.fromEntries(quotationLists[i].map((q) => [q.provider_id, q]));
    const providerId = pickProviderId(row, recipients);
    const providerName = users[providerId]?.name || 'Service provider';
    const base = {
      requestId: refOf(row),
      requestNumber: refOf(row),
      providerId,
      providerName,
      // 'home' | 'shop' — the app shows the matching tracking indicator.
      serviceLocationType: locationTypeOf(row),
      // The Track screen's Categories dropdown filters on this (Home Repair | Automotive |
      // IT-Related Devices | Phone Device).
      category: row.category,
      serviceCategory: row.category,
    };
    const cardId = (suffix) => `${refOf(row)}-${suffix}`;
    const my = (list) => list.filter((x) => x.request_id === row.request_id);
    const updates = my(progressRows);
    const approvedAt = recipients.find((r) => r.status === 'accepted')?.responded_at || null;
    const timeline = buildTimeline(row, updates, approvedAt);
    const quote = quotes[providerId];
    // labor + parts + service fee (see utils/pricing.js)
    const quoteTotal = quote ? quoteBreakdown(quote).total : 0;
    const approvedExtras = my(paymentRequests)
      .filter((p) => p.status === 'approved')
      .reduce((sum, p) => sum + Number(p.amount || 0), 0);
    const additionalProgress = additionalPaymentProgress(my(paymentRequests), my(paymentRows));
    const deferredAdditionalAmount = my(paymentRequests)
      .filter((p) => p.status === 'approved' && p.deferred_at)
      .reduce((sum, p) => sum + Number(p.amount || 0), 0);
    // Everything the customer has already paid (initial fee + additional payments +
    // any earlier final-payment attempt) counts towards the remaining balance.
    const paidTotal = my(paymentRows)
      .filter((p) => p.status === 'paid')
      .reduce((sum, p) => sum + Number(p.amount || 0), 0);
    const round2 = (n) => Math.round(n * 100) / 100;
    const ai = row.ai_diagnosis?.status === 'done' ? row.ai_diagnosis : null;
    const pushAdditionalPaymentCards = () => {
      my(paymentRequests)
        .filter((p) => {
          if (p.status === 'pending') return true;
          return includeAwaitingPayment && p.status === 'approved' && !p.deferred_at &&
            !additionalRequestIsSettled(p, additionalProgress);
        })
        .forEach((p) => groups.approved.push({
          ...base,
          id: cardId(`payment-${p.payment_request_id}`),
          cardType: 'payment',
          statusLabel: p.status === 'approved' ? 'Awaiting payment' : 'In progress',
          paymentStatus: p.status,
          paymentRequestId: p.payment_request_id,
          paymentAmount: Number(p.amount || 0),
          paymentReason: p.reason || '',
          canNegotiate: p.status === 'pending',
          negotiationStatus: p.negotiation_status || null,
          proposedAmount: p.proposed_amount != null ? Number(p.proposed_amount) : null,
        }));
    };

    if (row.request_status === 'Pending') {
      const quoted = recipients.filter((r) => r.status === 'quoted');
      if (quoted.length) {
        // Initial quotation(s): still waiting for the customer's answer, so they stay in Pending
        // (the `sent` group feeds the app's Pending tab). Approval alone does not move them to Active.
        quoted.forEach((r) => {
          const q = quotes[r.provider_id];
          if (!q) return;
          const b = quoteBreakdown(q);
          groups.sent.push({
            ...base,
            id: cardId(`quotation-${r.provider_id}`),
            providerId: r.provider_id,
            providerName: users[r.provider_id]?.name || providerName,
            cardType: 'quotation',
            statusLabel: 'Quotation received',
            laborCost: b.labor,
            partsCost: b.parts, // 0 when the provider set no price for parts
            serviceFee: b.serviceFee,
            total: b.total,
            notes: q.remarks || '',
          });
        });
      } else {
        groups.sent.push({
          ...base,
          id: cardId('diagnosis'),
          cardType: 'diagnosis',
          statusLabel: 'Sent',
          probableCause: ai?.probableCause || null,
          confidencePercent: ai?.confidencePercent ?? null,
        });
      }
      return;
    }

    if (row.request_status === 'Approved' || row.request_status === 'In Progress') {
      // [SCHEDULE PROPOSAL - DISABLED] The customer can pick another schedule in the app's
      // RecommendServiceProvider screen, so the provider's "new schedule" card is not sent any more.
      // my(proposals)
      //   .filter((p) => p.status === 'pending')
      //   .forEach((p) =>
      //     groups.approved.push({
      //       ...base,
      //       id: cardId(`schedule-${p.proposal_id}`),
      //       cardType: 'schedule',
      //       statusLabel: 'New schedule proposed',
      //       proposalId: p.proposal_id,
      //       scheduledAt: p.scheduled_at,
      //       reason: p.reason || '',
      //     })
      //   );
      pushAdditionalPaymentCards();
      const initialPaymentPaid = hasPaidInitialPayment(my(paymentRows));
      // Accepting a quotation is not the start of the job. Keep the same payment-capable
      // timeline card in Pending until the initial payment is confirmed, then move it to
      // Active > On-going for both new and already in-progress requests.
      (initialPaymentPaid ? groups.ongoing : groups.sent).push({
        ...base,
        id: cardId('timeline'),
        cardType: 'timeline',
        statusLabel: initialPaymentPaid ? 'In progress' : 'Awaiting initial payment',
        initialPaymentPaid,
        total: quoteTotal + approvedExtras,
        deferredAdditionalAmount,
        timeline,
      });
      return;
    }

    if (row.request_status === 'Completed') {
      // Completing the repair must not hide an additional request that still needs a payment choice.
      if (includeAwaitingPayment) pushAdditionalPaymentCards();
      // Remaining balance, not the grand total: the 20% initial fee is already paid,
      // and so is any additional payment the customer chose to pay right away instead
      // of "Pay Later" (pay-later extras stay in approvedExtras, so they are added here).
      const finalAmount = round2(Math.max(0, quoteTotal + approvedExtras - paidTotal));
      // Paid means the remaining balance is settled. Only then does the card belong in
      // Done; a completed-but-unpaid job stays in On-going labelled "In progress" so
      // the customer still gets "Proceed to Payment". The app also reads `isPaid`
      // (payment indicator, badge, deferred-payment note) instead of trusting the tab.
      const isPaid = finalAmount <= 0;
      (isPaid ? groups.done : groups.ongoing).push({
        ...base,
        id: cardId('completed'),
        cardType: 'completed',
        statusLabel: isPaid ? 'Completed' : 'In progress',
        finalAmount,
        isPaid,
        deferredAdditionalAmount,
        timeline,
      });
      return;
    }

    // Closed tab: a quotation the customer declined, a request the provider declined, or a request
    // that was cancelled. `closedBy` / `closedAction` let the app word the card ("You declined the
    // quotation from X", "X declined this request", ...).
    if (['Declined', 'Rejected', 'Cancelled'].includes(row.request_status)) {
      const declinedRecipient = recipients.find((r) => r.status === 'declined');
      const cancelled = row.request_status === 'Cancelled';
      // There is no provider-side cancel yet, so a cancelled request is treated as the customer's.
      const byCustomer = cancelled || isCustomerQuotationDecline(declinedRecipient?.declined_reason);
      groups.declined.push({
        ...base,
        id: cardId('declined'),
        cardType: 'declined',
        statusLabel: cancelled ? 'Cancelled' : 'Declined',
        closedBy: byCustomer ? 'customer' : 'provider',
        closedAction: cancelled ? 'cancelled' : 'declined',
        reason: byCustomer
          ? decodeCustomerQuotationDecline(declinedRecipient?.declined_reason)
          : declinedRecipient?.declined_reason || null,
      });
      return;
    }
    // 'Resolved' (fixed via AI) is history, not a tracking card.
  });

  res.json(groups);
});

// -------------------- CUSTOMER ANSWERS (Track screen) --------------------

// POST /api/service-requests/:requestId/schedule-proposals/:proposalId/accept | /reject
const answerScheduleProposal = (answer) =>
  asyncHandler(async (req, res) => {
    const row = await getOwnedRequest(req);
    const proposal = await Workflow.findScheduleProposal(req.params.proposalId);
    if (!proposal || proposal.request_id !== row.request_id) throw new ApiError(404, 'Schedule proposal not found');
    if (proposal.status !== 'pending') throw new ApiError(409, 'This proposal was already answered');

    await Workflow.updateScheduleProposal(proposal.proposal_id, {
      status: answer,
      responded_at: new Date().toISOString(),
    });
    if (answer === 'accepted') {
      // The proposed slot becomes the appointment (SERVICE_REQUEST.date / time).
      const when = new Date(proposal.scheduled_at);
      await Request.update(row.request_number, {
        date: when.toISOString().slice(0, 10),
        time: when.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true }),
      });
    }
    const customerName = await customerNameOf(row);
    await Workflow.notify({
      userId: proposal.provider_id,
      type: answer === 'accepted' ? 'schedule_accepted' : 'schedule_rejected',
      message:
        answer === 'accepted'
          ? `${customerName} accepted your proposed schedule for ${refOf(row)}.`
          : `${customerName} declined your proposed schedule for ${refOf(row)}.`,
      requestId: row.request_id,
    });
    res.json({ ok: true, status: answer });
  });

// POST /api/service-requests/:requestId/payment-requests/:paymentRequestId/approve | /reject
// reject body: { reason } — REQUIRED. The mobile Track screen collects it in the "Reason for Rejection"
// modal (shown after the "Warning!" confirmation); it is sent to the provider in the notification and
// the request's chat thread.
const answerPaymentRequest = (answer) =>
  asyncHandler(async (req, res) => {
    const row = await getOwnedRequest(req);
    const pr = await Workflow.findPaymentRequest(req.params.paymentRequestId);
    if (!pr || pr.request_id !== row.request_id) throw new ApiError(404, 'Payment request not found');
    if (pr.status !== 'pending') throw new ApiError(409, 'This payment request was already answered');
    const reason = answer === 'rejected' ? String(req.body?.reason || '').trim() : '';
    if (answer === 'rejected' && !reason) throw new ApiError(400, 'State a reason for rejection');
    if (reason.length > 500) throw new ApiError(400, 'Reasons are limited to 500 characters');

    await Workflow.updatePaymentRequest(pr.payment_request_id, {
      status: answer,
      responded_at: new Date().toISOString(),
      // Answering the original request settles any price negotiation that was still open.
      ...(pr.negotiation_status === 'requested' ? { negotiation_status: null } : {}),
    });
    if (reason) {
      // Same pattern as the negotiation: the provider sees the reason with the rest of the conversation.
      await Workflow.addMessage({
        request_id: row.request_id,
        sender_id: req.user.user_id,
        body: `I declined the additional ${peso(pr.amount)} for ${refOf(row)}: ${reason}`,
        seen_by_customer: true,
        seen_by_provider: false,
      });
    }
    const customerName = await customerNameOf(row);
    await Workflow.notify({
      userId: pr.provider_id,
      type: answer === 'approved' ? 'payment_approved' : 'payment_rejected',
      message:
        answer === 'approved'
          ? `${customerName} approved the additional ${peso(pr.amount)} for ${refOf(row)}.`
          : `${customerName} declined the additional ${peso(pr.amount)} for ${refOf(row)}${reason ? `: ${reason}` : '.'}`,
      requestId: row.request_id,
    });
    res.json({ ok: true, status: answer });
  });

// POST /api/service-requests/:requestId/payment-requests/:paymentRequestId/pay-later
// Accept only opens the mobile confirmation modal. This endpoint is the Pay Later confirmation:
// it approves a pending request (or reuses an approved one) and defers it in a single row update.
const deferPaymentRequest = asyncHandler(async (req, res) => {
  const row = await getOwnedRequest(req);
  const pr = await Workflow.findPaymentRequest(req.params.paymentRequestId);
  if (!pr || pr.request_id !== row.request_id) throw new ApiError(404, 'Payment request not found');
  if (!['pending', 'approved'].includes(pr.status)) {
    throw new ApiError(409, 'This payment request can no longer be deferred');
  }
  if (pr.deferred_at) return res.json({ ok: true, status: 'deferred' });

  const [requests, payments] = await Promise.all([
    Workflow.listPaymentRequests([row.request_id]),
    Workflow.listPayments([row.request_id]).then(reconcilePendingPayments),
  ]);
  if (additionalRequestIsSettled(pr, additionalPaymentProgress(requests, payments))) {
    throw new ApiError(409, 'This additional payment has already been paid');
  }

  const now = new Date().toISOString();
  await Workflow.updatePaymentRequest(pr.payment_request_id, {
    status: 'approved',
    responded_at: pr.responded_at || now,
    deferred_at: now,
    ...(pr.negotiation_status === 'requested' ? { negotiation_status: null } : {}),
  });
  const customerName = await customerNameOf(row);
  await Workflow.notify({
    userId: pr.provider_id,
    type: 'payment_approved',
    message: `${customerName} chose to pay the additional ${peso(pr.amount)} for ${refOf(row)} with the final payment.`,
    requestId: row.request_id,
  });
  res.json({ ok: true, status: 'deferred', deferredAt: now });
});

// POST /api/service-requests/:requestId/payment-requests/:paymentRequestId/negotiate
// body: { proposedAmount?, message? } — the customer's counter-offer on an additional payment.
// It does not answer the request: it stays 'pending' so the customer can still approve or
// decline it later. The counter-offer is posted in the request's chat thread (so the provider
// sees it with the rest of the conversation) and the provider is notified.
const negotiatePaymentRequest = asyncHandler(async (req, res) => {
  const row = await getOwnedRequest(req);
  const pr = await Workflow.findPaymentRequest(req.params.paymentRequestId);
  if (!pr || pr.request_id !== row.request_id) throw new ApiError(404, 'Payment request not found');
  if (pr.status !== 'pending') throw new ApiError(409, 'This payment request was already answered');

  const hasAmount =
    req.body.proposedAmount !== undefined && req.body.proposedAmount !== null && req.body.proposedAmount !== '';
  const proposedAmount = hasAmount ? Number(req.body.proposedAmount) : null;
  if (hasAmount && (!Number.isFinite(proposedAmount) || proposedAmount <= 0)) {
    throw new ApiError(400, 'Enter a valid amount');
  }
  const note = String(req.body.message || '').trim();
  if (!hasAmount && !note) throw new ApiError(400, 'Enter an amount or a message for the service provider');
  if (note.length > 500) throw new ApiError(400, 'Messages are limited to 500 characters');

  // Keep the counter-offer so the provider sees it under Active Jobs > Quotation and can
  // accept or decline it (a message-only negotiation stays in the chat).
  if (hasAmount) {
    await Workflow.updatePaymentRequest(pr.payment_request_id, {
      original_amount: pr.original_amount ?? pr.amount,
      proposed_amount: proposedAmount,
      negotiation_message: note || null,
      negotiation_status: 'requested',
      negotiated_at: new Date().toISOString(),
      negotiation_response: null,
      negotiation_responded_at: null,
    });
  }

  const text =
    `Negotiation for the additional ${peso(pr.amount)} on ${refOf(row)}` +
    (hasAmount ? `: I can pay ${peso(proposedAmount)} instead.` : '.') +
    (note ? ` ${note}` : '');
  await Workflow.addMessage({
    request_id: row.request_id,
    sender_id: req.user.user_id,
    body: text,
    seen_by_customer: true,
    seen_by_provider: false,
  });
  const customerName = await customerNameOf(row);
  await Workflow.notify({
    userId: pr.provider_id,
    type: 'payment_negotiation',
    message: `${customerName} wants to negotiate the additional ${peso(pr.amount)} for ${refOf(row)}${
      hasAmount ? ` (offered ${peso(proposedAmount)})` : ''
    }. Check your messages.`,
    requestId: row.request_id,
  });
  res.status(201).json({ ok: true, status: 'pending', proposedAmount });
});

// POST /api/service-requests/:requestId/quotation/respond  body: { approve, reason? }
// approve: the request is booked with that provider (ERD: "Accepted by").
// decline: the quotation is refused and the request is closed (it moves to the customer's Closed tab,
// closedBy 'customer'). The optional reason keeps older clients compatible; the mobile modal requires it.
const respondToQuotation = asyncHandler(async (req, res) => {
  const row = await getOwnedRequest(req);
  const approve = Boolean(req.body.approve);
  const reason = String(req.body.reason || '').trim();
  if (!approve && reason.length > 500) throw new ApiError(400, 'Reasons are limited to 500 characters');

  const recipients = await Request.listRecipients(row.request_id);
  const quoted = recipients.find((r) => r.status === 'quoted');
  if (!quoted) {
    // A successful approval changes quoted -> accepted. Treat a repeated approval of
    // that same quotation as success so a retry after a timeout can continue to the
    // initial-payment step instead of showing a misleading "no quotation" error.
    const accepted = recipients.find(
      (r) => r.status === 'accepted' && r.provider_id === row.provider_id
    );
    if (approve && row.request_status === 'Approved' && accepted) {
      return res.json({ ok: true, approved: true, alreadyApproved: true });
    }
    throw new ApiError(409, 'There is no open quotation for this request');
  }

  const customerName = await customerNameOf(row);
  if (approve) {
    await Request.updateRecipient(row.request_id, quoted.provider_id, {
      status: 'accepted',
      responded_at: new Date().toISOString(),
    });
    await Request.update(row.request_number, { request_status: 'Approved', provider_id: quoted.provider_id });
    await Workflow.notify({
      userId: quoted.provider_id,
      type: 'quotation_accepted',
      message: `${customerName} accepted your quotation for ${refOf(row)}. The job will start after the initial payment.`,
      requestId: row.request_id,
    });
  } else {
    await Request.updateRecipient(row.request_id, quoted.provider_id, {
      status: 'declined',
      declined_reason: encodeCustomerQuotationDecline(reason),
      responded_at: new Date().toISOString(),
    });
    await Request.update(row.request_number, { request_status: 'Declined' });
    await Workflow.notify({
      userId: quoted.provider_id,
      type: 'quotation_declined',
      message: `${customerName} declined your quotation for ${refOf(row)}.${reason ? ` Reason: ${reason}` : ''}`,
      requestId: row.request_id,
    });
  }
  res.json({ ok: true, approved: approve });
});

// POST /api/service-requests/:requestId/payment  body: { amount, method, stage }
// With PAYMONGO_SECRET_KEY set this creates a PayMongo Checkout Session and returns
// its checkoutUrl — the app opens it (GCash / QR Ph / card) and then polls
// GET .../payment-status. Without keys (local dev) the payment is recorded as paid
// directly so the flow can still be tested end to end.
// 'cash' is paid to the provider in person, so it never creates a checkout session —
// it is recorded as paid right away even when PayMongo keys are configured.
const PAYMENT_METHODS = ['gcash', 'qrph', 'card', 'cash'];

const paymongo = require('../utils/paymongo');
const config = require('../config');

// True for URLs that only work on the machine the server runs on (localhost /
// loopback) — never reachable from a customer's own phone or browser.
const isLocalUrl = (url) => /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?\/?$/i.test(String(url || ''));

// Marks a payment paid exactly once and tells the provider.
const markPaymentPaid = async (payment, paymongoPaymentId = null) => {
  if (payment.status === 'paid') return payment;
  const updated = await Workflow.updatePayment(payment.payment_id, {
    status: 'paid',
    ...(paymongoPaymentId ? { paymongo_payment_id: paymongoPaymentId } : {}),
  });
  const row = (await Request.findByIds([payment.request_id]))[0];
  if (row) {
    const recipients = await Request.listRecipients(row.request_id);
    const providerId = pickProviderId(row, recipients);
    if (providerId) {
      await Workflow.notify({
        userId: providerId,
        type: 'payment_received',
        message: `Payment received for ${refOf(row)}: ${peso(payment.amount)} via ${String(payment.method).toUpperCase()}.`,
        requestId: row.request_id,
      });
    }
  }
  return updated;
};

// A PayMongo payment stays 'pending' in our table until the webhook (or the Payment screen's
// status poll) marks it paid. If the customer comes back to Track / pays again before that
// happens, the request would still look unpaid and "Proceed to Payment" would show again.
// So every read that decides what is due asks PayMongo about the pending checkouts first.
const reconcilePendingPayments = async (payments) => {
  if (!config.paymongo.secretKey) return payments;
  return Promise.all(
    payments.map(async (p) => {
      if (p.status !== 'pending' || !p.checkout_session_id) return p;
      try {
        const session = await paymongo.getCheckoutSession(p.checkout_session_id);
        if (paymongo.sessionIsPaid(session)) {
          const paid = session.attributes.payments?.find((x) => x?.attributes?.status === 'paid');
          return await markPaymentPaid(p, paid?.id || null);
        }
      } catch (err) {
        console.error('[paymongo] reconcile failed:', err.message); // keep the stored status
      }
      return p;
    })
  );
};

const payForRequest = asyncHandler(async (req, res) => {
  const row = await getOwnedRequest(req);
  const amount = Number(req.body.amount);
  const method = String(req.body.method || '').toLowerCase();
  const stage = ['initial', 'final', 'additional'].includes(req.body.stage) ? req.body.stage : 'final';
  if (!Number.isFinite(amount) || amount <= 0) throw new ApiError(400, 'Enter a valid amount');
  if (!PAYMENT_METHODS.includes(method)) throw new ApiError(400, 'Choose a payment method');

  const additionalPaymentRequestId = stage === 'additional' && req.body.paymentRequestId
    ? String(req.body.paymentRequestId)
    : null;
  if (additionalPaymentRequestId) {
    const pr = await Workflow.findPaymentRequest(additionalPaymentRequestId);
    if (!pr || pr.request_id !== row.request_id) throw new ApiError(404, 'Payment request not found');
    if (pr.status !== 'approved') throw new ApiError(409, 'Approve this payment request before paying');
    if (pr.deferred_at) throw new ApiError(409, 'This additional payment was deferred to the final payment');
  }

  // The amount is decided by the server (quotation + service fee, 20% initial, payments so far), never by the app.
  const { due } = await computePaymentDue(row, additionalPaymentRequestId);
  if (!(due[stage] > 0)) throw new ApiError(409, 'Nothing is due for this payment');
  if (Math.abs(amount - due[stage]) > 0.01) throw new ApiError(400, `The amount due is ${peso(due[stage])}`);

  // ---- Cash, or no PayMongo key (dev mode): record the payment straight away. ----
  // Cash is handed to the provider in person, so there is no checkout to confirm.
  // A final cash payment settles the remaining balance immediately — that is what
  // moves the request from the customer's On-going tab to Done (see getTracking).
  if (method === 'cash' || !config.paymongo.secretKey) {
    const payment = await Workflow.addPayment({
      request_id: row.request_id,
      payment_request_id: additionalPaymentRequestId,
      amount,
      method,
      stage,
      status: 'paid',
    });
    const recipients = await Request.listRecipients(row.request_id);
    const providerId = pickProviderId(row, recipients);
    if (providerId) {
      await Workflow.notify({
        userId: providerId,
        type: 'payment_received',
        message: `Payment received for ${refOf(row)}: ${peso(amount)} via ${method.toUpperCase()}.`,
        requestId: row.request_id,
      });
    }
    return res.status(201).json({
      payment: { id: payment.payment_id, amount, method, stage, status: 'paid', receipt: await paymentReceipt(row, payment) },
    });
  }

  // ---- PayMongo Checkout Session ----
  const payment = await Workflow.addPayment({
    request_id: row.request_id,
    payment_request_id: additionalPaymentRequestId,
    amount,
    method,
    stage,
    status: 'pending',
  });
  // Tag the return URLs with the calling app so /api/payments/return knows where to send
  // the customer afterwards: browsers always send an Origin header (web app), React Native
  // does not (mobile app -> deep link back into it).
  const client = req.headers.origin ? 'web' : 'mobile';
  // PayMongo redirects the customer's browser to these URLs after checkout, so they
  // must be publicly reachable. If BASE_URL is unset (config falls back to
  // http://localhost:5000) but this request arrived on a public host, rebuild the
  // base from the request itself — otherwise "Return to Merchant" lands on
  // localhost on the customer's phone, which can never work.
  const requestOrigin = `${req.protocol}://${req.get('host') || ''}`;
  const publicBase = isLocalUrl(config.baseUrl) && !isLocalUrl(requestOrigin) ? requestOrigin : config.baseUrl;
  const returnUrl = (status) =>
    `${publicBase}/api/payments/return?status=${status}&ref=${payment.payment_id}&client=${client}&stage=${stage}` +
    (client === 'web' ? `&origin=${encodeURIComponent(req.headers.origin)}` : '');
  try {
    const session = await paymongo.createCheckoutSession({
      amount,
      method,
      description: `ServEase ${refOf(row)} — ${stage === 'initial' ? 'initial fee' : stage === 'additional' ? 'additional payment' : 'service payment'}`,
      referenceNumber: payment.payment_id, // the webhook finds our row through this
      successUrl: returnUrl('success'),
      cancelUrl: returnUrl('cancelled'),
    });
    await Workflow.updatePayment(payment.payment_id, { checkout_session_id: session.id });
    return res.status(201).json({
      payment: { id: payment.payment_id, amount, method, stage, status: 'pending' },
      checkoutUrl: session.attributes.checkout_url,
    });
  } catch (err) {
    await Workflow.updatePayment(payment.payment_id, { status: 'failed' }).catch(() => {});
    throw new ApiError(502, `Could not start the payment: ${err.message}`);
  }
});

// GET /api/service-requests/:requestId/payment-status -> { payment: { status, ... } }
// The Payment screen polls this after the customer returns from the PayMongo page.
// Checks PayMongo directly, so confirmation works even before the webhook exists.
const getPaymentStatus = asyncHandler(async (req, res) => {
  const row = await getOwnedRequest(req);
  const payment = await Workflow.latestPaymentForRequest(row.request_id);
  if (!payment) throw new ApiError(404, 'No payment started for this request');

  let current = payment;
  if (current.status === 'pending' && current.checkout_session_id && config.paymongo.secretKey) {
    try {
      const session = await paymongo.getCheckoutSession(current.checkout_session_id);
      if (paymongo.sessionIsPaid(session)) {
        const paid = session.attributes.payments?.find((p) => p?.attributes?.status === 'paid');
        current = await markPaymentPaid(current, paid?.id || null);
      }
    } catch (err) {
      console.error('[paymongo] status check failed:', err.message); // keep serving the stored status
    }
  }
  res.json({
    payment: {
      id: current.payment_id,
      status: current.status,
      amount: Number(current.amount),
      method: current.method,
      stage: current.stage,
      // The receipt is only attached once the payment is confirmed — it is what
      // the app's "Payment Processed" modal renders (names, receipt no., ...).
      ...(current.status === 'paid' ? { receipt: await paymentReceipt(row, current) } : {}),
    },
  });
});

// GET /api/service-requests/:requestId/repair-details
// The web "View Repair Details" screen: every step of the request's own step list (Shop or Home), each
// with the updates the provider pushed from Active Jobs > Update Status — time, notes and the attached
// photos / videos (signed URLs). Only the customer who owns the request can read it.
//   -> { requestNumber, providerName, serviceLocationType, statusLabel, isPaid,
//        steps: [{ key, label, done, updatedAt, updates: [{ id, updatedAt, notes,
//                 attachments: [{ id, url, type: 'image' | 'video', name }] }] }] }
const progressKey = (u) => u.update_id ?? u.progress_update_id ?? u.progress_id ?? u.id ?? u.created_at;

const getRepairDetails = asyncHandler(async (req, res) => {
  const row = await getOwnedRequest(req);
  const [recipients, updates, due] = await Promise.all([
    Request.listRecipients(row.request_id),
    Workflow.listProgressUpdates([row.request_id]),
    computePaymentDue(row),
  ]);
  const providerId = pickProviderId(row, recipients);
  const users = await Request.findUsersByIds([providerId]);
  const timeline = buildTimeline(row, updates);
  const isPaid = row.request_status === 'Completed' && Number(due.due.final) <= 0;

  const toUpdateDto = async (u) => {
    const stored = Array.isArray(u.attachments) ? u.attachments : [];
    // Updates saved before attachments existed only have photo_path.
    const items = stored.length ? stored : u.photo_path ? [{ path: u.photo_path, type: 'image', name: null }] : [];
    const attachments = (
      await Promise.all(
        items.map(async (item, i) => {
          const url = await Request.mediaUrlFor(item.path);
          return url
            ? { id: `${progressKey(u)}-${i}`, url, type: item.type === 'video' ? 'video' : 'image', name: item.name || null }
            : null;
        })
      )
    ).filter(Boolean);
    return { id: progressKey(u), updatedAt: u.created_at, notes: u.notes || '', attachments };
  };

  const steps = await Promise.all(
    stagesFor(row).map(async (stage, i) => ({
      key: stage,
      label: timeline[i].label,
      done: timeline[i].done,
      updatedAt: timeline[i].timestamp,
      updates: await Promise.all(updates.filter((u) => u.step === stage).map(toUpdateDto)),
    }))
  );

  res.json({
    requestNumber: refOf(row),
    providerName: users[providerId]?.name || 'Service provider',
    serviceLocationType: locationTypeOf(row),
    statusLabel: isPaid ? 'Completed' : 'In progress',
    isPaid,
    steps,
  });
});

// GET /api/service-requests/:requestId/payment-due
// -> { total, paid, due: { initial, additional, final } }
// The web Payment screen reads the amount from here instead of trusting router
// state, so it cannot be changed from the browser. `initial` is the 20% fee due
// after approving a quotation (matches the note on MyRequestDetails.jsx).
const getPaymentDue = asyncHandler(async (req, res) => {
  const row = await getOwnedRequest(req);
  const result = await computePaymentDue(row, req.query?.paymentRequestId || null);
  res.json({ ...result, initialFeePercent: Math.round(INITIAL_FEE_RATE * 10000) / 100 });
});

// GET /api/service-requests/history?type=all|repair|transactions -> { items: [...] }
// The web History screen: finished/closed requests plus every paid payment.
//   repair:      { id, type: 'repair', title, providerName, date, status }
//   transaction: { id, type: 'transaction', title, providerName, date, status: 'Paid', amount }
const getCustomerHistory = asyncHandler(async (req, res) => {
  const type = String(req.query.type || 'all').toLowerCase();
  const rows = await Request.listForCustomer(req.user.user_id);
  const requestIds = rows.map((r) => r.request_id);

  const [recipientLists, payments] = await Promise.all([
    Promise.all(rows.map((r) => Request.listRecipients(r.request_id))),
    Workflow.listPayments(requestIds),
  ]);
  const providerIds = [...new Set(recipientLists.flat().map((r) => r.provider_id).filter(Boolean))];
  const users = await Request.findUsersByIds(providerIds);

  const CLOSED_STATUSES = ['Completed', 'Declined', 'Rejected', 'Resolved', 'Cancelled'];
  const STAGE_TITLES = {
    initial: 'Initial fee',
    additional: 'Additional payment',
    final: 'Final payment',
  };

  // Web History: ONE row per finished request (repair + payments + rating all open in the details screen).
  if (type === 'requests') {
    const requestItems = [];
    rows.forEach((row, i) => {
      if (!CLOSED_STATUSES.includes(row.request_status)) return;
      const providerId = pickProviderId(row, recipientLists[i]);
      const paidTotal = payments
        .filter((p) => p.request_id === row.request_id && p.status === 'paid')
        .reduce((sum, p) => sum + Number(p.amount || 0), 0);
      requestItems.push({
        id: refOf(row),
        requestNumber: refOf(row),
        type: 'request',
        title: row.ai_diagnosis?.probableCause || row.category,
        providerName: users[providerId]?.name || 'Service provider',
        date: row.created_at,
        status: row.request_status,
        ...(paidTotal > 0 ? { amount: Math.round(paidTotal * 100) / 100 } : {}),
      });
    });
    requestItems.sort((a, b) => new Date(b.date) - new Date(a.date));
    return res.json({ items: requestItems });
  }

  const items = [];
  rows.forEach((row, i) => {
    const providerId = pickProviderId(row, recipientLists[i]);
    const providerName = users[providerId]?.name || 'Service provider';

    if (CLOSED_STATUSES.includes(row.request_status)) {
      items.push({
        id: refOf(row),
        type: 'repair',
        title: row.ai_diagnosis?.probableCause || row.category,
        providerName,
        date: row.created_at,
        status: row.request_status,
      });
    }

    payments
      .filter((p) => p.request_id === row.request_id && p.status === 'paid')
      .forEach((p) =>
        items.push({
          id: p.payment_id,
          type: 'transaction',
          title: `${STAGE_TITLES[p.stage] || 'Payment'} (Request #${refOf(row)})`,
          providerName,
          date: p.created_at,
          status: 'Paid',
          amount: Number(p.amount),
        })
      );
  });

  items.sort((a, b) => new Date(b.date) - new Date(a.date));
  const filtered =
    type === 'repair'
      ? items.filter((i) => i.type === 'repair')
      : type === 'transactions'
        ? items.filter((i) => i.type === 'transaction')
        : items;
  res.json({ items: filtered });
});

// POST /api/payments/webhook — called by PayMongo, not by the apps. Verifies the
// signature when PAYMONGO_WEBHOOK_SECRET is set.
const paymongoWebhook = asyncHandler(async (req, res) => {
  const raw = req.rawBody ? req.rawBody.toString('utf8') : JSON.stringify(req.body);
  if (!paymongo.verifyWebhookSignature(raw, req.headers['paymongo-signature'])) {
    throw new ApiError(401, 'Bad webhook signature');
  }
  const event = req.body?.data;
  const type = event?.attributes?.type;
  const session = event?.attributes?.data; // for checkout_session.payment.paid this is the session

  if (type === 'checkout_session.payment.paid' || type === 'payment.paid') {
    const sessionId = session?.id?.startsWith('cs_') ? session.id : null;
    const reference = session?.attributes?.reference_number || null;
    let payment = reference ? await Workflow.findPaymentById(reference) : null;
    if (!payment && sessionId) payment = await Workflow.findPaymentByCheckoutId(sessionId);
    if (payment) await markPaymentPaid(payment, session?.attributes?.payments?.[0]?.id || null);
    else console.warn('[paymongo] webhook for unknown payment', reference || sessionId);
  }
  res.json({ received: true });
});

// GET /api/payments/return — the browser lands here after PayMongo checkout
// (the "Return to Merchant" button). Web checkouts (client=web) are redirected
// straight back to the web app's Track screen; mobile checkouts get a page that
// re-opens the app on its Track screen through the servease://payment-return
// deep link (mapped in App.js).

// Which Track tab a successful payment should open. Once the 20% initial fee is
// paid the quotation is settled and the job is underway, so it lands on On-going;
// a mid-job extra returns to the same On-going tab the customer paid from; the
// final payment means the job is done and paid for, so it lands on Done.
const TRACK_TAB_BY_STAGE = { initial: 'ongoing', additional: 'ongoing', final: 'done' };

const paymentReturn = (req, res) => {
  const ok = req.query.status === 'success';
  const status = ok ? 'success' : 'cancelled';
  const ref = String(req.query.ref || '');
  // Prefer the origin the checkout was started from (embedded by payForRequest) —
  // config.clientOrigin falls back to http://localhost:5173 when CLIENT_ORIGIN is
  // not set on the deployed server, which would strand web customers on localhost.
  const originParam = /^https?:\/\//i.test(String(req.query.origin || '')) ? String(req.query.origin) : '';
  const webOrigin = (originParam || config.clientOrigin.split(',')[0].trim()).replace(/\/+$/, '');
  const webTab = ok ? TRACK_TAB_BY_STAGE[req.query.stage] || 'done' : '';
  const webTrackUrl = `${webOrigin}/customer/requests?payment=${status}${webTab ? `&tab=${webTab}` : ''}`;

  if (req.query.client === 'web') {
    return res.redirect(webTrackUrl);
  }

  const tab = ok ? TRACK_TAB_BY_STAGE[req.query.stage] || 'done' : null;
  const suffix =
    `status=${status}${ref ? `&ref=${encodeURIComponent(ref)}` : ''}` + (tab ? `&tab=${tab}` : '');
  const deepLink = `servease://payment-return?${suffix}`;
  // Android Chrome ignores JS-fired custom schemes without a user gesture; the
  // intent:// form (with the app's package name) is the reliable one there.
  const intentUrl = `intent://payment-return?${suffix}#Intent;scheme=servease;package=com.serveasemobile;end`;

  res.send(
    `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">` +
      `<body style="font-family:sans-serif;display:flex;min-height:100vh;align-items:center;justify-content:center;background:#f4f7fb">` +
      `<div style="text-align:center;padding:24px">` +
      `<h1 style="color:#1B2A8C">${ok ? 'Payment submitted' : 'Payment cancelled'}</h1>` +
      `<p>${ok ? 'Your receipt will appear in the app in a moment.' : 'No charge was made. You can try again from the app.'}</p>` +
      `<a href="${deepLink}" style="display:inline-block;margin-top:12px;padding:12px 28px;border-radius:20px;background:#0255AF;color:#ffffff;text-decoration:none;font-weight:700">Return to ServEase</a>` +
      `<p style="margin-top:16px"><a href="${webTrackUrl}" style="color:#0255AF;font-size:13px">Using ServEase on the web? Continue to your requests</a></p>` +
      `</div>` +
      `<script>` +
      `var isAndroid=/Android/i.test(navigator.userAgent);` +
      `window.location.replace(isAndroid?${JSON.stringify(intentUrl)}:${JSON.stringify(deepLink)});` +
      `</script>` +
      `</body>`
  );
};

// POST /api/service-requests/:requestId/rating  body: { rating (1-5), review }
const rateRequest = asyncHandler(async (req, res) => {
  const row = await getOwnedRequest(req);
  if (row.request_status !== 'Completed') throw new ApiError(409, 'You can rate once the job is completed');

  const rating = Number(req.body.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new ApiError(400, 'Pick 1 to 5 stars');
  const review = String(req.body.review || '').trim();

  const existing = await Workflow.findRatingForRequest(row.request_id);
  if (existing) throw new ApiError(409, 'You already rated this service');

  const recipients = await Request.listRecipients(row.request_id);
  const providerId = pickProviderId(row, recipients);
  if (!providerId) throw new ApiError(409, 'This request has no provider to rate');

  // AI sentiment (Gemini, or the keyword fallback without an AI key) is stored
  // with the rating so the provider profile can summarize customer satisfaction.
  const sentiment = await analyzeSentiment({ rating, review });
  const saved = await Workflow.addRating({
    request_id: row.request_id,
    provider_id: providerId,
    customer_id: req.user.user_id,
    rating,
    review: review || null,
    sentiment,
  });
  await Workflow.notify({
    userId: providerId,
    type: 'rating_received',
    message: `${await customerNameOf(row)} rated you ${rating}/5 for ${refOf(row)}.`,
    requestId: row.request_id,
  });
  // rating_id only exists once migration 006 has run; older tables return no id.
  res.status(201).json({ rating: { id: saved.rating_id || null, rating, review, sentiment } });
});

// ============================ PROVIDER ACTIONS ============================
// Everything here makes the customer's Track screen / dashboard / notifications
// move — this is the provider half of the conversation.

// POST /api/provider/service-requests/:requestId/accept
// The provider commits to the request; a quotation is still expected afterwards
// (the mobile ViewServiceRequest screen collects it right after).
const acceptRequest = asyncHandler(async (req, res) => {
  const { row, recipient } = await getProviderRequest(req);
  if (recipient.status !== 'sent') throw new ApiError(409, 'You already responded to this request');

  await Request.updateRecipient(row.request_id, req.user.user_id, {
    status: 'accepted',
    responded_at: new Date().toISOString(),
  });
  await Workflow.notify({
    userId: row.customer_id,
    type: 'request_accepted',
    message: `A service provider accepted ${refOf(row)} and is preparing your quotation.`,
    requestId: row.request_id,
  });
  res.json({ ok: true });
});

// POST /api/provider/service-requests/:requestId/decline  body: { reason }
const declineRequest = asyncHandler(async (req, res) => {
  const { row, recipient } = await getProviderRequest(req);
  if (!['sent', 'accepted'].includes(recipient.status)) {
    throw new ApiError(409, 'You already responded to this request');
  }
  const reason = String(req.body.reason || '').trim();
  if (!reason) throw new ApiError(400, 'State a reason for rejection');

  await Request.updateRecipient(row.request_id, req.user.user_id, {
    status: 'declined',
    declined_reason: reason,
    responded_at: new Date().toISOString(),
  });
  // The request goes back to the customer so they can pick another provider.
  await Request.update(row.request_number, { request_status: 'Declined' });
  await Workflow.notify({
    userId: row.customer_id,
    type: 'request_declined',
    message: `A service provider declined ${refOf(row)}: ${reason}`,
    requestId: row.request_id,
  });
  res.json({ ok: true });
});

// POST /api/provider/service-requests/:requestId/quotation  body: { laborCost, partsCost, remarks }
// (Same data as the web app's /quote; this path is what the mobile app calls.)
const sendQuotation = asyncHandler(async (req, res) => {
  const { row, recipient } = await getProviderRequest(req);
  if (!['sent', 'accepted'].includes(recipient.status)) {
    throw new ApiError(409, 'You already responded to this request');
  }
  const labor = Number(req.body.laborCost) || 0;
  const parts = Number(req.body.partsCost) || 0;
  if (labor < 0 || parts < 0 || labor + parts <= 0) throw new ApiError(400, 'Enter a labor or item price');

  const quote = await Request.addQuotation({
    request_id: row.request_id,
    provider_id: req.user.user_id,
    labor_cost: labor,
    parts_cost: parts,
    service_fee: serviceFeeFor(labor, parts), // saved now, so a later rate change never alters this quotation
    remarks: String(req.body.remarks || '').trim() || null,
  });
  await Request.updateRecipient(row.request_id, req.user.user_id, {
    status: 'quoted',
    responded_at: new Date().toISOString(),
  });
  const breakdown = quoteBreakdown(quote);
  await Workflow.notify({
    userId: row.customer_id,
    type: 'quotation_received',
    message: `You received a quotation for ${refOf(row)}: ${peso(breakdown.total)}.`,
    requestId: row.request_id,
  });
  res.status(201).json({
    quotation: {
      id: quote.quotation_id,
      labor: breakdown.labor,
      parts: breakdown.parts,
      serviceFee: breakdown.serviceFee,
      total: breakdown.total,
    },
  });
});

// POST /api/provider/service-requests/:requestId/schedule-proposals  body: { scheduledAt, reason }
const proposeSchedule = asyncHandler(async (req, res) => {
  const { row } = await getProviderRequest(req);
  const scheduledAt = new Date(req.body.scheduledAt);
  if (Number.isNaN(scheduledAt.getTime())) throw new ApiError(400, 'Pick a valid date and time');

  const proposal = await Workflow.addScheduleProposal({
    request_id: row.request_id,
    provider_id: req.user.user_id,
    scheduled_at: scheduledAt.toISOString(),
    reason: String(req.body.reason || '').trim() || null,
  });
  await Workflow.notify({
    userId: row.customer_id,
    type: 'schedule_proposal',
    message: `New schedule proposed for ${refOf(row)}: ${scheduledAt.toLocaleString('en-PH')}. Open Track to answer.`,
    requestId: row.request_id,
  });
  res.status(201).json({ proposal: { id: proposal.proposal_id, scheduledAt: proposal.scheduled_at, status: 'pending' } });
});

// POST /api/provider/service-requests/:requestId/payment-requests  body: { amount, reason }
const requestAdditionalPayment = asyncHandler(async (req, res) => {
  const { row } = await getProviderRequest(req);
  const amount = Number(req.body.amount);
  if (!Number.isFinite(amount) || amount <= 0) throw new ApiError(400, 'Enter a valid amount');
  const reason = String(req.body.reason || '').trim();

  const pr = await Workflow.addPaymentRequest({
    request_id: row.request_id,
    provider_id: req.user.user_id,
    amount,
    reason: reason || null,
  });
  await Workflow.notify({
    userId: row.customer_id,
    type: 'payment_request',
    message: `Additional payment requested for ${refOf(row)}: ${peso(amount)}${reason ? ` — ${reason}` : ''}. Open Track to answer.`,
    requestId: row.request_id,
  });
  res.status(201).json({ paymentRequest: { id: pr.payment_request_id, amount, status: 'pending' } });
});

// POST /api/provider/service-requests/:requestId/progress  body: { step, notes? }
const updateJobProgress = asyncHandler(async (req, res) => {
  const { row } = await getProviderRequest(req);
  const step = String(req.body.step || '').trim();
  const allowedStages = stagesFor(row); // Shop-based vs Home-based steps
  if (!allowedStages.includes(step)) throw new ApiError(400, `Stage must be one of: ${allowedStages.join(', ')}`);

  await Workflow.addProgressUpdate({
    request_id: row.request_id,
    provider_id: req.user.user_id,
    step,
    notes: String(req.body.notes || '').trim() || null,
  });
  // The first pushed step starts the job.
  if (row.request_status === 'Approved') {
    await Request.update(row.request_number, { request_status: 'In Progress' });
  }
  // The last step finishes the job (same effect as POST .../complete) so the customer gets
  // "Proceed to Payment" whichever endpoint the provider app used.
  if (step === 'Completed' && row.request_status !== 'Completed') {
    await Request.update(row.request_number, { request_status: 'Completed' });
  }
  await Workflow.notify({
    userId: row.customer_id,
    type: step === 'Completed' ? 'job_completed' : 'progress_update',
    message:
      step === 'Completed'
        ? `${refOf(row)} is done! Open Track to proceed to payment.`
        : `${refOf(row)} update: ${STEP_LABELS[step] || step}.`,
    requestId: row.request_id,
  });
  res.status(201).json({ ok: true, step });
});

// POST /api/provider/service-requests/:requestId/complete
const completeJob = asyncHandler(async (req, res) => {
  const { row } = await getProviderRequest(req);
  if (row.request_status === 'Completed') throw new ApiError(409, 'This job is already completed');

  const updates = await Workflow.listProgressUpdates([row.request_id]);
  if (!updates.some((u) => u.step === 'Completed')) {
    await Workflow.addProgressUpdate({ request_id: row.request_id, provider_id: req.user.user_id, step: 'Completed' });
  }
  await Request.update(row.request_number, { request_status: 'Completed' });
  await Workflow.notify({
    userId: row.customer_id,
    type: 'job_completed',
    message: `${refOf(row)} is done! Open Track to proceed to payment.`,
    requestId: row.request_id,
  });
  res.json({ ok: true });
});

// ===================== PROVIDER DASHBOARD / JOBS / EARNINGS =====================

// Requests this provider is involved in, newest first, with their recipient rows.
const providerRequests = async (providerId, statuses) => {
  const recipients = await Request.listRecipientsForProvider(providerId, statuses);
  const rows = await Request.findByIds(recipients.map((r) => r.request_id));
  const byId = Object.fromEntries(rows.map((r) => [r.request_id, r]));
  return recipients
    .map((recipient) => ({ row: byId[recipient.request_id], recipient }))
    .filter((x) => x.row)
    .sort((a, b) => new Date(b.row.created_at) - new Date(a.row.created_at));
};

const toJobDto = (row, customer, updates, payments, quotation, paymentRequests) => {
  const stages = stagesFor(row); // Shop-based vs Home-based steps
  const doneSteps = (updates || []).map((u) => u.step);
  const lastIndex = doneSteps.reduce((max, step) => Math.max(max, stages.indexOf(step)), -1);
  const paidTotal = (payments || [])
    .filter((p) => p.status === 'paid')
    .reduce((sum, p) => sum + Number(p.amount || 0), 0);
  const quoteTotal = quotation ? quoteBreakdown(quotation).total : 0;
  const approvedExtras = (paymentRequests || [])
    .filter((p) => p.status === 'approved')
    .reduce((sum, p) => sum + Number(p.amount || 0), 0);
  const finalAmount = Math.round(Math.max(0, quoteTotal + approvedExtras - paidTotal) * 100) / 100;
  const repairCompleted = row.request_status === 'Completed';
  const isPaid = repairCompleted && finalAmount <= 0;
  // Finishing the repair and settling its balance are different milestones. Match customer Track:
  // completed-but-unpaid work stays Active; only a zero remaining balance moves it to Completed.
  const status = repairCompleted && isPaid ? 'Done' : row.request_status === 'Pending' ? 'Pending' : 'Active';
  const statusLabel = status === 'Done' ? 'Completed' : repairCompleted ? 'Pending Payment' : status;
  return {
    id: refOf(row),
    requestNumber: refOf(row),
    customerName: customer?.name || 'Customer',
    createdAt: row.created_at,
    category: row.category ?? null, // Categories dropdown on Active Jobs
    status,
    statusLabel,
    isPaid,
    finalAmount,
    aiSuggestion: row.ai_diagnosis?.status === 'done' ? row.ai_diagnosis.probableCause : null,
    aiConfidence: row.ai_diagnosis?.status === 'done' ? row.ai_diagnosis.confidencePercent ?? null : null,
    stages,
    // Stored value + the label the UI shows (Home-based "On the way" -> "Service Provider is on the way").
    stageOptions: stages.map((step) => ({ value: step, label: STEP_LABELS[step] || step })),
    serviceLocationType: locationTypeOf(row),
    started: lastIndex >= 0,
    currentStepIndex: Math.max(lastIndex, 0),
    currentStepLabel: lastIndex >= 0 ? stages[lastIndex] : 'Not started',
    progressPaymentPaid: paidTotal > 0,
    // Sum of what the customer has actually paid so far (the web Active Jobs card shows it).
    paidTotal,
  };
};

// GET /api/provider/dashboard
const getProviderDashboard = asyncHandler(async (req, res) => {
  const providerId = req.user.user_id;
  const involved = await providerRequests(providerId, ['sent', 'accepted', 'quoted']);

  const active = involved.filter(({ row }) => ['Approved', 'In Progress'].includes(row.request_status));
  const startOfMonth = new Date();
  startOfMonth.setDate(1);
  startOfMonth.setHours(0, 0, 0, 0);
  const thisMonth = involved.filter(({ recipient }) => new Date(recipient.sent_at) >= startOfMonth);
  const pending = involved.filter(({ recipient }) => recipient.status === 'sent');

  const [ratingMap, notifications, customerMap] = await Promise.all([
    Request.listRatingsForProviders([providerId]),
    Workflow.listNotifications(providerId, 5),
    Request.findUsersByIds(involved.map(({ row }) => row.customer_id)),
  ]);
  const rating = ratingMap[providerId] || null;
  const newest = active[0];

  res.json({
    appointmentHours: APPOINTMENT_HOURS,
    stats: {
      activeJobs: active.length,
      jobsThisMonth: thisMonth.length,
      rating: rating ? Math.round(rating.rating * 10) / 10 : null,
    },
    activeRepair: newest
      ? {
          requestId: refOf(newest.row),
          statusLabel: newest.row.request_status,
          customerName: customerMap[newest.row.customer_id]?.name || 'Customer',
          // Problem details shown under the title on the dashboard card.
          description: newest.row.description || '',
        }
      : null,
    notifications: notifications.map((n) => ({ id: n.notification_id, message: n.message, createdAt: n.created_at })),
    pendingRequests: pending.map(({ row }) => ({
      id: refOf(row),
      requestNumber: refOf(row),
      customerName: customerMap[row.customer_id]?.name || 'Customer',
      // Problem details shown under the title on the dashboard card.
      description: row.description || '',
    })),
  });
});

// GET /api/provider/jobs
const listJobs = asyncHandler(async (req, res) => {
  const involved = await providerRequests(req.user.user_id, ['accepted', 'quoted']);
  const requestIds = involved.map(({ row }) => row.request_id);
  const [customerMap, progressRows, paymentRows, paymentRequests, quotationRows] = await Promise.all([
    Request.findUsersByIds(involved.map(({ row }) => row.customer_id)),
    Workflow.listProgressUpdates(requestIds),
    // Reconcile checkouts here too, so a final payment moves the provider card to Completed promptly.
    Workflow.listPayments(requestIds).then(reconcilePendingPayments),
    Workflow.listPaymentRequests(requestIds),
    Request.listQuotationsForProvider(req.user.user_id, requestIds),
  ]);
  res.json({
    jobs: involved
      .filter(({ row, recipient }) =>
        recipient.status === 'accepted' &&
        hasPaidInitialPayment(paymentRows.filter((p) => p.request_id === row.request_id))
      )
      .map(({ row }) =>
        toJobDto(
          row,
          customerMap[row.customer_id],
          progressRows.filter((u) => u.request_id === row.request_id),
          paymentRows.filter((p) => p.request_id === row.request_id),
          quotationRows.find((q) => q.request_id === row.request_id),
          paymentRequests.filter((p) => p.request_id === row.request_id)
        )
      ),
  });
});

// GET /api/provider/jobs/:jobId
const getJob = asyncHandler(async (req, res) => {
  const { row } = await getProviderRequest(req);
  const updates = await Workflow.listProgressUpdates([row.request_id]);
  const stages = stagesFor(row);
  const lastIndex = updates.reduce((max, u) => Math.max(max, stages.indexOf(u.step)), -1);
  res.json({
    job: { id: refOf(row), stages, currentStage: lastIndex >= 0 ? stages[lastIndex] : '' },
  });
});

// PATCH /api/provider/jobs/:jobId/status  { stage, notes, attachments[]? } (multipart when files are attached)
// attachments = up to 5 photos / videos (the old single `photo` field still works). They are stored in the
// private request-photos bucket; progress_updates.attachments keeps [{ path, type, name }] and the
// customer sees them signed in GET /api/service-requests/:id/repair-details.
const updateJobStatus = asyncHandler(async (req, res) => {
  const { row } = await getProviderRequest(req);
  const stage = String(req.body.stage || '').trim();
  const allowedStages = stagesFor(row);
  if (!allowedStages.includes(stage)) throw new ApiError(400, `Stage must be one of: ${allowedStages.join(', ')}`);

  const files = [...(req.files?.attachments || []), ...(req.files?.photo || [])];
  const attachments = [];
  for (const file of files) {
    const path = await Request.uploadPhoto(req.user.user_id, file);
    attachments.push({
      path,
      type: file.mimetype.startsWith('video/') ? 'video' : 'image',
      name: file.originalname || null,
    });
  }

  await Workflow.addProgressUpdate({
    request_id: row.request_id,
    provider_id: req.user.user_id,
    step: stage,
    notes: String(req.body.notes || '').trim() || null,
    // Older readers still look at photo_path: keep the first photo there.
    photo_path: attachments.find((a) => a.type === 'image')?.path || null,
    attachments,
  });
  if (row.request_status === 'Approved') {
    await Request.update(row.request_number, { request_status: 'In Progress' });
  }
  if (stage === 'Completed' && row.request_status !== 'Completed') {
    await Request.update(row.request_number, { request_status: 'Completed' });
  }
  await Workflow.notify({
    userId: row.customer_id,
    type: 'progress_update',
    message: `${refOf(row)} update: ${STEP_LABELS[stage] || stage}.`,
    requestId: row.request_id,
  });
  res.json({ ok: true, stage, attachments: attachments.length });
});

// POST /api/provider/jobs/:jobId/additional-parts  { additionalCost, notes }
const notifyAdditionalParts = asyncHandler(async (req, res) => {
  const { row } = await getProviderRequest(req);
  const amount = Number(req.body.additionalCost);
  if (!Number.isFinite(amount) || amount <= 0) throw new ApiError(400, 'Enter a valid cost');
  const notes = String(req.body.notes || '').trim();

  const pr = await Workflow.addPaymentRequest({
    request_id: row.request_id,
    provider_id: req.user.user_id,
    amount,
    reason: notes || null,
  });
  await Workflow.notify({
    userId: row.customer_id,
    type: 'payment_request',
    message: `Additional parts for ${refOf(row)}: ${peso(amount)}${notes ? ` — ${notes}` : ''}. Open Track to answer.`,
    requestId: row.request_id,
  });
  res.status(201).json({ paymentRequest: { id: pr.payment_request_id, amount, status: 'pending' } });
});

// GET /api/provider/jobs/quotations
// The web keeps the original negotiation-only response. The mobile Jobs screen opts into all
// unsettled additional-parts requests so a sent/approved request stays visible through payment.
const listJobQuotations = asyncHandler(async (req, res) => {
  const providerId = req.user.user_id;
  const includePaymentRequests = ['1', 'true'].includes(String(req.query?.includePaymentRequests || '').toLowerCase());
  const paymentRequests = includePaymentRequests
    ? await Workflow.listActivePaymentRequests(providerId)
    : await Workflow.listNegotiatingPaymentRequests(providerId);
  const requestIds = [...new Set(paymentRequests.map((p) => p.request_id))];
  if (requestIds.length === 0) return res.json({ quotations: [] });

  const [rows, payments] = await Promise.all([
    Request.findByIds(requestIds),
    includePaymentRequests
      ? Workflow.listPayments(requestIds).then(reconcilePendingPayments)
      : Promise.resolve([]),
  ]);
  const byId = Object.fromEntries(rows.map((r) => [r.request_id, r]));
  const progress = additionalPaymentProgress(paymentRequests, payments);
  const visibleRequests = includePaymentRequests
    ? paymentRequests.filter((p) => p.status === 'pending' ||
      (p.status === 'approved' && !p.deferred_at && !additionalRequestIsSettled(p, progress)))
    : paymentRequests;
  const { providerDistanceTo } = require('./servicerequest_controllers'); // lazy: avoids a load-time cycle
  const [customerMap, distanceTo] = await Promise.all([
    Request.findUsersByIds(rows.map((r) => r.customer_id)),
    providerDistanceTo(providerId),
  ]);

  return res.json({
    quotations: visibleRequests
      .filter((p) => byId[p.request_id])
      .map((p) => {
        const row = byId[p.request_id];
        const negotiating = p.status === 'pending' && p.negotiation_status === 'requested';
        return {
          paymentRequestId: p.payment_request_id,
          jobId: refOf(row),
          requestNumber: refOf(row),
          customerName: customerMap[row.customer_id]?.name || 'Customer',
          createdAt: negotiating ? p.negotiated_at || p.created_at : p.created_at,
          category: row.category ?? null,
          distanceKm: distanceTo(row),
          status: p.status,
          negotiationStatus: p.negotiation_status || null,
          statusLabel: negotiating ? 'Price Negotiation' : p.status === 'approved' ? 'Awaiting Payment' : 'Waiting for Customer',
          amount: Number(p.amount || 0),
          originalAmount: Number(p.original_amount ?? p.amount),
          proposedAmount: p.proposed_amount != null ? Number(p.proposed_amount) : null,
          customerMessage: p.negotiation_message || '',
          providerNotes: p.reason || '',
        };
      }),
  });
});

// POST /api/provider/jobs/:jobId/payment-requests/:paymentRequestId/negotiation/accept
// POST /api/provider/jobs/:jobId/payment-requests/:paymentRequestId/negotiation/reject   { reason }
// accept: the additional payment becomes the customer's suggested amount and is approved (the customer
//         pays that amount in the "additional" payment stage).
// reject: the reason is sent to the customer; the original request stays pending so the customer can
//         still approve it, decline it, or negotiate again.
const answerJobNegotiation = (answer) =>
  asyncHandler(async (req, res) => {
    const { row } = await getProviderRequest(req);
    const pr = await Workflow.findPaymentRequest(req.params.paymentRequestId);
    if (!pr || pr.request_id !== row.request_id || pr.provider_id !== req.user.user_id) {
      throw new ApiError(404, 'Payment request not found');
    }
    if (pr.status !== 'pending' || pr.negotiation_status !== 'requested') {
      throw new ApiError(409, 'There is no open price negotiation on this request');
    }

    const users = await Request.findUsersByIds([req.user.user_id]);
    const providerName = users[req.user.user_id]?.name || 'The service provider';
    const now = new Date().toISOString();

    if (answer === 'accepted') {
      const agreed = Number(pr.proposed_amount);
      if (!Number.isFinite(agreed) || agreed <= 0) throw new ApiError(409, 'The customer did not suggest an amount');
      await Workflow.updatePaymentRequest(pr.payment_request_id, {
        original_amount: pr.original_amount ?? pr.amount,
        amount: agreed,
        status: 'approved',
        responded_at: now,
        negotiation_status: 'accepted',
        negotiation_responded_at: now,
      });
      await Workflow.notify({
        userId: row.customer_id,
        type: 'negotiation_accepted',
        message: `${providerName} accepted your suggested ${peso(agreed)} for ${refOf(row)}. The additional payment was updated.`,
        requestId: row.request_id,
      });
      return res.json({ ok: true, status: 'accepted', amount: agreed });
    }

    const reason = String(req.body.reason || '').trim();
    if (!reason) throw new ApiError(400, 'State a reason for rejection');
    if (reason.length > 500) throw new ApiError(400, 'Reasons are limited to 500 characters');
    await Workflow.updatePaymentRequest(pr.payment_request_id, {
      negotiation_status: 'rejected',
      negotiation_response: reason,
      negotiation_responded_at: now,
    });
    await Workflow.addMessage({
      request_id: row.request_id,
      sender_id: req.user.user_id,
      body: `I can't accept ${peso(pr.proposed_amount)} for the additional parts on ${refOf(row)}: ${reason}`,
      seen_by_customer: false,
      seen_by_provider: true,
    });
    await Workflow.notify({
      userId: row.customer_id,
      type: 'negotiation_rejected',
      message: `${providerName} declined your suggested ${peso(pr.proposed_amount)} for ${refOf(row)}: ${reason}. The original ${peso(pr.amount)} is still waiting for your answer.`,
      requestId: row.request_id,
    });
    return res.json({ ok: true, status: 'rejected' });
  });

// GET /api/provider/earnings
const getEarnings = asyncHandler(async (req, res) => {
  const providerId = req.user.user_id;
  const involved = await providerRequests(providerId, ['accepted', 'quoted']);
  const requestIds = involved.map(({ row }) => row.request_id);

  const [payments, paymentRequests, quotationLists, customerMap] = await Promise.all([
    Workflow.listPayments(requestIds),
    Workflow.listPaymentRequests(requestIds),
    Promise.all(involved.map(({ row }) => Request.listQuotations(row.request_id))),
    Request.findUsersByIds(involved.map(({ row }) => row.customer_id)),
  ]);

  const paymentsFor = (id) => payments.filter((x) => x.request_id === id);
  const prsFor = (id) => paymentRequests.filter((x) => x.request_id === id);

  const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const transactions = [];
  let pendingPayment = 0;

  involved.forEach(({ row }, i) => {
    const quote = quotationLists[i].find((q) => q.provider_id === providerId);
    const due =
      (quote ? Number(quote.labor_cost || 0) + Number(quote.parts_cost || 0) : 0) +
      prsFor(row.request_id)
        .filter((p) => p.status === 'approved')
        .reduce((sum, p) => sum + Number(p.amount || 0), 0);
    const paidRows = paymentsFor(row.request_id).filter((p) => p.status === 'paid');
    // The platform service fee is ServEase's, not the provider's: take each payment's fee portion out.
    const feeOf = feeSplit(quote, paidRows);
    const netOf = (p) => Number(p.amount || 0) - (feeOf.get(p.payment_id) || 0);
    const paid = paidRows.reduce((sum, p) => sum + netOf(p), 0);
    pendingPayment += Math.max(0, due - paid);
    paidRows.forEach((p) =>
      transactions.push({
        id: p.payment_id,
        requestNumber: refOf(row),
        customerName: customerMap[row.customer_id]?.name || 'Customer',
        date: p.created_at,
        amount: netOf(p),
      })
    );
  });

  transactions.sort((a, b) => new Date(b.date) - new Date(a.date));
  res.json({
    summary: {
      thisWeek: transactions.filter((t) => new Date(t.date) >= weekAgo).reduce((sum, t) => sum + t.amount, 0),
      pendingPayment,
    },
    transactions,
  });
});

// ===================== HISTORY DETAILS (customer + provider) =====================
// GET /api/service-requests/:requestId/history   (customer)  -> getCustomerHistoryDetails
// GET /api/provider/history                      (provider)  -> getProviderHistory
// GET /api/provider/history/:requestId           (provider)  -> getProviderHistoryDetails
// Everything on the mobile History screens comes from these. Nothing is hard-coded in the app.
const CLOSED_REQUEST_STATUSES = ['Declined', 'Rejected', 'Cancelled'];
const PAYMENT_STAGE_LABELS = { initial: 'Initial Payment', additional: 'Additional Payment', final: 'Final Payment' };
const round2 = (n) => Math.round(Number(n || 0) * 100) / 100;

const historyStatusLabel = (row, recipient) => {
  if (row.request_status === 'Cancelled') return 'Cancelled';
  if (CLOSED_REQUEST_STATUSES.includes(row.request_status) || recipient?.status === 'declined') return 'Declined';
  return row.request_status;
};

// Figma wording: customer "Provider arrived" / "Repair completed", provider "Arrived at location" / "Job completed".
const historyStepLabel = (step, audience) => {
  if (step === 'Arrived') return audience === 'provider' ? 'Arrived at location' : 'Provider arrived';
  if (step === 'Completed') return audience === 'provider' ? 'Job completed' : 'Repair completed';
  return STEP_LABELS[step] || step;
};

// [{ key, label, date }] - only steps that actually happened (they all carry a date).
const buildHistoryTimeline = ({ row, recipients, updates, quote, audience, statusLabel }) => {
  const provider = audience === 'provider';
  const steps = [{ key: 'received', label: 'Request received', date: row.created_at }];
  const accepted = recipients.find((r) => r.status === 'accepted');
  if (accepted) {
    steps.push({
      key: 'quotation',
      label: provider ? 'Quotation sent & approved' : 'Quotation approved',
      date: accepted.responded_at || quote?.created_at || null,
    });
  } else if (quote) {
    steps.push({ key: 'quotation', label: provider ? 'Quotation sent' : 'Quotation received', date: quote.created_at || null });
  }
  stagesFor(row).forEach((step) => {
    const hit = updates.find((u) => u.step === step);
    if (hit) steps.push({ key: step, label: historyStepLabel(step, audience), date: hit.created_at });
    else if (step === 'Completed' && row.request_status === 'Completed') {
      steps.push({ key: step, label: historyStepLabel(step, audience), date: row.updated_at });
    }
  });
  if (statusLabel === 'Declined' || statusLabel === 'Cancelled') {
    steps.push({ key: 'closed', label: statusLabel === 'Cancelled' ? 'Request cancelled' : 'Request declined', date: row.updated_at });
  }
  return steps.filter((s) => s.date);
};

// The provider's cut of what the customer paid: the platform fee portion of each payment comes off (same as getEarnings).
const providerHistoryEarnings = (quote, paidRows) => {
  const feeOf = feeSplit(quote, paidRows);
  const total = round2(paidRows.reduce((sum, p) => sum + Number(p.amount || 0), 0));
  const fee = round2(paidRows.reduce((sum, p) => sum + (feeOf.get(p.payment_id) || 0), 0));
  return {
    totalPayment: total,
    serviceFee: fee,
    // Fee is ServEase's % of the provider's own amount (pricing.js: 5%), so divide by what the provider keeps.
    serviceFeePercent: total - fee > 0 ? round2((fee / (total - fee)) * 100) : null,
    netEarnings: round2(total - fee),
  };
};

const paidPaymentsOf = (payments) => payments.filter((p) => p.status === 'paid');
const finalPaymentOf = (paidRows) => [...paidRows].reverse().find((p) => p.stage === 'final') || null;

// History shows the repair amount and platform fee separately. `amount` is the provider's
// portion of the stage, while `total` is the gross amount the customer paid for that stage.
const historyPaymentDtos = (quote, paidRows) => {
  const feeOf = feeSplit(quote, paidRows);
  return paidRows.map((p) => {
    const total = round2(p.amount);
    const serviceFee = round2(feeOf.get(p.payment_id));
    return {
      id: p.payment_id,
      stage: p.stage,
      label: PAYMENT_STAGE_LABELS[p.stage] || 'Payment',
      amount: round2(total - serviceFee),
      serviceFee,
      total,
      paidAt: p.created_at,
    };
  });
};

const reviewOf = (rating) =>
  rating ? { rating: Number(rating.rating), comment: rating.review || '', createdAt: rating.created_at || null } : null;

const historyProviderInfo = async (providerId) => {
  if (!providerId) return null;
  const [users, profile, ratings] = await Promise.all([
    Request.findUsersByIds([providerId]),
    Provider.findProfile(providerId),
    Request.listRatingsForProviders([providerId]),
  ]);
  const rating = ratings[providerId];
  return {
    id: providerId,
    name: users[providerId]?.name || profile?.company_name || 'Service provider',
    address: profile?.company_address || users[providerId]?.address || '',
    photo: profile ? await getProviderFileUrl(profile.profile_photo) : null,
    rating: rating ? Math.round(rating.rating * 10) / 10 : null,
  };
};

// ---- customer: one request, from "Request received" to the last payment ----
const getCustomerHistoryDetails = asyncHandler(async (req, res) => {
  const row = await getOwnedRequest(req);
  const [recipients, quotations, updates, payments, attachmentMap, rating] = await Promise.all([
    Request.listRecipients(row.request_id),
    Request.listQuotations(row.request_id),
    Workflow.listProgressUpdates([row.request_id]),
    Workflow.listPayments([row.request_id]).then(reconcilePendingPayments).catch(() => []),
    Request.attachmentsFor([row.request_id]),
    Workflow.findRatingForRequest(row.request_id).catch(() => null),
  ]);
  const providerId = pickProviderId(row, recipients);
  const quote = quotations.find((q) => q.provider_id === providerId) || quotations[0] || null;
  const statusLabel = historyStatusLabel(row, recipients.find((r) => r.provider_id === providerId));
  const paid = paidPaymentsOf(payments);
  const finalPayment = finalPaymentOf(paid);
  const paymentDtos = historyPaymentDtos(quote, paid);

  res.json({
    id: refOf(row),
    requestNumber: refOf(row),
    status: statusLabel,
    statusLabel,
    category: row.category,
    description: row.description || '',
    createdAt: row.created_at,
    attachments: attachmentMap[row.request_id] || [],
    provider: await historyProviderInfo(providerId),
    timeline: buildHistoryTimeline({ row, recipients, updates, quote, audience: 'customer', statusLabel }),
    payments: paymentDtos,
    serviceFee: round2(paymentDtos.reduce((sum, p) => sum + p.serviceFee, 0)),
    totalPaid: round2(paymentDtos.reduce((sum, p) => sum + p.total, 0)),
    // Receipt of the FINAL payment (what "View Receipt" shows); null until the final payment is paid.
    receipt: finalPayment ? await paymentReceipt(row, finalPayment) : null,
    review: reviewOf(rating),
    hasReviewed: Boolean(rating),
    canReview: row.request_status === 'Completed' && Boolean(finalPayment) && !rating && Boolean(providerId),
  });
});

// ---- provider: finished repairs (completed + fully paid) and closed ones (declined / cancelled) ----
// Ongoing jobs stay in Jobs / Active Repair, so they are not history yet.
const getProviderHistory = asyncHandler(async (req, res) => {
  const providerId = req.user.user_id;
  const involved = await providerRequests(providerId, ['accepted', 'declined']);
  const requestIds = involved.map(({ row }) => row.request_id);
  const [customerMap, progressRows, paymentRows, paymentRequests, quotationRows] = await Promise.all([
    Request.findUsersByIds(involved.map(({ row }) => row.customer_id)),
    Workflow.listProgressUpdates(requestIds),
    Workflow.listPayments(requestIds).then(reconcilePendingPayments),
    Workflow.listPaymentRequests(requestIds),
    Request.listQuotationsForProvider(providerId, requestIds),
  ]);

  const history = [];
  involved.forEach(({ row, recipient }) => {
    const mine = (list) => list.filter((x) => x.request_id === row.request_id);
    const quote = quotationRows.find((q) => q.request_id === row.request_id);
    const statusLabel = historyStatusLabel(row, recipient);
    const closed = statusLabel === 'Declined' || statusLabel === 'Cancelled';
    let earnings = {};
    if (!closed) {
      if (recipient.status !== 'accepted' || row.request_status !== 'Completed') return;
      const job = toJobDto(row, customerMap[row.customer_id], mine(progressRows), mine(paymentRows), quote, mine(paymentRequests));
      if (!job.isPaid) return;
      earnings = providerHistoryEarnings(quote, paidPaymentsOf(mine(paymentRows)));
    }
    history.push({
      id: refOf(row),
      requestNumber: refOf(row),
      customerName: customerMap[row.customer_id]?.name || 'Customer',
      category: row.category ?? null,
      status: statusLabel,
      statusLabel,
      createdAt: row.created_at,
      ...earnings,
    });
  });
  // Web History / dashboard History card: one row per finished request (the details screen holds the
  // repair, the payments and the customer's review). Amount = what the provider earned.
  const items = history.map((h) => ({
    id: h.id,
    requestNumber: h.requestNumber,
    type: 'request',
    title: h.category || 'Repair',
    category: h.category,
    customerName: h.customerName,
    date: h.createdAt,
    status: h.status,
    ...(h.netEarnings != null ? { amount: h.netEarnings } : {}),
  }));
  items.sort((a, b) => new Date(b.date) - new Date(a.date));
  res.json({ history, items });
});

// ---- provider: one repair, from the request to the customer's review ----
const getProviderHistoryDetails = asyncHandler(async (req, res) => {
  const providerId = req.user.user_id;
  const { row, recipient } = await getProviderRequest(req);
  const [customers, quotations, updates, payments, attachmentMap, rating] = await Promise.all([
    Request.findUsersByIds([row.customer_id]),
    Request.listQuotationsForProvider(providerId, [row.request_id]),
    Workflow.listProgressUpdates([row.request_id]),
    Workflow.listPayments([row.request_id]).then(reconcilePendingPayments).catch(() => []),
    Request.attachmentsFor([row.request_id]),
    Workflow.findRatingForRequest(row.request_id).catch(() => null),
  ]);
  const customer = customers[row.customer_id];
  const quote = quotations[0] || null;
  const statusLabel = historyStatusLabel(row, recipient);
  const paid = paidPaymentsOf(payments);
  const finalPayment = finalPaymentOf(paid);

  // Geocoding is an outside service: a failure just hides the "km away" label.
  let distanceKm = null;
  try {
    const { providerDistanceTo } = require('./servicerequest_controllers'); // lazy: avoids a load-time cycle
    distanceKm = (await providerDistanceTo(providerId))(row);
  } catch (err) {
    console.error('[history] distance lookup failed:', err.message);
  }

  res.json({
    id: refOf(row),
    requestNumber: refOf(row),
    status: statusLabel,
    statusLabel,
    category: row.category,
    description: row.description || '',
    createdAt: row.created_at,
    attachments: attachmentMap[row.request_id] || [],
    customer: {
      id: row.customer_id,
      name: customer?.name || 'Customer',
      address: customer?.address || '',
      photo: await getUserPhotoUrl(customer?.photo_url),
    },
    distanceKm,
    timeline: buildHistoryTimeline({ row, recipients: [recipient], updates, quote, audience: 'provider', statusLabel }),
    payments: historyPaymentDtos(quote, paid),
    ...(paid.length ? providerHistoryEarnings(quote, paid) : {}),
    receipt: finalPayment ? await paymentReceipt(row, finalPayment) : null,
    // null until the customer submits a rating / review (the app leaves that section blank).
    review: reviewOf(rating),
  });
});

// ===================== CONVERSATIONS (customer <-> provider chat) =====================
// One thread per service request. The conversation id IS the request reference
// ("SR-0007") — the mobile flow sends each request to a single provider.

// Requests the viewer can chat about + their role in each ('customer' | 'provider').
const conversationsFor = async (userId) => {
  const asCustomer = (await Request.listForCustomer(userId)).map((row) => ({ row, viewer: 'customer' }));
  const asProvider = (await providerRequests(userId, ['sent', 'accepted', 'quoted'])).map(({ row }) => ({
    row,
    viewer: 'provider',
  }));
  return [...asCustomer, ...asProvider];
};

// The other chat participant: for the customer it's the assigned/quoted provider,
// for the provider it's the customer.
const otherPartyOf = async (row, viewer) => {
  if (viewer === 'provider') {
    const users = await Request.findUsersByIds([row.customer_id]);
    const customer = users[row.customer_id];
    return {
      userId: row.customer_id,
      name: customer?.name || 'Customer',
      // users.photo_url is a private storage path; sign it so the app can render it.
      photoUrl: await getUserPhotoUrl(customer?.photo_url),
    };
  }
  const recipients = await Request.listRecipients(row.request_id);
  const providerId = pickProviderId(row, recipients);
  if (!providerId) return null;
  const [users, provider] = await Promise.all([
    Request.findUsersByIds([providerId]),
    Provider.findProfile(providerId),
  ]);
  return {
    userId: providerId,
    name: users[providerId]?.name || provider?.company_name || 'Service provider',
    // profile_photo is a private storage path; sign it so the app can render it.
    photoUrl: provider ? await getProviderFileUrl(provider.profile_photo) : null,
  };
};

const toMessageDto = (m, providerIdSet) => ({
  id: m.message_id,
  text: m.body,
  sender: providerIdSet.has(m.sender_id) ? 'provider' : 'customer',
  senderId: m.sender_id,
  createdAt: m.created_at,
});

// The status the chat's service request indicator shows, matching the customer's Track tabs:
// Pending (sent / quotation stage) -> Active (approved, in progress, or done but not yet paid) ->
// Completed (done and paid) | Closed (declined / cancelled).
const chatStatusFor = (row, payments) => {
  if (['Declined', 'Rejected', 'Cancelled'].includes(row.request_status)) return 'Closed';
  if (row.request_status === 'Completed') {
    const paidFinal = payments.some((p) => p.request_id === row.request_id && p.status === 'paid' && p.stage === 'final');
    return paidFinal ? 'Completed' : 'Active';
  }
  if (['Approved', 'In Progress'].includes(row.request_status)) return 'Active';
  return 'Pending';
};

// GET /api/conversations
const listConversations = asyncHandler(async (req, res) => {
  const entries = await conversationsFor(req.user.user_id);
  const requestIds = entries.map(({ row }) => row.request_id);
  const [messages, payments, deletions] = await Promise.all([
    Workflow.listMessagesForRequests(requestIds),
    Workflow.listPayments(requestIds),
    Workflow.listConversationDeletions(req.user.user_id, requestIds),
  ]);
  const deletedAtByRequest = Object.fromEntries(deletions.map((row) => [row.request_id, row.deleted_at]));
  const latestByRequest = {};
  messages.forEach((m) => {
    const deletedAt = deletedAtByRequest[m.request_id];
    // A deletion applies only to history that existed at that moment. A later
    // message starts a fresh visible history without restoring the old messages.
    if (!deletedAt || new Date(m.created_at) > new Date(deletedAt)) {
      latestByRequest[m.request_id] = m; // ordered by created_at - last one wins
    }
  });

  const conversations = [];
  for (const { row, viewer } of entries) {
    const latest = latestByRequest[row.request_id];
    // Also hide a deleted thread that had no messages. Undeleted empty threads
    // retain their existing behavior and can still be opened to start a chat.
    if (deletedAtByRequest[row.request_id] && !latest) continue;
    const other = await otherPartyOf(row, viewer);
    if (!other) continue; // request not sent to any provider yet - no one to chat with
    const unread = viewer === 'provider' ? latest && !latest.seen_by_provider : latest && !latest.seen_by_customer;
    conversations.push({
      id: refOf(row),
      participantId: other.userId, // the web MessagingWidget matches openChat() calls by this
      name: other.name,
      avatarUrl: other.photoUrl,
      lastMessage: latest ? latest.body : '',
      hasUnread: Boolean(unread && latest.sender_id !== req.user.user_id),
      jobTitle: row.category,
      // Service request indicator on each thread: "Request #SR-0007 · Active".
      requestNumber: refOf(row),
      requestStatus: chatStatusFor(row, payments),
      isOnline: false, // no presence system yet
    });
  }
  conversations.sort((a, b) => (a.id < b.id ? 1 : -1));
  res.json({ conversations });
});

// Loads the thread and proves the viewer is a participant. :id is "SR-0007".
const getConversation = async (req) => {
  const row = await Request.findByRequestNo(parseIdOr400(req.params.id));
  if (!row) throw new ApiError(404, 'Conversation not found');
  if (row.customer_id === req.user.user_id) return { row, viewer: 'customer' };
  const recipient = await Request.findRecipient(row.request_id, req.user.user_id);
  if (recipient) return { row, viewer: 'provider' };
  throw new ApiError(404, 'Conversation not found');
};

// GET /api/conversations/:id/messages  (also marks the thread read for the viewer)
const listMessages = asyncHandler(async (req, res) => {
  const { row, viewer } = await getConversation(req);
  const [messages, deletion] = await Promise.all([
    Workflow.listMessages(row.request_id),
    Workflow.findConversationDeletion(row.request_id, req.user.user_id),
  ]);
  const visibleMessages = deletion
    ? messages.filter((m) => new Date(m.created_at) > new Date(deletion.deleted_at))
    : messages;
  await Workflow.markMessagesSeen(row.request_id, viewer);

  const recipients = await Request.listRecipients(row.request_id);
  const providerIdSet = new Set(recipients.map((r) => r.provider_id));
  const payments = await Workflow.listPayments([row.request_id]);
  res.json({
    // The thread's service request, so the chat header can show the indicator wherever it was opened from.
    conversation: { id: refOf(row), requestNumber: refOf(row), status: chatStatusFor(row, payments), jobTitle: row.category },
    messages: visibleMessages.map((m) => toMessageDto(m, providerIdSet)),
  });
});

// DELETE /api/conversations/:id - delete this history for the signed-in user only.
// Never delete shared message rows: the other participant must retain their chat.
const deleteConversation = asyncHandler(async (req, res) => {
  const { row } = await getConversation(req);
  await Workflow.deleteConversationForUser(row.request_id, req.user.user_id);
  res.json({ ok: true });
});

// POST /api/conversations/:id/messages  { text }
const sendMessage = asyncHandler(async (req, res) => {
  const { row, viewer } = await getConversation(req);
  const text = String(req.body.text || '').trim();
  if (!text) throw new ApiError(400, 'Type a message first');
  if (text.length > 2000) throw new ApiError(400, 'Messages are limited to 2000 characters');

  const saved = await Workflow.addMessage({
    request_id: row.request_id,
    sender_id: req.user.user_id,
    body: text,
    seen_by_customer: viewer === 'customer',
    seen_by_provider: viewer === 'provider',
  });

  // Ping the other side (their Messages list shows the unread dot on next load).
  const other = await otherPartyOf(row, viewer);
  if (other) {
    const me = await Request.findUsersByIds([req.user.user_id]);
    await Workflow.notify({
      userId: other.userId,
      type: 'new_message',
      message: `${me[req.user.user_id]?.name || 'Someone'} sent you a message about ${refOf(row)}.`,
      requestId: row.request_id,
    });
  }

  const recipients = await Request.listRecipients(row.request_id);
  res.status(201).json({ message: toMessageDto(saved, new Set(recipients.map((r) => r.provider_id))) });
});

// ===================== DEVICES (FCM push registration) =====================

// POST /api/devices  { fcmToken, platform } — the mobile app calls this after login
// and whenever Firebase rotates the token.
const registerDevice = asyncHandler(async (req, res) => {
  const fcmToken = String(req.body.fcmToken || '').trim();
  if (!fcmToken) throw new ApiError(400, 'fcmToken is required');
  await Workflow.upsertDeviceToken(req.user.user_id, fcmToken, String(req.body.platform || 'android'));
  res.status(201).json({ ok: true });
});

// DELETE /api/devices  { fcmToken } — on logout, so this phone stops getting the
// signed-out account's pushes.
const unregisterDevice = asyncHandler(async (req, res) => {
  const fcmToken = String(req.body.fcmToken || '').trim();
  if (fcmToken) await Workflow.deleteDeviceToken(fcmToken);
  res.json({ ok: true });
});

// ===================== PROVIDER AVAILABILITY (dashboard calendar) =====================
// Stored 24-hour 'HH:00'. The web app reads the 12-hour-labelled map; the mobile
// app reads `slots` ('YYYY-MM-DDTHH:00' strings).

const to24h = (slot) => {
  const m = /^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i.exec(String(slot || '').trim());
  if (!m) return null;
  let h = Number(m[1]);
  if (/PM/i.test(m[3] || '') && h !== 12) h += 12;
  if (/AM/i.test(m[3] || '') && h === 12) h = 0;
  if (h > 23) return null;
  return `${String(h).padStart(2, '0')}:${m[2]}`;
};

const to12h = (slot24) => formatAppointmentSlot(slot24);

const availabilityPayload = (rows) => {
  const availability = {};
  const slots = [];
  rows.forEach((r) => {
    const date = String(r.date).slice(0, 10);
    (availability[date] ||= {})[to12h(r.slot)] = 'unavailable';
    slots.push(`${date}T${r.slot}`);
  });
  return { availability, slots };
};

// GET /api/providers/availability -> { availability: {...}, slots: [...] }
const getAvailability = asyncHandler(async (req, res) => {
  res.json(availabilityPayload(await Workflow.listUnavailableSlots(req.user.user_id)));
});

// PUT /api/providers/availability  { date, slot, status: 'unavailable' | 'available' }
const setAvailability = asyncHandler(async (req, res) => {
  const date = String(req.body.date || '').slice(0, 10);
  const slot = to24h(req.body.slot);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new ApiError(400, 'date must be YYYY-MM-DD');
  if (!slot) throw new ApiError(400, 'slot must be HH:00 or hh:00 AM/PM');

  await Workflow.setUnavailableSlot(req.user.user_id, date, slot, req.body.status !== 'available');
  res.json(availabilityPayload(await Workflow.listUnavailableSlots(req.user.user_id)));
});

// ===================== BROWSE PROVIDERS (customer Find screen) =====================

// Fallback "right now" for older clients: today's date and current hour slot in
// server-local time. Current mobile clients send their device-local date/slot instead.
const currentCalendarSlot = () => {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return {
    date: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`,
    slot: `${pad(now.getHours())}:00`,
  };
};

// Blocking every universal appointment slot marks the whole day unavailable.
// Profile working hours are independent and never alter this calendar grid.

// Ids of the providers unavailable in the customer's current calendar context: they
// marked the current date/hour slot unavailable, OR they blocked the whole of that day
// on the calendar (the dashboards' "Unavailable (all day)" state).
const calendarSlotFromQuery = (query = {}) => {
  const date = String(query.date || '').slice(0, 10);
  const slot = to24h(query.slot);
  // Older clients do not send a calendar context. Keep their existing behavior,
  // but use the customer's local calendar whenever a valid date/slot pair arrives.
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && slot ? { date, slot } : currentCalendarSlot();
};

const unavailableProviderIds = async (providerIds, calendar = currentCalendarSlot()) => {
  const { date, slot } = calendar;
  const rows = await Workflow.listUnavailableSlotsFor(providerIds, date);
  const blockedByProvider = new Map();
  rows.forEach((r) => {
    if (!blockedByProvider.has(r.provider_id)) blockedByProvider.set(r.provider_id, new Set());
    blockedByProvider.get(r.provider_id).add(to24h(String(r.slot).slice(0, 5)) || to24h(r.slot));
  });
  const unavailable = new Set();
  blockedByProvider.forEach((slots, providerId) => {
    if (slots.has(slot) || isWholeDayBlocked(slots)) unavailable.add(providerId);
  });
  return unavailable;
};

// Reviewer privacy: only the first letter (and the last two of longer words)
// stay readable — 'Marco Otea' -> 'M***o O*a'.
const maskNamePart = (part) => {
  if (part.length <= 1) return part;
  if (part.length <= 4) return part[0] + '*'.repeat(part.length - 1);
  return part[0] + '*'.repeat(part.length - 3) + part.slice(-2);
};
const maskReviewerName = (name) =>
  String(name || 'Customer').trim().split(/\s+/).map(maskNamePart).join(' ');

// Chips under "AI Summary Insights": mined from what reviewers actually wrote
// plus the AI sentiment label stored with each rating, falling back to the
// provider's stats when there are no comments to mine yet.
const deriveSummaryTags = (reviews, { rating, experienceYears }) => {
  const text = reviews.map((r) => (r.comment || '').toLowerCase()).join(' ');
  const tags = [];
  const analyzed = reviews.filter((r) => r.sentiment);
  if (analyzed.length > 0 && analyzed.filter((r) => r.sentiment === 'positive').length / analyzed.length >= 0.7) {
    tags.push('Positive Reviews');
  }
  if (/profession/.test(text)) tags.push('Professional');
  if (/on time|punctual|prompt/.test(text)) tags.push('Always on Time');
  if (/clean|neat|tidy/.test(text)) tags.push('Clean Work');
  if (/afford|fair price|reasonable/.test(text)) tags.push('Fair Pricing');
  if (/friendly|approachable|accommodat/.test(text)) tags.push('Friendly');
  if (/recommend/.test(text)) tags.push('Recommended');
  if (tags.length === 0) {
    if (rating != null && rating >= 4.5) tags.push('Highly Rated');
    if ((experienceYears ?? 0) >= 5) tags.push('Experienced');
  }
  return tags.slice(0, 4);
};

// GET /api/service-providers?category&search&available&sort -> { providers: [...] }
// Verified providers only. Category labels/keys map to one exact specialization so
// generic words such as "device" cannot make IT providers appear under Phone Device.
// available=true keeps only providers free right now; sort=rating (the default
// order) puts the highest rated first.
const normalizeBrowseCategory = (value) =>
  String(value || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

const BROWSE_CATEGORY_SPECIALIZATIONS = {
  'home repair': 'home repair services',
  'home repair services': 'home repair services',
  automotive: 'automotive services',
  'automotive services': 'automotive services',
  'it related': 'it related device repair',
  'it related devices': 'it related device repair',
  'it related device repair': 'it related device repair',
  'phone device': 'phone repair',
  'phone devices': 'phone repair',
  'phone repair': 'phone repair',
};

// Stable keys from GET /api/categories. A provider can have several specialization rows for
// one category, so map their primary specializations back to a deduplicated category list.
const PROVIDER_CATEGORY_OPTIONS = [
  { key: 'home-repair', label: 'Home Repair', specialization: 'home repair services' },
  { key: 'automotive', label: 'Automotive', specialization: 'automotive services' },
  { key: 'it-related-devices', label: 'IT-Related Devices', specialization: 'it related device repair' },
  { key: 'phone-device', label: 'Phone Device', specialization: 'phone repair' },
];

const providerCategories = (provider) => {
  const specializations = new Set((provider.specializations || []).map(normalizeBrowseCategory));
  return PROVIDER_CATEGORY_OPTIONS.filter((category) => specializations.has(category.specialization)).map(
    ({ key, label }) => ({ key, label })
  );
};

const browseProviders = asyncHandler(async (req, res) => {
  const search = String(req.query.search || '').trim().toLowerCase();
  const wantedCategory = String(req.query.category || '').trim();
  const onlyAvailable = String(req.query.available || '') === 'true';

  const providers = await Request.listVerifiedProviders();
  const providerIds = providers.map((p) => p.user_id);
  const [users, ratings, unavailable] = await Promise.all([
    Request.findUsersByIds(providerIds),
    Request.listRatingsForProviders(providerIds),
    unavailableProviderIds(providerIds, calendarSlotFromQuery(req.query)),
  ]);

  const normalizedCategory = normalizeBrowseCategory(wantedCategory);
  const wantedSpecialization = BROWSE_CATEGORY_SPECIALIZATIONS[normalizedCategory] || normalizedCategory;

  const matches = (p) => {
    const name = users[p.user_id]?.name || p.company_name || '';
    if (search) {
      const hay = [name, p.company_name, ...p.specializations].join(' ').toLowerCase();
      if (!hay.includes(search)) return false;
    }
    if (normalizedCategory && normalizedCategory !== 'all') {
      return p.specializations.some((specialization) =>
        normalizeBrowseCategory(specialization) === wantedSpecialization
      );
    }
    return true;
  };

  const list = [];
  for (const p of providers.filter(matches)) {
    if (p.user_id === req.user.user_id) continue;
    const rating = ratings[p.user_id];
    list.push({
      id: p.user_id,
      name: users[p.user_id]?.name || p.company_name || 'Service provider',
      specialty: p.specializations[0] || 'Service provider',
      specialities: p.specializations.join(', '),
      categories: providerCategories(p),
      verified: true,
      available: !unavailable.has(p.user_id),
      rating: rating ? Math.round(rating.rating * 10) / 10 : null,
      reviewCount: rating?.reviewCount || 0,
      experienceYears: p.years_of_experience ?? null,
      // Fall back to the provider's user-account address when no company address
      // was saved — same convention as recommendedForDraft / nearby providers.
      locationName: p.company_address || users[p.user_id]?.address || '',
      availabilitySchedule: p.availability || '',
      offersHomeServices: Boolean(p.offers_home_service),
      // How far (km) this provider travels for home service; null = not offered / not set.
      homeServiceRadiusKm: p.offers_home_service ? p.home_service_radius_km ?? null : null,
      photoUrl: await getProviderFileUrl(p.profile_photo),
    });
  }
  const result = onlyAvailable ? list.filter((p) => p.available) : list;
  result.sort((a, b) => (b.rating || 0) - (a.rating || 0));
  res.json({ providers: result });
});

// GET /api/service-providers/:id -> { provider: {...} }
// The Find screen's "View Profile" target (ProviderDetails.js): everything the
// browse card has, plus the full stats block and the masked review list.
const getProviderDetails = asyncHandler(async (req, res) => {
  const p = await Request.findVerifiedProviderById(String(req.params.id || '').trim());
  if (!p) throw new ApiError(404, 'Service provider not found');

  const [users, reviews, unavailable] = await Promise.all([
    Request.findUsersByIds([p.user_id]),
    Request.listReviewsForProvider(p.user_id),
    unavailableProviderIds([p.user_id], calendarSlotFromQuery(req.query)),
  ]);

  const values = reviews.map((r) => Number(r.rating)).filter(Number.isFinite);
  const reviewCount = values.length;
  const rating = reviewCount
    ? Math.round((values.reduce((sum, n) => sum + n, 0) / reviewCount) * 10) / 10
    : null;
  const positiveFeedbackPercent = reviewCount
    ? Math.round((values.filter((n) => n >= 4).length / reviewCount) * 100)
    : null;

  // AI sentiment breakdown of the reviews that have a label (migration 006).
  // Percentages over the analyzed reviews only, so unlabeled ones don't skew it.
  const sentimentCounts = { positive: 0, neutral: 0, negative: 0 };
  reviews.forEach((r) => {
    if (Object.prototype.hasOwnProperty.call(sentimentCounts, r.sentiment)) sentimentCounts[r.sentiment] += 1;
  });
  const analyzedCount = sentimentCounts.positive + sentimentCounts.neutral + sentimentCounts.negative;
  const sentimentSummary = analyzedCount
    ? {
        positive: Math.round((sentimentCounts.positive / analyzedCount) * 100),
        neutral: Math.round((sentimentCounts.neutral / analyzedCount) * 100),
        negative: Math.round((sentimentCounts.negative / analyzedCount) * 100),
      }
    : null;

  res.json({
    provider: {
      id: p.user_id,
      name: users[p.user_id]?.name || p.company_name || 'Service provider',
      photoUrl: await getProviderFileUrl(p.profile_photo),
      specialty: p.specializations[0] || 'Service provider',
      specialities: p.specializations.join(', '),
      categories: providerCategories(p),
      verified: true,
      available: !unavailable.has(p.user_id),
      experienceYears: p.years_of_experience ?? null,
      locationName: p.company_address || users[p.user_id]?.address || '',
      availabilitySchedule: p.availability || '',
      workplace: p.company_name || '',
      offersHomeServices: Boolean(p.offers_home_service),
      homeServiceRadiusKm: p.offers_home_service ? p.home_service_radius_km ?? null : null,
      rating,
      reviewCount,
      positiveFeedbackPercent,
      sentimentSummary,
      aiSummaryTags: deriveSummaryTags(reviews, { rating, experienceYears: p.years_of_experience }),
      reviews: reviews.map((r) => ({ ...r, reviewerName: maskReviewerName(r.reviewerName) })),
    },
  });
});

module.exports = {
  listNotifications,
  markNotificationRead,
  getUnreadNotificationCount,
  markNotificationsSeen,
  getProviderBadgeCounts,
  markProviderBadgeSeen,
  getActiveRepair,
  getCustomerHistory,
  getPaymentDue,
  getTracking,
  getRepairDetails,
  answerScheduleProposal,
  answerPaymentRequest,
  deferPaymentRequest,
  negotiatePaymentRequest,
  respondToQuotation,
  payForRequest,
  getPaymentStatus,
  paymongoWebhook,
  paymentReturn,
  rateRequest,
  acceptRequest,
  declineRequest,
  sendQuotation,
  proposeSchedule,
  requestAdditionalPayment,
  updateJobProgress,
  completeJob,
  getProviderDashboard,
  listJobs,
  getJob,
  updateJobStatus,
  notifyAdditionalParts,
  listJobQuotations,
  answerJobNegotiation,
  getEarnings,
  getCustomerHistoryDetails,
  getProviderHistory,
  getProviderHistoryDetails,
  listConversations,
  listMessages,
  sendMessage,
  deleteConversation,
  getAvailability,
  setAvailability,
  browseProviders,
  getProviderDetails,
  registerDevice,
  unregisterDevice,
};