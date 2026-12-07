import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';

/* =====================================================================================
   RejectionReasonModal — the ONE "Reason for rejection" popup for every reject / decline
   choice a customer makes (Figma "SR - ongoingrejection", 426 x 400).
   Used by:
     - MyRequestDetails.jsx   decline a quotation
     - TrackRequest.jsx       decline an additional payment (after the "Warning!" popup)
   Put this file in src/components/RejectionReasonModal.jsx.

   Props
     onConfirm(reason)  called with the trimmed reason; may return a promise. While it is
                        pending the popup is locked and shows "Sending…". If it throws, the
                        message is shown inside the popup and the customer can try again.
     onClose()          X button, Escape, or a click on the dim background.
     busy               optional: lock the popup while the parent is working.
     error              optional: error text from the parent, shown under the text box.
     title              optional, default "Reason for rejection".
   The reason is never pre-filled and Confirm stays disabled until something is typed.
   ===================================================================================== */

export default function RejectionReasonModal({
  onConfirm,
  onClose,
  busy = false,
  error = '',
  title = 'Reason for rejection',
  maxLength = 500,
}) {
  const [reason, setReason] = useState('');
  const [sending, setSending] = useState(false);
  const [localError, setLocalError] = useState('');
  const textareaRef = useRef(null);

  const locked = busy || sending;
  const canConfirm = reason.trim().length > 0 && !locked;

  useEffect(() => {
    textareaRef.current?.focus();
  }, []);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !locked) onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose, locked]);

  const handleConfirm = async () => {
    if (!canConfirm) return;
    setSending(true);
    setLocalError('');
    try {
      await onConfirm(reason.trim());
    } catch (err) {
      setLocalError(err?.message || 'Could not send your reason. Please try again.');
    } finally {
      setSending(false);
    }
  };

  const shownError = localError || error;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/35 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !locked) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="rejection-reason-title"
        className="relative box-border min-h-[400px] w-full max-w-[426px] rounded-[10px] bg-white pb-[24px] pl-[24px] pr-[40px] pt-[30px]"
      >
        <button
          type="button"
          aria-label="Close"
          onClick={onClose}
          disabled={locked}
          className="absolute right-[22px] top-[22px] flex cursor-pointer items-center justify-center border-none bg-transparent p-0 disabled:cursor-not-allowed"
        >
          <X size={22} strokeWidth={2.5} color="#000" />
        </button>

        <label
          id="rejection-reason-title"
          htmlFor="rejection-reason"
          className="block font-[Inter] text-[20px] font-bold leading-[34px] text-[#414141]"
        >
          {title}
        </label>
        <textarea
          id="rejection-reason"
          ref={textareaRef}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={maxLength}
          disabled={locked}
          className="mt-[17px] box-border block h-[236px] w-full resize-none rounded-[10px] border border-[#B1A8A8] bg-[#FFFDFD] p-3 font-[Inter] text-[14px] leading-[20px] text-[#292727] outline-none focus-visible:border-[#0255AF] focus-visible:ring-1 focus-visible:ring-[#0255AF]"
        />
        {shownError && (
          <p role="alert" className="m-0 mt-2 font-[Inter] text-[13px] text-[#B91C1C]">
            {shownError}
          </p>
        )}
        <div className="mt-[19px] flex justify-end">
          <button
            type="button"
            onClick={handleConfirm}
            disabled={!canConfirm}
            className="box-border h-[39px] w-[121px] cursor-pointer rounded-[10px] border border-[#B1A8A8] bg-[#FFFDFD] font-[Inter] text-[12px] font-bold leading-[20px] text-[#414141] hover:bg-[#F3F3F3] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#0255AF] disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-[#FFFDFD]"
          >
            {locked ? 'Sending…' : 'Confirm'}
          </button>
        </div>
      </div>
    </div>
  );
}