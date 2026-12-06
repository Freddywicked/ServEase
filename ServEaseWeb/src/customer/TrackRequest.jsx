import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import CustomerSidebar from '../components/CustomerSidebar';
import { openChat } from '../components/MessagingWidget';
import {
  PaymentReceiptModal,
  STAGE_COPY,
  clearPendingReceipt,
  loadPendingReceipt,
} from './Payment';
import {
  answerPaymentRequest,
  answerScheduleProposal,
  deferPaymentRequest,
  getPaymentDue,
  getTrackingCards,
  negotiatePaymentRequest,
} from '../api/client';

/* =====================================================================================
   MY REQUESTS / TRACK REQUESTS (customer) — live data
   -------------------------------------------------------------------------------------
   One call (GET /api/service-requests/tracking) returns the cards grouped by tab:
   { sent, approved, ongoing, declined, done }. mapCard() below turns each backend
   card (cardType: diagnosis | quotation | schedule | payment | timeline | completed |
   declined) into the shape the card components render.

   Figma layout (Track / SR - SENT / SR - APPROVED):
     - Search bar + two dropdowns: "Categories" and "Status". The two filters are independent:
       a card is listed only when it passes the Status, the Category AND the search box.
     - Status: All | Pending | Active | Completed | Closed
         Pending   -> backend group "sent": initial quotations, requests waiting for a provider,
                      and approved quotations whose initial payment has not been paid
         Active    -> sub-tab "Quotations": additional payments waiting for the customer's answer
                      (backend group "approved"); sub-tab "On-going": backend group "ongoing"
         Completed -> backend group "done" (final payment settled)
         Closed    -> backend group "declined"
     - Categories: All | IT-Related Devices | Phone Devices | Automotive | Home.
       Filtering uses the category the backend sends on each card
       (card.serviceCategory / card.category / card.categoryName) — see pickCategory().

   Actions:
     schedule proposal     -> POST /api/service-requests/:id/schedule-proposals/:pid/accept|reject
     additional payment    -> POST /api/service-requests/:id/payment-requests/:pid/approve|reject
     negotiate             -> Negotiate modal -> POST .../payment-requests/:pid/negotiate
                              (counter-offer is posted to the chat + the provider is notified;
                              the payment request stays pending)
     quotation review      -> MyRequestDetails.jsx (/customer/requests/:requestId)
     final payment         -> Payment.jsx (/customer/requests/:requestId/payment)
     view repair details   -> ViewRepairDetails.jsx (/customer/requests/:requestId/repair-details):
                              every update the service provider pushes from Active Jobs (stage,
                              notes, images / videos). The cards refresh every 15 seconds.
   ===================================================================================== */

// How often the cards refresh by themselves, so provider updates (status, notes, photos)
// show up without a page reload.
const POLL_INTERVAL_MS = 15000;

// Backend groups (keys of the getTrackingCards() response).
const GROUP_ORDER = ['sent', 'approved', 'ongoing', 'done', 'declined'];

// Status dropdown (Figma): which backend groups each status shows.
const STATUS_OPTIONS = [
  { key: 'all', label: 'All' },
  { key: 'pending', label: 'Pending' },
  { key: 'active', label: 'Active' },
  { key: 'completed', label: 'Completed' },
  { key: 'closed', label: 'Closed' },
];
const STATUS_GROUPS = {
  all: GROUP_ORDER,
  pending: ['sent'],
  active: ['approved', 'ongoing'],
  completed: ['done'],
  closed: ['declined'],
};

// Sub-tabs shown under the "Active" status (Figma SR - APPROVED).
const ACTIVE_SUBTABS = [
  { key: 'approved', label: 'Quotations' },
  { key: 'ongoing', label: 'On-going' },
];

// Notifications deep-link here with ?tab=sent|approved|ongoing|declined|done.
const TAB_TO_VIEW = {
  sent: { status: 'pending' },
  approved: { status: 'active', sub: 'approved' },
  ongoing: { status: 'active', sub: 'ongoing' },
  done: { status: 'completed' },
  declined: { status: 'closed' },
};

// Categories dropdown (Figma).
const CATEGORY_OPTIONS = [
  { key: 'all', label: 'All' },
  { key: 'it', label: 'IT-Related Devices' },
  { key: 'phone', label: 'Phone Devices' },
  { key: 'automotive', label: 'Automotive' },
  { key: 'home', label: 'Home' },
];

// The category text the backend sends -> one of the dropdown keys above.
const categoryKeyOf = (text) => {
  const t = String(text || '').toLowerCase();
  if (!t) return '';
  if (/phone|mobile|smartphone/.test(t)) return 'phone';
  if (/auto|vehicle|\bcar\b|motor/.test(t)) return 'automotive';
  if (/home|plumb|carpent|electric|appliance|handyman/.test(t)) return 'home';
  if (/\bit\b|it-related|computer|laptop|device/.test(t)) return 'it';
  return '';
};

const pickCategory = (card) =>
  card.serviceCategory ?? card.category ?? card.categoryName ?? card.category_name ?? '';

const PLACEHOLDER_TIME = 'MM/DD/YY 00:00 AM';

// ISO timestamp -> "06/27/26 10:00 AM" (falls back to the placeholder when empty).
const formatDateTime = (iso) => {
  if (!iso) return PLACEHOLDER_TIME;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return PLACEHOLDER_TIME;
  const date = d.toLocaleDateString('en-US', { month: '2-digit', day: '2-digit', year: '2-digit' });
  const time = d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
  return `${date} ${time}`;
};

// Step time shown under a tracking step (Figma: "Jun 24 9:12 AM").
const formatStepTime = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const date = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
  return `${date} ${time}`;
};

// The backend timeline is a list of { label, timestamp, description, subtext?, done } and already
// matches the request's service location type, so the labels are shown as sent:
//   Shop-based: Assessing / Repairing / Quality Checking / Completed
//   Home-based: Preparing / Service Provider is on the way / Arrived at the Customer's location / Completed
// Indicator flow (see Figma):
//  - a step stays grey ('pending') until the service provider updates it, then it is blue
//    with a check ('done');
//  - the last step, "Completed", is a darker grey ('completed') until the customer has paid
//    the remaining balance. While unpaid, Home-based shows the time the provider finished and
//    Shop-based reads "Payment Pending"; after payment it turns blue like the other steps.
const mapTimeline = (steps, isPaid, locationType) =>
  steps.map((s, i) => {
    const isLast = i === steps.length - 1;
    const stamp = s.timestamp ? formatStepTime(s.timestamp) : '';
    if (isLast) {
      if (s.done && isPaid) return { label: s.label, time: stamp, state: 'done' };
      return {
        label: s.label,
        time: s.done ? (locationType === 'home' ? stamp : 'Payment Pending') : '',
        state: 'completed',
      };
    }
    return {
      label: s.label,
      time: s.done ? s.subtext || stamp : '',
      state: s.done ? 'done' : 'pending',
    };
  });

