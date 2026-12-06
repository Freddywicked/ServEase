import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { X } from 'lucide-react';
import CustomerSidebar from '../components/CustomerSidebar';
import { getServiceRequest, respondToQuotation } from '../api/client';

/* =====================================================================================
   MY REQUESTS > quotation details (customer) — live data
   Route: /customer/requests/:requestId
   -------------------------------------------------------------------------------------
   Load:  GET /api/service-requests/:requestId -> { request }
          request.providers[] carries each recipient; the one with status 'quoted'
          holds quote: { labor, parts, serviceFee, total, initialFeePercent, initialAmount, notes }
          (see toCustomerDto / utils/pricing.js in the backend).
   Answer: POST /api/service-requests/:requestId/quotation/respond  body: { approve }
          approve -> request booked with that provider, then the initial fee (quote.initialAmount,
          quote.initialFeePercent of the total) is paid on the Payment screen; the server
          re-computes and enforces the exact amount.
          decline -> the quotation is declined and the request moves to the Closed tab.
   ===================================================================================== */



// The request DTO (toCustomerDto) carries providers: [{ userId, name, status, quote }].
// The quotation being reviewed belongs to the provider whose status is 'quoted'.
const toQuotationView = (request) => {
  const quoted = (request.providers || []).find((p) => p.status === 'quoted' && p.quote);
  if (!quoted) return null;
  const { labor, parts, serviceFee, total, initialFeePercent, initialAmount, notes } = quoted.quote;
  return {
    providerName: quoted.name,
    quotation: {
      reason: notes || '',
      // Labor, Parts (0.00 when the provider set no price) and the platform Service Fee, in this order.
      items: [
        { label: 'Labor', amount: labor },
        { label: 'Parts', amount: parts ?? 0 },
        { label: 'Service Fee', amount: serviceFee ?? 0 },
      ],
      total: Number(total ?? Number(labor || 0) + Number(parts || 0) + Number(serviceFee || 0)),
      // The backend decides the initial payment; nothing is calculated or hard-coded here.
      initialFeePercent: initialFeePercent ?? null,
      initialAmount: initialAmount ?? null,
    },
  };
};

const formatAmount = (n) =>
  n.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/* ------------------------------------ small UI parts ------------------------------------ */

// Gradient button used inside the modals (Figma: #0255AF -> #04A5A5, white bold text).
function GradientButton({ children, onClick, disabled = false, className = '' }) {
  return (
    <button
      type="button"
      onClick={disabled ? undefined : onClick}
      disabled={disabled}
      style={{ background: 'linear-gradient(90deg, #0255AF 0%, #04A5A5 100%)' }}
      className={`box-border cursor-pointer rounded-[10px] border border-[#B1A8A8] font-[Inter] font-bold text-white hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#0255AF] disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:brightness-100 ${className}`}
    >
      {children}
    </button>
  );
}

// Approve / Decline (Figma "SR - quote": 150x55, radius 10, white bold 20px;
// Approve #167713, Decline #C62828).
const DECISION_TONES = {
  approve: 'bg-[#167713] hover:bg-[#126010] active:bg-[#0E4D0C]',
  decline: 'bg-[#C62828] hover:bg-[#A82020] active:bg-[#8F1B1B]',
};

function DecisionButton({ children, onClick, tone, disabled = false }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`box-border h-[55px] w-[150px] cursor-pointer rounded-[10px] border border-[#B1A8A8] font-[Inter] text-[20px] font-bold leading-[34px] text-white shadow-[0_1px_2px_rgba(0,0,0,0.15)] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0255AF] disabled:cursor-not-allowed disabled:opacity-60 ${DECISION_TONES[tone]}`}
    >
      {children}
    </button>
  );
}

/* ------------------------------------ modals ------------------------------------ */

