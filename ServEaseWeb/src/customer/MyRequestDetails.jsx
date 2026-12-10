import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { X } from 'lucide-react';
import CustomerSidebar from '../components/CustomerSidebar';
import RejectionReasonModal from '../components/RejectionReasonModal';
import { getServiceRequest, respondToQuotation } from '../api/client';

export const toRequestView = (request) => {
  const recipients = request.providers || [];
  const quoted = recipients.find((p) => p.status === 'quoted' && p.quote);
  const base = {
    description: request.description || '',
    category: request.category || '',
    appointmentDate: request.appointmentDate || null,
    appointmentTime: request.appointmentTime || null,
    serviceLocationType: request.serviceLocationType || null,
    ai: request.ai || null,
    attachments: Array.isArray(request.attachments) ? request.attachments : [],
    providerName: quoted?.name || recipients[0]?.name || 'The service provider',
  };
  if (!quoted) return base;

  const { labor, parts, serviceFee, total, initialFeePercent, initialAmount, notes } = quoted.quote;
  return {
    ...base,
    providerName: quoted.name,
    quotation: {
      reason: notes || '',
      items: [
        { label: 'Labor', amount: labor },
        { label: 'Parts', amount: parts ?? 0 },
        { label: 'Service Fee', amount: serviceFee ?? 0 },
      ],
      total: Number(total ?? Number(labor || 0) + Number(parts || 0) + Number(serviceFee || 0)),
      initialFeePercent: initialFeePercent ?? null,
      initialAmount: initialAmount ?? null,
    },
  };
};

const formatAmount = (n) =>
  n.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function RequestSummary({ request }) {
  const appointment = [request.appointmentDate, request.appointmentTime].filter(Boolean).join(' at ');
  const location = request.serviceLocationType === 'home'
    ? 'Home-based'
    : request.serviceLocationType === 'shop'
      ? 'Shop-based'
      : '';
  const details = [
    ['Category', request.category],
    ['Appointment', appointment],
    ['Service Location', location],
  ].filter(([, value]) => value);
  const attachments = request.attachments.filter((attachment) => attachment?.url);

  return (
    <section aria-label="Submitted request details" className="mt-5 border-b border-[#D8D8D8] pb-5 font-[Inter]">
      <h3 className="m-0 text-[14px] font-bold leading-[22px] text-[#5B5959]">Your Concern</h3>
      <p className="m-0 mt-1 whitespace-pre-line text-[15px] leading-[24px] text-[#292727]">
        {request.description || 'No description provided.'}
      </p>

      {details.length > 0 && (
        <dl className="m-0 mt-4 grid max-w-[620px] grid-cols-[140px_1fr] gap-y-2 text-[13px] leading-[21px]">
          {details.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-[#5B5959]">{label}</dt>
              <dd className="m-0 text-[#292727]">{value}</dd>
            </div>
          ))}
        </dl>
      )}

      {attachments.length > 0 && (
        <div className="mt-4">
          <h3 className="m-0 text-[13px] font-bold leading-[21px] text-[#5B5959]">Attachments</h3>
          <ul className="m-0 mt-1 list-disc pl-5 text-[13px] leading-[22px]">
            {attachments.map((attachment, index) => (
              <li key={`${attachment.url}-${index}`}>
                <a
                  href={attachment.url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[#0255AF] underline"
                >
                  {attachment.filename || `View attachment ${index + 1}`}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}

      {request.ai?.probableCause && (
        <div className="mt-4">
          <h3 className="m-0 text-[13px] font-bold leading-[21px] text-[#5B5959]">AI Diagnosis (Preliminary)</h3>
          <p className="m-0 mt-1 text-[14px] leading-[22px] text-[#292727]">{request.ai.probableCause}</p>
          {request.ai.confidencePercent != null && (
            <p className="m-0 mt-1 text-[12px] leading-[19px] text-[#5B5959]">
              {Math.round(Number(request.ai.confidencePercent))}% AI Confidence based on similar reported cases
            </p>
          )}
        </div>
      )}
    </section>
  );
}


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


export default function MyRequestDetails() {
  const navigate = useNavigate();
  const { requestId } = useParams();

  // null = still loading; the view retains the submitted request and any open quotation.
  const [request, setRequest] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [modal, setModal] = useState(null); // null | 'approve' | 'decline'
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getServiceRequest(requestId)
      .then((data) => {
        if (cancelled) return;
        const view = toRequestView(data.request);
        setRequest({ id: data.request.id, ...view });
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
    setActionError('');
    setModal('decline');
  };

  const handleConfirmDecline = async (reason) => {
    if (busy) return;
    setBusy(true);
    try {
      await respondToQuotation(request.id, { approve: false, reason });
      setModal(null);
      navigate('/customer/requests?tab=declined');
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
        <p className="m-0 mt-8 font-[Inter] text-[15px] text-[#7C7979]">Loading request…</p>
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

          {request && <RequestSummary request={request} />}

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
        <RejectionReasonModal onClose={() => setModal(null)} onConfirm={handleConfirmDecline} />
      )}
    </CustomerSidebar>
  );
}