// Turns one backend tracking card (see getTrackingCards in api/client.js) into the
// shape the card components below render. `tab` is the group the card came from.
export const mapCard = (tab) => (card) => {
  const base = {
    cardId: card.id, // unique per card (a request can have several cards)
    id: card.requestNumber || card.requestId,
    status: tab,
    providerId: card.providerId,
    providerName: card.providerName,
    category: pickCategory(card),
    locationType: card.serviceLocationType === 'home' ? 'home' : 'shop',
  };
  switch (card.cardType) {
    case 'quotation':
      return {
        ...base,
        // Initial quotations stay in Pending, matching mobile. Active > Quotations is reserved
        // for additional-payment cards supplied by the backend's "approved" group.
        kind: 'quotation',
        badge: card.statusLabel || 'Approve Quote?',
        quotation: {
          reason: card.notes || '',
          items: [
            // Labor, Parts (0.00 when the provider set no price) and the platform Service Fee.
            { label: 'Labor Cost', amount: card.laborCost },
            { label: 'Parts Cost', amount: card.partsCost ?? 0 },
            { label: 'Service Fee', amount: card.serviceFee ?? 0 },
          ],
          total: card.total,
        },
      };
    case 'schedule':
      return {
        ...base,
        kind: 'schedule',
        badge: card.statusLabel || 'New Schedule',
        schedule: {
          proposalId: card.proposalId,
          dateTime: formatDateTime(card.scheduledAt),
          reason: card.reason || '',
        },
      };
    case 'payment':
      return {
        ...base,
        kind: 'additional_payment',
        badge: card.statusLabel || 'In progress',
        additionalPayment: {
          paymentRequestId: card.paymentRequestId,
          amount: card.paymentAmount,
          note: card.paymentReason || '',
          paymentStatus: card.paymentStatus || 'pending',
          canNegotiate: card.canNegotiate !== false,
          negotiationStatus: card.negotiationStatus || null,
          proposedAmount: card.proposedAmount ?? null,
        },
      };
    case 'timeline':
      return {
        ...base,
        kind: 'progress',
        badge: card.statusLabel || 'In progress',
        finalPayment: card.total,
        isPaid: false,
        initialPaymentPaid: card.initialPaymentPaid !== false,
        awaitingPayment: card.initialPaymentPaid === false,
        deferredAdditionalAmount: Number(card.deferredAdditionalAmount || 0),
        timeline: mapTimeline(card.timeline || [], false, base.locationType),
      };
    case 'completed': {
      // Provider marked the job completed. It is only finished (Completed status) once the
      // customer paid the remaining balance; until then it stays Active > On-going with
      // "Proceed to Payment".
      const isPaid = Boolean(card.isPaid ?? card.paid ?? card.paymentStatus === 'paid');
      return {
        ...base,
        status: isPaid ? 'done' : 'ongoing',
        kind: 'progress',
        badge: isPaid ? 'Completed' : 'In progress',
        finalPayment: card.finalAmount,
        isPaid,
        initialPaymentPaid: true,
        // A paid job never offers "Proceed to Payment" again.
        awaitingPayment: !isPaid,
        deferredAdditionalAmount: Number(card.deferredAdditionalAmount || 0),
        timeline: mapTimeline(card.timeline || [], isPaid, base.locationType),
      };
    }
    case 'declined':
      return {
        ...base,
        kind: 'summary',
        badge: card.statusLabel || 'Declined',
        declinedReason: card.reason || null,
        // Who closed it and how: the customer declined the quotation / cancelled, or the provider did.
        closedBy: card.closedBy || 'provider',
        closedAction: card.closedAction || 'declined',
      };
    case 'diagnosis':
    default:
      return {
        ...base,
        kind: 'summary',
        badge: card.statusLabel || 'Pending',
        probableCause: card.probableCause || null,
        confidence: card.confidencePercent ?? null,
      };
  }
};

const formatAmount = (n) =>
  Number(n || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// Everything on a card that the search box looks at.
const searchText = (r) =>
  [
    r.id,
    r.providerName,
    r.category,
    r.badge,
    r.probableCause,
    r.declinedReason,
    r.quotation?.reason,
    r.schedule?.reason,
    r.schedule?.dateTime,
    r.additionalPayment?.note,
    ...(r.timeline || []).map((s) => s.label),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

/* ------------------------------------ small UI parts ------------------------------------ */

// Status pill at the top-right of a card (Figma: Pending #DAC855, Approve Quote? #BB8157,
// In progress #577FBB).
const PILL_COLORS = {
  pending: '#DAC855',
  quotation: '#BB8157',
  progress: '#577FBB',
  completed: '#167713',
  declined: '#C62828',
};

const pillColorOf = (request) => {
  if (request.kind === 'quotation' || request.kind === 'schedule') return PILL_COLORS.quotation;
  if (request.kind === 'additional_payment') return PILL_COLORS.progress;
  if (request.kind === 'progress') {
    return request.status === 'done' ? PILL_COLORS.completed : PILL_COLORS.progress;
  }
  return request.status === 'declined' ? PILL_COLORS.declined : PILL_COLORS.pending;
};

function Pill({ children, color }) {
  return (
    <span
      className="-mr-[6px] inline-flex h-[24px] min-w-[85px] flex-none items-center justify-center whitespace-nowrap rounded-[20px] border border-[#B1A8A8] px-4 font-[Quicksand] text-[14px] font-medium leading-[24px] text-white"
      style={{ backgroundColor: color }}
    >
      {children}
    </span>
  );
}

// Outlined white button (Message, Proceed to Payment, Find Service Provider).
function OutlineButton({ children, onClick, className = '' }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`box-border h-[31px] min-w-[90px] cursor-pointer rounded-[10px] border border-[#B1A8A8] bg-[#FFFDFD] px-5 font-[Inter] text-[12px] font-bold leading-[20px] text-[#414141] hover:bg-[#F3F3F3] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#0255AF] ${className}`}
    >
      {children}
    </button>
  );
}

// Gradient "View" button (Figma Rectangle 3521: 110x30, #04A5A5 -> #0255AF, white bold 12px).
function GradientButton({ children, onClick, className = '' }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{ background: 'linear-gradient(270deg, #04A5A5 0%, #0255AF 100%)' }}
      className={`box-border h-[30px] w-[110px] cursor-pointer rounded-[10px] border border-[#B1A8A8] p-0 font-[Inter] text-[12px] font-bold leading-[20px] text-white hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#0255AF] ${className}`}
    >
      {children}
    </button>
  );
}

// Filled 100x30 action buttons (Figma: Approve #167713, Negotiate #DEBF6A, Decline #C62828).
const ACTION_COLORS = {
  approve: 'bg-[#167713] hover:bg-[#126010]',
  negotiate: 'bg-[#DEBF6A] hover:bg-[#CFAF55]',
  decline: 'bg-[#C62828] hover:bg-[#A82020]',
};

function ActionButton({ children, onClick, tone }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`box-border h-[30px] w-[100px] cursor-pointer rounded-[10px] border border-[#B1A8A8] font-[Inter] text-[12px] font-bold leading-[20px] text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#0255AF] ${ACTION_COLORS[tone]}`}
    >
      {children}
    </button>
  );
}