function Modal({ onClose, titleId, widthClass, children }) {
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/35 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`relative box-border w-full rounded-[10px] bg-white shadow-[0_4px_16px_rgba(0,0,0,0.2)] ${widthClass}`}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute right-[14px] top-[12px] flex cursor-pointer items-center justify-center border-none bg-transparent p-0"
        >
          <X size={22} strokeWidth={2.5} color="#000" />
        </button>
        {children}
      </div>
    </div>
  );
}

// Figma "SR - APPROVE": small centred title + note, one gradient button.
function ApproveModal({ onClose, onProceed, percent }) {
  return (
    <Modal onClose={onClose} titleId="approve-title" widthClass="max-w-[334px]">
      <div className="flex flex-col items-center px-[26px] pb-[26px] pt-[30px] text-center">
        <h2
          id="approve-title"
          className="m-0 font-[Inter] text-[13px] font-bold leading-[20px] text-[#414141]"
        >
          Service Request Approved
        </h2>
        <p className="m-0 mt-[12px] font-[Inter] text-[11px] leading-[17px] text-[#5B5959]">
          You are required to pay the initial fee which is the{' '}
          {percent != null ? `${percent}% of` : 'a part of'} the total service repair cost.
        </p>
        <GradientButton onClick={onProceed} className="mt-[20px] h-[36px] w-full text-[11px]">
          Proceed to Payment
        </GradientButton>
      </div>
    </Modal>
  );
}

// Figma "SR - DECLINE": title, big text box, centred gradient Confirm.
function DeclineModal({ reason, onReasonChange, onClose, onConfirm, busy }) {
  const canConfirm = reason.trim().length > 0 && !busy;
  return (
    <Modal onClose={onClose} titleId="decline-title" widthClass="max-w-[379px]">
      <div className="px-[22px] pb-[20px] pt-[24px]">
        <label
          id="decline-title"
          htmlFor="reject-reason"
          className="block font-[Inter] text-[15px] font-bold leading-[24px] text-[#414141]"
        >
          Reason for rejection
        </label>
        <textarea
          id="reject-reason"
          autoFocus
          value={reason}
          onChange={(e) => onReasonChange(e.target.value)}
          className="mt-[10px] box-border block h-[170px] w-full resize-none rounded-[6px] border-2 border-[#1E9BFF] bg-white p-3 font-[Inter] text-[13px] leading-[20px] text-[#292727] outline-none"
        />
        <div className="mt-[16px] flex justify-center">
          <GradientButton
            onClick={onConfirm}
            disabled={!canConfirm}
            className="h-[34px] w-[150px] text-[11px]"
          >
            {busy ? 'Sending…' : 'Confirm'}
          </GradientButton>
        </div>
      </div>
    </Modal>
  );
}

/* ------------------------------------ page ------------------------------------ */

