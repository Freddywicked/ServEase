import { useState } from 'react';
import { X } from 'lucide-react';

const BUTTON =
  'box-border h-[38px] min-w-[110px] cursor-pointer rounded-[10px] border border-[#B1A8A8] px-4 font-[Inter] text-[13px] font-bold text-white disabled:cursor-not-allowed disabled:opacity-60';

function ModalShell({ title, children, onClose, busy }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="additional-payment-modal-title"
        className="relative box-border w-full max-w-[460px] rounded-[14px] border border-[#818080] bg-white p-6 shadow-xl"
      >
        <button
          type="button"
          aria-label="Close"
          onClick={onClose}
          disabled={busy}
          className="absolute right-3 top-3 cursor-pointer border-0 bg-transparent p-1 disabled:cursor-not-allowed"
        >
          <X size={20} />
        </button>
        <h2 id="additional-payment-modal-title" className="m-0 pr-8 font-[Inter] text-[20px] font-bold text-[#292727]">
          {title}
        </h2>
        {children}
      </section>
    </div>
  );
}

export function AdditionalPaymentChoiceModal({ request, busy, error, onClose, onPayNow, onPayLater }) {
  const amount = Number(request.additionalPayment.amount || 0);
  return (
    <ModalShell title="Additional Payment" onClose={onClose} busy={busy}>
      <p className="m-0 mt-4 font-[Inter] text-[14px] leading-[21px] text-[#484040]">
        Approve ₱{amount.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} for the
        additional parts? Choose whether to pay now or add it to your final payment.
      </p>
      {error && <p role="alert" className="m-0 mt-3 font-[Inter] text-[13px] text-[#B91C1C]">{error}</p>}
      <div className="mt-6 flex flex-wrap justify-end gap-3">
        <button type="button" onClick={onPayLater} disabled={busy} className={`${BUTTON} bg-[#DEBF6A]`}>
          {busy ? 'Please wait…' : 'Pay Later'}
        </button>
        <button type="button" onClick={onPayNow} disabled={busy} className={`${BUTTON} bg-[#167713]`}>
          {busy ? 'Please wait…' : 'Pay Now'}
        </button>
      </div>
    </ModalShell>
  );
}

export function RejectAdditionalPaymentModal({ request, busy, error, onClose, onConfirm }) {
  const [step, setStep] = useState('warning');
  const [reason, setReason] = useState('');

  return (
    <ModalShell title={step === 'warning' ? 'Warning!' : 'Reason for Rejection'} onClose={onClose} busy={busy}>
      {step === 'warning' ? (
        <>
          <p className="m-0 mt-4 font-[Inter] text-[14px] leading-[21px] text-[#484040]">
            Decline the additional payment requested by {request.providerName}? The service provider will be notified.
          </p>
          <div className="mt-6 flex justify-end gap-3">
            <button type="button" onClick={onClose} disabled={busy} className={`${BUTTON} bg-[#7C7979]`}>
              Cancel
            </button>
            <button type="button" onClick={() => setStep('reason')} disabled={busy} className={`${BUTTON} bg-[#C62828]`}>
              Confirm
            </button>
          </div>
        </>
      ) : (
        <>
          <label htmlFor="additional-payment-reject-reason" className="mt-4 block font-[Inter] text-[13px] text-[#484040]">
            State a proper reason for rejection.
          </label>
          <textarea
            id="additional-payment-reject-reason"
            autoFocus
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            maxLength={500}
            rows={5}
            disabled={busy}
            className="mt-2 box-border w-full resize-none rounded-[10px] border border-[#818080] p-3 font-[Inter] text-[14px] outline-none focus:border-[#0255AF]"
          />
          {error && <p role="alert" className="m-0 mt-3 font-[Inter] text-[13px] text-[#B91C1C]">{error}</p>}
          <div className="mt-4 flex justify-end">
            <button
              type="button"
              onClick={() => onConfirm(reason.trim())}
              disabled={busy || !reason.trim()}
              className={`${BUTTON} bg-[#C62828]`}
            >
              {busy ? 'Sending…' : 'Send'}
            </button>
          </div>
        </>
      )}
    </ModalShell>
  );
}