function CardShell({ children, onClick, label, padding = 'px-[22px] pb-4 pt-[12px]' }) {
  const clickable = typeof onClick === 'function';
  return (
    <article
      onClick={onClick}
      onKeyDown={clickable ? (e) => (e.key === 'Enter' || e.key === ' ') && onClick() : undefined}
      role={clickable ? 'button' : undefined}
      tabIndex={clickable ? 0 : undefined}
      aria-label={clickable ? label : undefined}
      className={`box-border w-full rounded-[10px] border border-[#818080] bg-white ${padding} ${
        clickable ? 'cursor-pointer hover:bg-[#FAFCFF]' : ''
      }`}
    >
      {children}
    </article>
  );
}

function CardTitle({ id, large = false }) {
  return (
    <h3
      className={`m-0 font-[Inter] font-bold text-[#292727] ${
        large ? 'text-[16px] leading-[27px]' : 'text-[15px] leading-[26px]'
      }`}
    >
      Request #{id}
    </h3>
  );
}

function Divider({ className = '' }) {
  return <div className={`border-t border-black/40 ${className}`} />;
}

// Figma: updated by the provider = #577FBB + check; every other step = #414141. The last step
// ("completed" state) stays dark until the customer has paid the balance.
function StepDot({ state }) {
  const base = 'flex h-[26px] w-[26px] flex-none items-center justify-center rounded-full';
  if (state === 'done') {
    return (
      <span className={`${base} bg-[#577FBB]`}>
        <Check size={13} strokeWidth={3} color="#FFEFEF" />
      </span>
    );
  }
  return <span className={`${base} bg-[#414141]`} />;
}

function Timeline({ steps }) {
  return (
    <ol className="m-0 mt-3 list-none p-0">
      {steps.map((step) => (
        <li key={step.label} className="mb-[17px] flex items-start gap-3">
          <StepDot state={step.state} />
          <div>
            <p
              className={`m-0 font-[Inter] text-[12px] font-bold leading-[20px] ${
                step.state === 'pending' ? 'text-[#191818]' : step.state === 'completed' ? 'text-[#7C7A79]' : 'text-[#191818]'
              }`}
            >
              {step.label}
            </p>
            {step.time ? (
              <p className="m-0 font-[Inter] text-[11px] leading-[19px] text-[#5B5959]">{step.time}</p>
            ) : null}
          </div>
        </li>
      ))}
    </ol>
  );
}

/* ------------------------------------ filter controls ------------------------------------ */