export default function MyRequestDetails() {
  const navigate = useNavigate();
  const { requestId } = useParams();

  // null = still loading; the view model is { id, providerName, quotation }.
  const [request, setRequest] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [modal, setModal] = useState(null); // null | 'approve' | 'decline'
  const [rejectReason, setRejectReason] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getServiceRequest(requestId)
      .then((data) => {
        if (cancelled) return;
        const view = toQuotationView(data.request);
        setRequest(view ? { id: data.request.id, ...view } : { id: data.request.id });
      })
      .catch((err) => {
        if (!cancelled) setLoadError(err.message || 'Could not load this request.');
      });
    return () => {
      cancelled = true;
    };
  }, [requestId]);

  const handleApprove = async () => {
    setBusy(true);
    setActionError('');
    try {
      await respondToQuotation(request.id, { approve: true });
      setModal('approve');
    } catch (err) {
      setActionError(err.message || 'Could not approve the quotation. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleProceedToPayment = () => {
    setModal(null);
    navigate(`/customer/requests/${request.id}/payment`, {
      state: {
        requestId: request.id,
        requestNumber: request.id,
        providerName: request.providerName,
        amount: request.quotation.initialAmount,
        paymentType: 'initial',
      },
    });
  };

  const handleOpenDecline = () => {
    setRejectReason('');
    setModal('decline');
  };

  const handleConfirmDecline = async () => {
    const reason = rejectReason.trim();
    if (!reason || busy) return;
    setBusy(true);
    setActionError('');
    try {
      await respondToQuotation(request.id, { approve: false, reason });
      setModal(null);
      navigate('/customer/requests?tab=declined');
    } catch (err) {
      setActionError(err.message || 'Could not decline the quotation. Please try again.');
      setModal(null);
    } finally {
      setBusy(false);
    }
  };

  const renderBody = () => {
    if (loadError) {
      return (
        <p role="alert" className="m-0 mt-8 font-[Inter] text-[15px] text-[#B91C1C]">
          {loadError}
        </p>
      );
    }
    if (!request) {
      return (
        <p className="m-0 mt-8 font-[Inter] text-[15px] text-[#7C7979]">Loading quotation…</p>
      );
    }
    if (!request.quotation) {
      return (
        <p className="m-0 mt-8 font-[Inter] text-[15px] text-[#7C7979]">
          There is no open quotation for this request.
        </p>
      );
    }
    return null;
  };

  const body = renderBody();
  const quotation = request?.quotation;

  return (
    <CustomerSidebar>
      <div className="box-border px-[42px] pb-10 pt-[25px]">
        <h1 className="m-0 flex h-[68px] items-center font-[Quicksand] text-[48px] font-bold leading-[32px] text-[#005FCA]">
          My Requests
        </h1>

        <div className="mt-[25px] max-w-[876px]">
          <h2 className="m-0 font-[Inter] text-[20px] font-bold leading-[34px] text-[#292727]">
            Request #{request?.id ?? requestId}
          </h2>

          {actionError && (
            <p role="alert" className="m-0 mt-3 font-[Inter] text-[13px] text-[#B91C1C]">
              {actionError}
            </p>
          )}

          {body ?? (

          <div className="mt-2 pl-[2px]">
            <p className="m-0 font-[Inter] text-[16px] leading-[26px] text-[#5B5959]">
              {request.providerName} sent a quotation
            </p>
            <p className="m-0 font-[Inter] text-[16px] leading-[26px] text-[#5B5959]">
              {quotation.reason}
            </p>

            <div className="mt-5 font-[Inter] text-[15px] text-[#484040]">
              {quotation.items.map((item) => (
                <div
                  key={item.label}
                  className="flex justify-between border-b border-[#292727] px-1 pb-[6px] pt-[6px]"
                >
                  <span>{item.label}</span>
                  <span>{formatAmount(item.amount)}</span>
                </div>
              ))}
              <div className="flex justify-between border-b-2 border-[#292727] px-1 pb-[6px] pt-[6px] font-bold text-[#292727]">
                <span>Total</span>
                <span>{formatAmount(quotation.total)}</span>
              </div>
            </div>

            <p className="m-0 mt-4 max-w-[790px] font-[Inter] text-[13px] leading-[22px] text-[#5B5959]">
              Note: If you accepted the quotation, you are required to pay the initial fee which is
              {quotation.initialFeePercent != null ? ` the ${quotation.initialFeePercent}% of` : ' part of'} the total service
              repair cost.
            </p>

            <div className="mt-6 flex justify-end gap-[18px]">
              <DecisionButton tone="approve" disabled={busy} onClick={handleApprove}>
                Approve
              </DecisionButton>
              <DecisionButton tone="decline" disabled={busy} onClick={handleOpenDecline}>
                Decline
              </DecisionButton>
            </div>
          </div>
          )}
        </div>
      </div>

      {modal === 'approve' && (
        <ApproveModal
          onClose={() => navigate('/customer/requests')}
          onProceed={handleProceedToPayment}
          percent={request?.quotation?.initialFeePercent ?? null}
        />
      )}
      {modal === 'decline' && (
        <DeclineModal
          reason={rejectReason}
          onReasonChange={setRejectReason}
          onClose={() => setModal(null)}
          onConfirm={handleConfirmDecline}
          busy={busy}
        />
      )}
    </CustomerSidebar>
  );
}