// Figma "Categories" / "Status" dropdown: 173x49, 14px radius, list drops down from the
// control. `value` null = nothing picked yet, so the placeholder label shows.
function FilterDropdown({ placeholder, options, value, onChange }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  // Close when clicking outside or pressing Escape.
  useEffect(() => {
    if (!open) return undefined;
    const onMouseDown = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const selected = options.find((o) => o.key === value);

  return (
    <div ref={ref} className={`relative h-[49px] w-[173px] flex-none ${open ? 'z-30' : ''}`}>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={placeholder}
        onClick={() => setOpen((o) => !o)}
        className="relative z-10 box-border flex h-full w-full cursor-pointer items-center justify-between rounded-[14px] border border-[#7E7A7A] bg-white px-5 text-left font-[Inter] text-[14px] font-semibold leading-[24px] tracking-[-0.3125px] text-[#484040]"
      >
        <span className="truncate">{selected ? selected.label : placeholder}</span>
        <ChevronDown
          size={16}
          strokeWidth={2.5}
          color="#000"
          className={`ml-2 flex-none transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <ul
          role="listbox"
          aria-label={placeholder}
          className="absolute left-0 top-[36px] z-0 m-0 box-border flex w-full list-none flex-col gap-[7px] rounded-b-[14px] rounded-t-[1px] border border-[#B4A9A9] bg-white px-5 pb-[10px] pt-[26px]"
        >
          {options.map((option) => (
            <li key={option.key} role="option" aria-selected={option.key === value}>
              <button
                type="button"
                onClick={() => {
                  onChange(option.key);
                  setOpen(false);
                }}
                className={`block h-[24px] w-full cursor-pointer truncate border-none bg-transparent p-0 text-left font-[Inter] text-[14px] leading-[24px] tracking-[-0.3125px] text-[#484040] hover:text-[#005FCA] ${
                  option.key === value ? 'font-semibold' : 'font-medium'
                }`}
              >
                {option.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ------------------------------------ request cards ------------------------------------ */

// "Pending" (sent) and "Closed" (declined) — AI probable cause + confidence
function SummaryCard({ request, onFindProvider }) {
  const declined = request.status === 'declined';
  return (
    <CardShell padding="px-[22px] pb-[19px] pt-[12px]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <CardTitle id={request.id} large />
          <p className="m-0 font-[Inter] text-[14px] leading-[17px] text-[#484040]">
            sent to <strong>{request.providerName}</strong>
          </p>
        </div>
        <div className="mt-[5px]">
          <Pill color={pillColorOf(request)}>{request.badge}</Pill>
        </div>
      </div>

      <Divider className="mt-2" />

      {declined ? (
        <>
          <p className="m-0 mt-[13px] font-[Inter] text-[13px] leading-[16px] text-[#484040]">
            {request.closedBy === 'customer'
              ? request.closedAction === 'cancelled'
                ? 'Cancelled by you'
                : 'You declined the quotation'
              : request.closedAction === 'cancelled'
                ? 'Cancelled by the service provider'
                : 'Declined by the service provider'}
          </p>
          {(request.declinedReason || request.closedBy !== 'customer') && (
            <p className="m-0 mt-2 font-[Inter] text-[20px] font-bold leading-[24px] text-[#484040]">
              {request.declinedReason || 'No reason given.'}
            </p>
          )}
          <div className="mt-3 flex justify-end">
            <OutlineButton onClick={onFindProvider}>Find Service Provider</OutlineButton>
          </div>
        </>
      ) : (
        <>
          <p className="m-0 mt-[13px] font-[Inter] text-[13px] leading-[16px] text-[#484040]">
            Probable Cause
          </p>
          <p className="m-0 mt-2 font-[Inter] text-[20px] font-bold leading-[24px] text-[#484040]">
            {request.probableCause || 'Waiting for the provider to review the request'}
          </p>
          {request.probableCause && request.confidence != null && (
            <p className="m-0 mt-[6px] font-[Inter] text-[13px] font-bold leading-[16px] text-[#5F5A5A]">
              {request.confidence}% AI Confidence based on similar reported cases
            </p>
          )}
        </>
      )}
    </CardShell>
  );
}

// "Active > Quotations" — provider sent a quotation (click to review it)
function QuotationCard({ request, onOpen }) {
  const { quotation } = request;
  return (
    <CardShell
      onClick={onOpen}
      label={`Review quotation for request ${request.id}`}
      padding="px-5 pb-4 pt-[10px]"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <CardTitle id={request.id} />
          <p className="m-0 font-[Inter] text-[14px] leading-[24px] text-[#5B5959]">
            {request.providerName} sent a quotation
          </p>
        </div>
        <Pill color={pillColorOf(request)}>{request.badge}</Pill>
      </div>

      <div className="mt-[2px]">
        {quotation.items.map((item) => (
          <div
            key={item.label}
            className="flex justify-between font-[Inter] text-[12px] leading-[20px]"
          >
            <span className="font-bold text-[#191818]">{item.label}</span>
            <span className="text-[#5B5959]">{formatAmount(item.amount)}</span>
          </div>
        ))}
        <Divider className="my-1" />
        <div className="flex justify-between font-[Inter] text-[12px] font-bold leading-[20px]">
          <span className="text-[#191818]">Total</span>
          <span className="text-[#5B5959]">{formatAmount(quotation.total)}</span>
        </div>
      </div>
    </CardShell>
  );
}

// "Active > Quotations" — provider proposed a new schedule
function ScheduleCard({ request, onAccept, onReject }) {
  const { schedule } = request;
  return (
    <CardShell padding="px-5 pb-4 pt-[10px]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <CardTitle id={request.id} />
          <p className="m-0 font-[Inter] text-[14px] leading-[24px] text-[#5B5959]">
            {request.providerName} sent a new schedule
          </p>
        </div>
        <Pill color={pillColorOf(request)}>{request.badge}</Pill>
      </div>
      <p className="m-0 mt-3 text-center font-[Inter] text-[14px] font-bold leading-[24px] text-[#292727]">
        {schedule.dateTime}
      </p>
      <p className="m-0 mt-2 font-[Inter] text-[12px] font-bold leading-[20px] text-[#191818]">
        Reason for New Schedule
      </p>
      <p className="m-0 font-[Inter] text-[12px] leading-[20px] text-[#5B5959]">
        {schedule.reason}
      </p>
      <div className="mt-3 flex justify-end gap-[9px]">
        <ActionButton tone="approve" onClick={onAccept}>Accept</ActionButton>
        <ActionButton tone="decline" onClick={onReject}>Reject</ActionButton>
      </div>
    </CardShell>
  );
}

// "Active > On-going" — provider asks for an additional payment
function AdditionalPaymentCard({
  request,
  onApprove,
  onPayNow,
  onPayLater,
  onNegotiate,
  onDecline,
  onMessage,
}) {
  const { additionalPayment } = request;
  const awaitingPayment = additionalPayment.paymentStatus === 'approved';
  const negotiationAnswered = ['accepted', 'rejected'].includes(additionalPayment.negotiationStatus);
  return (
    <CardShell padding="px-[22px] pb-3 pt-[10px]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <CardTitle id={request.id} />
          <p className="m-0 font-[Inter] text-[14px] leading-[22px] text-[#5B5959]">
            {request.providerName}
          </p>
        </div>
        <Pill color={pillColorOf(request)}>{request.badge}</Pill>
      </div>

      <div className="mt-[6px] box-border flex items-center justify-between gap-4 rounded-[10px] border border-[#B1A8A8] bg-[#FFFED3] px-3 py-2">
        <div className="min-w-0">
          <p className="m-0 font-[Inter] text-[12px] font-bold leading-[20px] text-[#BB8157]">
            {awaitingPayment ? 'Additional payment approved' : 'Additional payment needed'}
          </p>
          <p className="m-0 font-[Inter] text-[10px] leading-[17px] text-[#292727]">
            {additionalPayment.note}
          </p>
        </div>
        <div className="flex-none text-center">
          <p className="m-0 font-[Inter] text-[14px] font-bold leading-[24px] text-[#292727]">
            ₱ {Number(additionalPayment.amount || 0).toLocaleString('en-PH')}
          </p>
          <p className="m-0 font-[Inter] text-[10px] leading-[17px] text-[#292727]">
            {awaitingPayment ? 'awaiting payment' : 'due for approval'}
          </p>
        </div>
      </div>
      {negotiationAnswered && (
        <p className="m-0 mt-2 font-[Inter] text-[12px] font-bold text-[#5B5959]">
          Negotiation {additionalPayment.negotiationStatus === 'accepted' ? 'approved' : 'declined'} by the service provider.
        </p>
      )}

      <div className="mt-[10px] flex flex-wrap justify-end gap-[9px]">
        {awaitingPayment ? (
          <>
            <ActionButton tone="approve" onClick={onPayNow}>Pay Now</ActionButton>
            <ActionButton tone="negotiate" onClick={onPayLater}>Pay Later</ActionButton>
          </>
        ) : (
          <>
            <ActionButton tone="approve" onClick={onApprove}>Approve</ActionButton>
            {additionalPayment.canNegotiate && !negotiationAnswered && (
              <ActionButton tone="negotiate" onClick={onNegotiate}>Negotiate</ActionButton>
            )}
            <ActionButton tone="decline" onClick={onDecline}>Decline</ActionButton>
          </>
        )}
      </div>

      <Divider className="mt-3" />
      <div className="mt-[10px] flex justify-end">
        <OutlineButton onClick={onMessage}>Message</OutlineButton>
      </div>
    </CardShell>
  );
}

// "Active > On-going" and "Completed" — progress timeline (View opens the repair details)
function ProgressCard({ request, onPayFinal, onView, onMessage }) {
  return (
    <CardShell padding="px-[22px] pb-3 pt-[10px]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <CardTitle id={request.id} />
          <p className="m-0 font-[Inter] text-[14px] leading-[22px] text-[#5B5959]">
            {request.providerName}
          </p>
        </div>
        <Pill color={pillColorOf(request)}>{request.badge}</Pill>
      </div>

      <Timeline steps={request.timeline} />
      {request.deferredAdditionalAmount > 0 && (
        <p className="m-0 mt-2 font-[Inter] text-[12px] leading-[18px] text-[#5B5959]">
          ₱{formatAmount(request.deferredAdditionalAmount)} additional payment will be added to your final payment.
        </p>
      )}

      <Divider />
      <div className="mt-[10px] flex flex-wrap justify-end gap-2">
        {request.awaitingPayment && (
          <OutlineButton onClick={onPayFinal}>
            {request.initialPaymentPaid === false ? 'Pay Initial Payment' : 'Proceed to Payment'}
          </OutlineButton>
        )}
        <GradientButton onClick={onView}>View</GradientButton>
        <OutlineButton onClick={onMessage} className="!h-[30px] !w-[110px]">
          Message
        </OutlineButton>
      </div>
    </CardShell>
  );
}

/* ------------------------------------ modals ------------------------------------ */
// Built from the Figma frames: "SR - ONGOINGaCEEPT" (Additional Payment Approved),
// "SR - pricenego" (Request a Price Negotiation) and "SR - ongoingrejection"
// (Warning! + Reason for rejection). Overlay rgba(0,0,0,0.35), radius 10, X top-right.

function ModalFrame({ titleId, onClose, widthClass, bordered = false, closeClass, locked = false, children }) {
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !locked) onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose, locked]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !locked) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`relative box-border w-full rounded-[10px] bg-white ${
          bordered ? 'border border-[#818080]' : ''
        } ${widthClass}`}
      >
        <button
          type="button"
          aria-label="Close"
          onClick={onClose}
          disabled={locked}
          className={`absolute flex cursor-pointer items-center justify-center border-none bg-transparent p-0 ${closeClass}`}
        >
          <X size={22} strokeWidth={2.5} color="#000" />
        </button>
        {children}
      </div>
    </div>
  );
}

// Figma gradient button (#0255AF -> #04A5A5, white bold 12px, radius 10).
function ModalGradientButton({ children, onClick, type = 'button', disabled = false, className = '' }) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      style={{ background: 'linear-gradient(90deg, #0255AF 0%, #04A5A5 100%)' }}
      className={`box-border h-[47px] cursor-pointer rounded-[10px] border border-[#B1A8A8] font-[Inter] text-[12px] font-bold leading-[20px] text-white hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#0255AF] disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:brightness-100 ${className}`}
    >
      {children}
    </button>
  );
}

const MODAL_FIELD =
  'box-border block w-full rounded-[10px] border border-[#B1A8A8] bg-[#FFFDFD] font-[Inter] text-[14px] text-[#292727] outline-none focus-visible:border-[#0255AF] focus-visible:ring-1 focus-visible:ring-[#0255AF]';

// "Additional Payment Approved" — Proceed to Payment / Pay Later (Figma 424x344).
function AdditionalPaymentApprovedModal({ request, busy, error, onClose, onPayNow, onPayLater }) {
  return (
    <ModalFrame
      titleId="payment-approved-title"
      onClose={onClose}
      locked={busy}
      widthClass="max-w-[424px]"
      closeClass="right-[22px] top-[22px]"
    >
      <div className="flex min-h-[344px] flex-col items-center px-6 pb-8 pt-[52px] text-center">
        <h2
          id="payment-approved-title"
          className="m-0 font-[Inter] text-[20px] font-bold leading-[34px] text-[#414141]"
        >
          Additional Payment Approved
        </h2>
        <p className="sr-only">Request #{request.id}</p>
        <ModalGradientButton onClick={onPayNow} disabled={busy} className="mt-[44px] w-[195px]">
          Proceed to Payment
        </ModalGradientButton>
        <ModalGradientButton onClick={onPayLater} disabled={busy} className="mt-[28px] w-[195px]">
          Pay Later
        </ModalGradientButton>
        {error && (
          <p role="alert" className="m-0 mt-4 font-[Inter] text-[13px] text-[#B91C1C]">
            {error}
          </p>
        )}
      </div>
    </ModalFrame>
  );
}

// "Request a Price Negotiation" (Figma 509x441). The customer can counter with an amount, a
// message, or both; it is sent to the provider without answering the request, so Approve /
// Decline stay available afterwards.
function NegotiateModal({ request, onClose, onSubmit }) {
  const [amount, setAmount] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState('');
  const amountRef = useRef(null);

  useEffect(() => {
    amountRef.current?.focus();
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    if (sending) return;
    const trimmed = message.trim();
    const hasAmount = amount.trim() !== '';
    const value = Number(amount);
    if (hasAmount && (!Number.isFinite(value) || value <= 0)) {
      setProblem('Enter a valid amount greater than zero.');
      return;
    }
    if (!hasAmount && !trimmed) {
      setProblem('Enter the amount you can pay or a message for the service provider.');
      return;
    }
    setSending(true);
    setProblem('');
    try {
      await onSubmit({ proposedAmount: hasAmount ? value : undefined, message: trimmed });
    } catch (err) {
      setProblem(err.message || 'Could not send your offer. Please try again.');
      setSending(false);
    }
  };

  return (
    <ModalFrame
      titleId="negotiate-title"
      onClose={onClose}
      locked={sending}
      widthClass="max-w-[509px]"
      closeClass="right-[24px] top-[22px]"
    >
      <form onSubmit={submit} className="box-border pb-[26px] pl-[28px] pr-[40px] pt-[34px]">
        <h2
          id="negotiate-title"
          className="m-0 font-[Inter] text-[20px] font-bold leading-[34px] text-[#414141]"
        >
          Request a Price Negotiation
        </h2>
        <p className="sr-only">
          Request #{request.id} · {request.providerName}
        </p>

        <label
          htmlFor="negotiate-amount"
          className="mt-[24px] block font-[Inter] text-[16px] leading-[24px] text-[#414141]"
        >
          Suggested Additional Amount
        </label>
        <input
          id="negotiate-amount"
          ref={amountRef}
          type="number"
          inputMode="decimal"
          min="0"
          step="0.01"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          className={`${MODAL_FIELD} mt-[13px] h-[48px] px-4`}
        />

        <label
          htmlFor="negotiate-message"
          className="mt-[18px] block font-[Inter] text-[16px] leading-[24px] text-[#414141]"
        >
          Your Message
        </label>
        <textarea
          id="negotiate-message"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          maxLength={500}
          className={`${MODAL_FIELD} mt-[10px] h-[114px] resize-none p-4 leading-[20px]`}
        />

        {problem && (
          <p role="alert" className="m-0 mt-3 font-[Inter] text-[13px] text-[#B91C1C]">
            {problem}
          </p>
        )}

        <div className="mt-[27px] flex justify-center pl-[12px]">
          <ModalGradientButton type="submit" disabled={sending} className="h-[45px] w-[260px]">
            {sending ? 'Sending…' : 'Send'}
          </ModalGradientButton>
        </div>
      </form>
    </ModalFrame>
  );
}

// Declining an on-going additional payment: "Warning!" first (Figma 400x255), then
// "Reason for rejection" (Figma 426x400). The reason is sent to the service provider.
function DeclineAdditionalPaymentFlow({ request, busy, error, onClose, onConfirm }) {
  const [step, setStep] = useState('warning'); // 'warning' | 'reason'
  const [reason, setReason] = useState('');
  const canConfirm = reason.trim().length > 0 && !busy;

  if (step === 'warning') {
    return (
      <ModalFrame
        titleId="decline-warning-title"
        onClose={onClose}
        locked={busy}
        bordered
        widthClass="max-w-[400px]"
        closeClass="right-[18px] top-[20px]"
      >
        <div className="flex flex-col items-center px-6 pb-[36px] pt-[43px] text-center">
          <h2
            id="decline-warning-title"
            className="m-0 font-[Inter] text-[24px] font-bold leading-[41px] text-[#414141]"
          >
            Warning!
          </h2>
          <p className="m-0 mt-[2px] max-w-[303px] font-[Inter] text-[15px] leading-[26px] text-[#5B5959]">
            By declining the request, the on-going repair will be interrupted.
          </p>
          <ModalGradientButton onClick={() => setStep('reason')} className="mt-[33px] w-[268px]">
            Confirm
          </ModalGradientButton>
          <p className="sr-only">Request #{request.id}</p>
        </div>
      </ModalFrame>
    );
  }

  return (
    <ModalFrame
      titleId="decline-reason-title"
      onClose={onClose}
      locked={busy}
      widthClass="max-w-[426px]"
      closeClass="right-[22px] top-[22px]"
    >
      <div className="box-border min-h-[400px] pb-[24px] pl-[24px] pr-[40px] pt-[30px]">
        <label
          id="decline-reason-title"
          htmlFor="decline-reason"
          className="block font-[Inter] text-[20px] font-bold leading-[34px] text-[#414141]"
        >
          Reason for rejection
        </label>
        <textarea
          id="decline-reason"
          autoFocus
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={500}
          className={`${MODAL_FIELD} mt-[17px] h-[236px] resize-none p-3 leading-[20px]`}
        />
        {error && (
          <p role="alert" className="m-0 mt-2 font-[Inter] text-[13px] text-[#B91C1C]">
            {error}
          </p>
        )}
        <div className="mt-[19px] flex justify-end">
          <button
            type="button"
            onClick={canConfirm ? () => onConfirm(reason.trim()) : undefined}
            disabled={!canConfirm}
            className="box-border h-[39px] w-[121px] cursor-pointer rounded-[10px] border border-[#B1A8A8] bg-[#FFFDFD] font-[Inter] text-[12px] font-bold leading-[20px] text-[#414141] hover:bg-[#F3F3F3] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#0255AF] disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-[#FFFDFD]"
          >
            {busy ? 'Sending…' : 'Confirm'}
          </button>
        </div>
      </div>
    </ModalFrame>
  );
}

/* ------------------------------------ page ------------------------------------ */

const EMPTY_GROUPS = () => Object.fromEntries(GROUP_ORDER.map((key) => [key, []]));

const EMPTY_TEXT = {
  all: 'No requests to show here yet.',
  pending: 'No pending requests.',
  active: 'No active requests here.',
  completed: 'No completed requests yet.',
  closed: 'No closed requests.',
};

export default function TrackRequest() {
  const navigate = useNavigate();

  // Filters. status / category = null until the customer picks one (placeholder label shows
  // and everything is listed). `activeSub` is the sub-tab under the "Active" status.
  const [searchParams, setSearchParams] = useSearchParams();
  const tabFromUrl = searchParams.get('tab');
  const paymentParam = searchParams.get('payment');
  const initialView = TAB_TO_VIEW[tabFromUrl] || {};
  const [status, setStatus] = useState(initialView.status ?? null);
  const [activeSub, setActiveSub] = useState(initialView.sub ?? 'approved');
  const [category, setCategory] = useState(null);
  useEffect(() => {
    const view = TAB_TO_VIEW[tabFromUrl];
    if (!view) return;
    setStatus(view.status);
    if (view.sub) setActiveSub(view.sub);
  }, [tabFromUrl]);

  const [search, setSearch] = useState('');
  const [cardsByTab, setCardsByTab] = useState(EMPTY_GROUPS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(null); // { tone: 'success' | 'info', text }
  const [busyCardId, setBusyCardId] = useState(null); // card with an action in flight
  const [negotiating, setNegotiating] = useState(null); // request shown in the Negotiate modal
  const [paymentChoice, setPaymentChoice] = useState(null); // pending extra awaiting Pay Now / Pay Later
  const [rejectingPayment, setRejectingPayment] = useState(null); // extra being declined with a reason
  const [decisionError, setDecisionError] = useState('');
  const [returnReceipt, setReturnReceipt] = useState(null); // receipt after a checkout redirect
  const loadSeq = useRef(0);
  const receiptCheckInFlight = useRef(false);

  // Only one confirmation loop may read/clear the stored checkout at a time. The caller
  // decides whether it is still mounted before displaying the returned receipt.
  const checkPendingReceipt = useCallback(async () => {
    if (receiptCheckInFlight.current) return null;
    receiptCheckInFlight.current = true;
    try {
      return await loadPendingReceipt();
    } catch {
      return null;
    } finally {
      receiptCheckInFlight.current = false;
    }
  }, []);

  // GET /api/service-requests/tracking — one call fills every group. Resolves the regrouped
  // cards (or null on failure) so callers can look at the fresh data.
  const load = useCallback(async () => {
    const seq = ++loadSeq.current;
    try {
      const groups = await getTrackingCards();
      const mapped = {};
      GROUP_ORDER.forEach((key) => {
        mapped[key] = (groups?.[key] ?? []).map(mapCard(key));
      });
      // mapCard() normally preserves the backend group. Completed cards are regrouped by payment:
      // a paid completed job -> done, an unpaid completed job -> ongoing.
      const regrouped = EMPTY_GROUPS();
      Object.values(mapped)
        .flat()
        .forEach((card) => regrouped[card.status in regrouped ? card.status : 'sent'].push(card));
      if (seq === loadSeq.current) {
        setCardsByTab(regrouped);
        setError('');
      }
      return regrouped;
    } catch (err) {
      if (seq === loadSeq.current) {
        setError(err.message || 'Could not load your requests. Please try again.');
      }
      return null;
    } finally {
      if (seq === loadSeq.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Coming back to this tab (e.g. from the payment page) refreshes the cards.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') load();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [load]);

  // Keep the cards live: a provider's Update Status (new step, notes, photos) shows up here
  // without a reload. Paused while the tab is hidden, a modal is open or an action is running.
  useEffect(() => {
    const timer = setInterval(() => {
      if (
        document.visibilityState !== 'visible' ||
        negotiating ||
        paymentChoice ||
        rejectingPayment ||
        busyCardId
      ) return;
      load();
    }, POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [load, negotiating, paymentChoice, rejectingPayment, busyCardId]);

  // Back from the PayMongo checkout: /customer/requests?payment=success|cancelled&tab=...
  // The server confirms the payment with PayMongo while building the cards; if a card still
  // awaits payment, retry a few times in case the confirmation is slow.
  useEffect(() => {
    if (!paymentParam) return undefined;
    let stop = false;
    const clearParam = () => {
      const next = new URLSearchParams(window.location.search);
      next.delete('payment');
      setSearchParams(next, { replace: true });
    };
    if (paymentParam !== 'success') {
      setNotice({ tone: 'info', text: 'Payment cancelled. No charge was made.' });
      clearPendingReceipt();
      clearParam();
      return undefined;
    }
    (async () => {
      setNotice({ tone: 'info', text: 'Confirming your payment…' });
      let settled = false;
      for (let attempt = 0; attempt < 4 && !stop; attempt += 1) {
        const groups = await load();
        if (groups && !Object.values(groups).flat().some((c) => c.awaitingPayment)) {
          settled = true;
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, 2500));
      }
      if (stop) return;
      // Same receipt popup as the Payment screen: the checkout redirect leaves that screen, so
      // it is opened here once the payment is confirmed.
      const pending = await checkPendingReceipt();
      if (stop) return;
      if (pending) setReturnReceipt(pending);
      setNotice(
        settled
          ? { tone: 'success', text: 'Payment received. Your requests have been updated.' }
          : { tone: 'info', text: 'Payment submitted. It can take a moment to show up. Please check again shortly.' }
      );
      clearParam();
    })();
    return () => {
      stop = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paymentParam]);

  // A slow webhook can outlast the checkout-return attempts above. Keep checking while
  // Track Requests is open, and resume here when the customer revisits without a payment
  // query parameter. loadPendingReceipt() clears storage only after a paid response.
  useEffect(() => {
    if (paymentParam) return undefined;
    let stop = false;
    const restoreReceipt = async () => {
      const pending = await checkPendingReceipt();
      if (!stop && pending) setReturnReceipt(pending);
    };
    restoreReceipt();
    const timer = setInterval(restoreReceipt, POLL_INTERVAL_MS);
    return () => {
      stop = true;
      clearInterval(timer);
    };
  }, [paymentParam, checkPendingReceipt]);

  const statusKey = status ?? 'all';
  const showSubTabs = statusKey === 'active';
  const categoryKey = category ?? 'all';
  const filtersActive = statusKey !== 'all' || categoryKey !== 'all' || search.trim() !== '';

  // The Category dropdown and the search box apply to every status; the status picks the groups.
  const passesFilters = useCallback(
    (r) => {
      if (categoryKey !== 'all' && categoryKeyOf(r.category) !== categoryKey) return false;
      const q = search.trim().toLowerCase();
      return !q || searchText(r).includes(q);
    },
    [categoryKey, search]
  );

  const visibleRequests = useMemo(() => {
    const groups = showSubTabs ? [activeSub] : STATUS_GROUPS[statusKey] ?? GROUP_ORDER;
    return groups.flatMap((key) => cardsByTab[key] ?? []).filter(passesFilters);
  }, [cardsByTab, statusKey, showSubTabs, activeSub, passesFilters]);

  const subCounts = useMemo(
    () =>
      Object.fromEntries(
        ACTIVE_SUBTABS.map((tab) => [tab.key, (cardsByTab[tab.key] ?? []).filter(passesFilters).length])
      ),
    [cardsByTab, passesFilters]
  );

  // Payment screen. The amount is re-read from the server first: if nothing is due any more
  // (the payment already went through) the card is refreshed instead of opening a second payment.
  const goToPayment = async (request, paymentType, { paymentRequestId } = {}) => {
    setError('');
    setBusyCardId(request.cardId);
    try {
      const due = await getPaymentDue(request.id, { paymentRequestId });
      const amount = Number(due?.due?.[paymentType] ?? 0);
      if (!(amount > 0)) {
        setNotice({ tone: 'success', text: `Request #${request.id} has no balance left to pay.` });
        await load();
        return;
      }
      navigate(`/customer/requests/${request.id}/payment`, {
        state: {
          requestId: request.id,
          requestNumber: request.id,
          providerName: request.providerName,
          amount,
          paymentType,
          paymentRequestId,
        },
      });
    } catch (err) {
      setError(err.message || 'Could not open the payment. Please try again.');
    } finally {
      setBusyCardId(null);
    }
  };

  /* ----- handlers: answer the provider, then reload the cards from the server ----- */

  // Runs one card action once at a time and dims the card while it is in flight.
  const runCardAction = async (request, action, failMessage) => {
    if (busyCardId) return;
    setError('');
    setBusyCardId(request.cardId);
    try {
      await action();
    } catch (err) {
      setError(err.message || failMessage);
    } finally {
      setBusyCardId(null);
    }
  };

  const handleScheduleResponse = (request, accepted) =>
    runCardAction(
      request,
      async () => {
        await answerScheduleProposal(request.id, request.schedule.proposalId, accepted ? 'accept' : 'reject');
        await load();
      },
      'Could not send your answer. Please try again.'
    );

  const runPaymentDecision = async (request, action, failMessage) => {
    if (busyCardId) return;
    setError('');
    setDecisionError('');
    setBusyCardId(request.cardId);
    try {
      await action();
    } catch (err) {
      setDecisionError(err.message || failMessage);
    } finally {
      setBusyCardId(null);
    }
  };

  const openPaymentChoice = (request) => {
    setDecisionError('');
    setPaymentChoice(request);
  };

  const openPaymentRejection = (request) => {
    setDecisionError('');
    setRejectingPayment(request);
  };

  const handlePayAdditionalNow = (request) =>
    runPaymentDecision(
      request,
      async () => {
        const { paymentRequestId, paymentStatus } = request.additionalPayment;
        // Returning from checkout must not approve an already-approved request a second time.
        if (paymentStatus !== 'approved') {
          await answerPaymentRequest(request.id, paymentRequestId, 'approve');
        }
        setPaymentChoice(null);
        navigate(`/customer/requests/${request.id}/payment`, {
          state: {
            requestId: request.id,
            requestNumber: request.id,
            providerName: request.providerName,
            amount: request.additionalPayment.amount,
            paymentType: 'additional',
            paymentRequestId,
          },
        });
      },
      'Could not confirm the additional payment. Please try again.'
    );

  const handlePayAdditionalLater = (request) =>
    runPaymentDecision(
      request,
      async () => {
        await deferPaymentRequest(request.id, request.additionalPayment.paymentRequestId);
        setPaymentChoice(null);
        setNotice({
          tone: 'success',
          text: 'The additional payment will be included in your final payment.',
        });
        await load();
      },
      'Could not confirm Pay Later. Please try again.'
    );

  const handleRejectAdditionalPayment = (reason) => {
    const request = rejectingPayment;
    if (!request || !reason) return;
    return runPaymentDecision(
      request,
      async () => {
        await answerPaymentRequest(
          request.id,
          request.additionalPayment.paymentRequestId,
          'reject',
          { reason }
        );
        setRejectingPayment(null);
        setNotice({ tone: 'success', text: 'Your rejection and reason were sent to the service provider.' });
        await load();
      },
      'Could not reject the additional payment. Please try again.'
    );
  };

  const handleMessage = (request) => {
    // Opens the chat popup (bottom-right) on this request's conversation.
    openChat({ id: request.providerId, name: request.providerName, requestId: request.id });
  };

  // Negotiate modal -> POST .../payment-requests/:pid/negotiate
  const sendNegotiation = async ({ proposedAmount, message }) => {
    const request = negotiating;
    await negotiatePaymentRequest(request.id, request.additionalPayment.paymentRequestId, {
      proposedAmount,
      message,
    });
    setNegotiating(null);
    setNotice({
      tone: 'success',
      text: `Your offer was sent to ${request.providerName}. You can still approve or decline the payment.`,
    });
  };

  const renderCard = (request) => {
    if (request.kind === 'quotation') {
      return (
        <QuotationCard request={request} onOpen={() => navigate(`/customer/requests/${request.id}`)} />
      );
    }
    if (request.kind === 'schedule') {
      return (
        <ScheduleCard
          request={request}
          onAccept={() => handleScheduleResponse(request, true)}
          onReject={() => handleScheduleResponse(request, false)}
        />
      );
    }
    if (request.kind === 'additional_payment') {
      return (
        <AdditionalPaymentCard
          request={request}
          onApprove={() => openPaymentChoice(request)}
          onPayNow={() => handlePayAdditionalNow(request)}
          onPayLater={() => handlePayAdditionalLater(request)}
          onNegotiate={() => setNegotiating(request)}
          onDecline={() => openPaymentRejection(request)}
          onMessage={() => handleMessage(request)}
        />
      );
    }
    if (request.kind === 'progress') {
      return (
        <ProgressCard
          request={request}
          onPayFinal={() => goToPayment(request, request.initialPaymentPaid === false ? 'initial' : 'final')}
          onView={() => navigate(`/customer/requests/${request.id}/repair-details`)}
          onMessage={() => handleMessage(request)}
        />
      );
    }
    return (
      <SummaryCard request={request} onFindProvider={() => navigate('/customer/providers')} />
    );
  };

  return (
    <CustomerSidebar>
      <div className="min-h-full bg-[#FAFAFA]">
        <div className="box-border px-4 py-6 sm:px-[42px]">
          <h1 className="m-0 flex h-[68px] items-center font-[Quicksand] text-[48px] font-bold leading-[32px] text-[#005FCA]">
            My Requests
          </h1>

          <div>
            {/* Search + Categories + Status */}
            <div className="mt-[17px] flex flex-wrap items-start gap-x-[15px] gap-y-3">
              <div className="relative h-[49px] min-w-[240px] flex-1">
                <Search
                  size={20}
                  color="#393939"
                  className="pointer-events-none absolute left-[22px] top-1/2 -translate-y-1/2"
                />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search request"
                  aria-label="Search request"
                  className="box-border h-full w-full rounded-[14px] border border-[#7E7A7A] bg-white pl-[67px] pr-4 font-[Inter] text-[16px] font-medium leading-[24px] tracking-[-0.3125px] text-[#292727] outline-none placeholder:text-[#718096] focus-visible:border-[#0255AF] focus-visible:ring-1 focus-visible:ring-[#0255AF]"
                />
              </div>

              <div className="flex gap-2">
                <FilterDropdown
                  placeholder="Categories"
                  options={CATEGORY_OPTIONS}
                  value={category}
                  onChange={setCategory}
                />
                <FilterDropdown
                  placeholder="Status"
                  options={STATUS_OPTIONS}
                  value={status}
                  onChange={setStatus}
                />
              </div>
            </div>

            {/* Active > Quotations | On-going */}
            {showSubTabs && (
              <div role="tablist" aria-label="Active requests" className="mt-[18px] flex">
                {ACTIVE_SUBTABS.map((tab) => {
                  const on = tab.key === activeSub;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      role="tab"
                      aria-selected={on}
                      onClick={() => setActiveSub(tab.key)}
                      className="flex-1 cursor-pointer border-none bg-transparent p-0 text-center"
                    >
                      <span
                        className={`block h-[29px] font-[Quicksand] text-[17px] leading-[29px] text-[#292727] ${
                          on ? 'font-bold' : 'font-medium'
                        }`}
                      >
                        {tab.label}
                        {subCounts[tab.key] > 0 ? ` (${subCounts[tab.key]})` : ''}
                      </span>
                      <span
                        className={`mt-[10px] block h-[3px] rounded-[10px] ${
                          on ? 'bg-[#18315B]' : 'bg-[#D9D9D9]'
                        }`}
                      />
                    </button>
                  );
                })}
              </div>
            )}

            {notice && (
              <div
                role="status"
                className={`mt-4 flex items-start justify-between gap-3 rounded-[10px] border px-4 py-3 font-[Inter] text-[13px] ${
                  notice.tone === 'success'
                    ? 'border-[#167713]/40 bg-[#EEF8EE] text-[#126010]'
                    : 'border-[#577FBB]/40 bg-[#EEF3FB] text-[#18315B]'
                }`}
              >
                <span>{notice.text}</span>
                <button
                  type="button"
                  aria-label="Dismiss"
                  onClick={() => setNotice(null)}
                  className="flex-none cursor-pointer border-none bg-transparent p-0 text-inherit"
                >
                  <X size={16} />
                </button>
              </div>
            )}

            {error && (
              <p role="alert" className="m-0 mt-4 font-[Inter] text-[13px] text-[#B91C1C]">
                {error}
              </p>
            )}
            {decisionError && !paymentChoice && !rejectingPayment && (
              <p role="alert" className="m-0 mt-4 font-[Inter] text-[13px] text-[#B91C1C]">
                {decisionError}
              </p>
            )}

            <div className="mt-[29px] flex flex-col gap-3">
              {loading ? (
                <p className="m-0 font-[Inter] text-[14px] text-[#7C7979]">Loading your requests…</p>
              ) : visibleRequests.length === 0 ? (
                <p className="m-0 font-[Inter] text-[14px] text-[#7C7979]">
                  {filtersActive
                    ? categoryKey !== 'all' || search.trim()
                      ? 'No requests match your search or filters.'
                      : EMPTY_TEXT[statusKey]
                    : EMPTY_TEXT.all}
                </p>
              ) : (
                visibleRequests.map((request) => (
                  <div
                    key={request.cardId}
                    aria-busy={busyCardId === request.cardId}
                    className={busyCardId === request.cardId ? 'pointer-events-none opacity-60' : ''}
                  >
                    {renderCard(request)}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {negotiating && (
        <NegotiateModal
          request={negotiating}
          onClose={() => setNegotiating(null)}
          onSubmit={sendNegotiation}
        />
      )}
      {paymentChoice && (
        <AdditionalPaymentApprovedModal
          request={paymentChoice}
          busy={busyCardId === paymentChoice.cardId}
          error={decisionError}
          onClose={() => {
            if (!busyCardId) setPaymentChoice(null);
          }}
          onPayNow={() => handlePayAdditionalNow(paymentChoice)}
          onPayLater={() => handlePayAdditionalLater(paymentChoice)}
        />
      )}
      {rejectingPayment && (
        <DeclineAdditionalPaymentFlow
          request={rejectingPayment}
          busy={busyCardId === rejectingPayment.cardId}
          error={decisionError}
          onClose={() => {
            if (!busyCardId) setRejectingPayment(null);
          }}
          onConfirm={handleRejectAdditionalPayment}
        />
      )}
      {returnReceipt && (
        <PaymentReceiptModal
          receipt={returnReceipt.receipt}
          subtitle={(STAGE_COPY[returnReceipt.stage] || STAGE_COPY.initial).subtitle}
          primaryLabel={returnReceipt.stage === 'final' ? 'Rate and Review' : 'Done'}
          onClose={() => setReturnReceipt(null)}
          onPrimary={() => {
            const { stage, requestId } = returnReceipt;
            setReturnReceipt(null);
            if (stage === 'final') navigate(`/customer/requests/${requestId}/review`);
          }}
        />
      )}
    </CustomerSidebar>
  );
}