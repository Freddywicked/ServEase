import { useEffect, useRef, useState } from 'react';
import * as api from '../api/client';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

/* ───────────────────────── Report a Problem ───────────────────────── */

function WarningIcon({ className = '', color = '#FFDD03' }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path d="M12 2.2 1.2 21h21.6L12 2.2Z" fill={color} />
      <rect x="11" y="8.5" width="2" height="6.5" rx="1" fill={color === '#FFFFFF' ? '#CAB94B' : '#7A6A00'} />
      <circle cx="12" cy="17.6" r="1.2" fill={color === '#FFFFFF' ? '#CAB94B' : '#7A6A00'} />
    </svg>
  );
}

function CloseButton({ onClick, disabled }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label="Close"
      className="absolute right-[26px] top-[26px] flex h-[24px] w-[24px] cursor-pointer items-center justify-center border-0 bg-transparent p-0 disabled:cursor-not-allowed"
    >
      <svg viewBox="0 0 24 24" className="h-[19px] w-[19px]" aria-hidden="true">
        <path d="M4 4 20 20M20 4 4 20" stroke="#000" strokeWidth="3" strokeLinecap="round" />
      </svg>
    </button>
  );
}

// Dark overlay + white panel shared by all four report modals.
function ModalShell({ onClose, busy = false, maxWidth = 835, children, label }) {
  useEffect(() => {
    const onKey = (event) => {
      if (event.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, busy]);

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-black/35 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={label}
        className="relative my-auto w-full rounded-[10px] bg-white"
        style={{ maxWidth }}
      >
        <CloseButton onClick={onClose} disabled={busy} />
        {children}
      </div>
    </div>
  );
}

function ReportTypeModal({ onClose, onPick }) {
  return (
    <ModalShell onClose={onClose} label="Report a Problem">
      <div className="flex flex-col items-center px-6 pb-[73px] pt-[43px] text-center">
        <h2 className="m-0 flex h-[68px] items-center font-[Quicksand] text-[36px] font-bold leading-[32px] text-[#005FCA]">
          Report a Problem
        </h2>
        <p className="m-0 mt-[2px] font-[Roboto] text-[20px] font-medium leading-[23px] text-[#292727]">
          What type of report are you going to submit?
        </p>
        <div className="mt-[50px] flex w-full max-w-[477px] flex-col gap-[20px]">
          <button
            type="button"
            onClick={() => onPick('system')}
            className="flex h-[135px] w-full cursor-pointer items-center justify-center gap-[14px] rounded-[10px] border-0 bg-[#3B75B3] p-0 font-[SF_Pro,system-ui,sans-serif] text-[16px] font-bold leading-[19px] text-white"
          >
            <WarningIcon className="h-[32px] w-[33px]" />
            Report a System Error
          </button>
          <button
            type="button"
            onClick={() => onPick('user')}
            className="flex h-[135px] w-full cursor-pointer items-center justify-center gap-[14px] rounded-[10px] border-0 bg-[#04A5A5] p-0 font-[SF_Pro,system-ui,sans-serif] text-[16px] font-bold leading-[19px] text-white"
          >
            <WarningIcon className="h-[32px] w-[33px]" />
            Report a User
          </button>
        </div>
      </div>
    </ModalShell>
  );
}

const inputClass =
  'box-border w-full rounded-[10px] border border-[#B1A8A8] bg-[#FFFDFD] px-[14px] font-[SF_Pro,system-ui,sans-serif] text-[14px] leading-[24px] text-[#292727] outline-none placeholder:text-[#6F6F6F] focus:border-[#0255AF]';
const labelClass =
  'mb-[2px] mt-[14px] block font-[SF_Pro,system-ui,sans-serif] text-[15px] font-[590] leading-[26px] text-[#5B5959]';

// Report Form modal. kind = 'system' (Report a System Error) | 'user' (Report a User).
// On "Send Report" the report is sent to the backend as multipart/form-data:
//   POST /api/reports  { type: 'system_error' | 'user_report', reporter_role, subject, details,
//                        reported_user_name (user reports only), images (optional files) }
// The reporter is taken from the auth token on the server. Admins read these in ReportsAndErrors.jsx.
function ReportFormModal({ kind, reporterRole, onClose, onSubmitted }) {
  const isUser = kind === 'user';
  const [subject, setSubject] = useState('');
  const [username, setUsername] = useState('');
  const [details, setDetails] = useState('');
  const [image, setImage] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const fileRef = useRef(null);

  useEffect(() => {
    if (!image) {
      setPreviewUrl('');
      return undefined;
    }
    const url = URL.createObjectURL(image);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [image]);

  const pickImage = (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Please choose an image file.');
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setError('The image must be 5 MB or smaller.');
      return;
    }
    setError('');
    setImage(file);
  };

  const submit = async () => {
    if (sending) return;
    if (!subject.trim()) return setError('Please enter a subject.');
    if (isUser && !username.trim()) return setError('Please enter the username of the user you are reporting.');
    if (!details.trim()) return setError('Please enter the report details.');

    setSending(true);
    setError('');
    try {
      await api.submitReport({
        type: isUser ? 'user_report' : 'system_error',
        reporterRole,
        subject: subject.trim(),
        details: details.trim(),
        reportedUserName: isUser ? username.trim().replace(/^@/, '') : undefined,
        images: image ? [image] : [],
      });
      onSubmitted();
    } catch (err) {
      setError(err?.message || "Couldn't send your report. Please try again.");
      setSending(false);
    }
  };

  return (
    <ModalShell onClose={onClose} busy={sending} label="Report Form">
      <div className="px-[45px] pb-[33px] pt-[43px]">
        <h2 className="m-0 font-[Quicksand] text-[24px] font-bold leading-[32px] text-[#3F3F3F]">Report Form</h2>
        <p className="m-0 font-[SF_Pro,system-ui,sans-serif] text-[16px] italic leading-[27px] text-[#5B5959]">
          {isUser ? 'User Report' : 'System Error'}
        </p>

        <label htmlFor="report-subject" className={labelClass}>
          Subject
        </label>
        <input
          id="report-subject"
          type="text"
          value={subject}
          maxLength={150}
          onChange={(e) => setSubject(e.target.value)}
          placeholder="Enter subject report"
          className={`${inputClass} h-[42px]`}
        />

        {isUser && (
          <>
            <label htmlFor="report-username" className={labelClass}>
              Username
            </label>
            <input
              id="report-username"
              type="text"
              value={username}
              maxLength={80}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Enter the username of the one being reported"
              className={`${inputClass} h-[42px]`}
            />
          </>
        )}

        <label htmlFor="report-details" className={labelClass}>
          Details
        </label>
        <textarea
          id="report-details"
          value={details}
          maxLength={2000}
          onChange={(e) => setDetails(e.target.value)}
          placeholder="Enter report details"
          className={`${inputClass} h-[98px] resize-none py-[8px] text-[12px] leading-[20px]`}
        />

        <input ref={fileRef} type="file" accept="image/*" onChange={pickImage} className="hidden" />
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="mt-[10px] box-border flex h-[111px] w-full cursor-pointer flex-col items-center justify-center gap-[2px] overflow-hidden rounded-[10px] border border-[#B1A8A8] bg-white p-0"
        >
          {previewUrl ? (
            <>
              <img src={previewUrl} alt="Selected" className="h-[72px] max-w-full rounded-[6px] object-contain" />
              <span className="max-w-[90%] truncate font-[SF_Pro,system-ui,sans-serif] text-[11px] leading-[14px] text-[#484040]">
                {image?.name} — click to change
              </span>
            </>
          ) : (
            <>
              <svg viewBox="0 0 24 24" className="h-[32px] w-[32px]" aria-hidden="true">
                <rect x="3" y="3.5" width="18" height="17" rx="2.5" fill="#3F3F3F" />
                <circle cx="9" cy="9.5" r="2" fill="#fff" />
                <path d="M4.5 18.5 10 12.5l3 3 2.5-2.5 4 5.5H4.5Z" fill="#fff" />
              </svg>
              <span className="font-[SF_Pro,system-ui,sans-serif] text-[10px] leading-[12px] text-[#484040]">
                Upload Image
              </span>
            </>
          )}
        </button>

        <div className="mt-[14px] flex items-center justify-end gap-[16px]">
          {error && (
            <p role="alert" className="m-0 flex-1 font-[SF_Pro,system-ui,sans-serif] text-[12px] leading-[16px] text-[#B91C1C]">
              {error}
            </p>
          )}
          <button
            type="button"
            onClick={submit}
            disabled={sending}
            className="box-border h-[37px] w-[169px] shrink-0 cursor-pointer rounded-[10px] border border-[#B1A8A8] bg-[linear-gradient(270deg,#04A5A5_0%,#0255AF_100%)] p-0 text-center font-[SF_Pro,system-ui,sans-serif] text-[15px] font-bold leading-[26px] text-white disabled:cursor-not-allowed disabled:opacity-70"
          >
            {sending ? 'Sending…' : 'Send Report'}
          </button>
        </div>
      </div>
    </ModalShell>
  );
}

// Shown after either kind of report was saved.
function ReportSubmittedModal({ onClose }) {
  return (
    <ModalShell onClose={onClose} maxWidth={500} label="Report Submitted">
      <div className="flex flex-col items-center px-[58px] pb-[40px] pt-[52px] text-center">
        <h2 className="m-0 font-[SF_Pro,system-ui,sans-serif] text-[15px] font-bold leading-[26px] text-[#414141]">
          Report Submitted!
        </h2>
        <p className="m-0 mt-[14px] max-w-[300px] font-[SF_Pro,system-ui,sans-serif] text-[13px] leading-[22px] text-[#5B5959]">
          Your report has been submitted, we will notify the admin about this.
        </p>
        <button
          type="button"
          onClick={onClose}
          className="mt-[44px] box-border h-[50px] w-full max-w-[384px] cursor-pointer rounded-[10px] border border-[#B1A8A8] bg-[linear-gradient(90deg,#0255AF_0%,#04A5A5_100%)] p-0 font-[SF_Pro,system-ui,sans-serif] text-[15px] font-bold leading-[26px] text-white"
        >
          Done
        </button>
      </div>
    </ModalShell>
  );
}

// "Report a Problem" button + the whole modal flow (choose type -> form -> submitted).
// Used by CustomerProfile.jsx and ServiceProviderProfile.jsx; place it wherever the button
// should appear (wrap it in a div to position it).
export default function ReportProblem({ reporterRole = 'customer' }) {
  // null | 'choose' | 'system' | 'user' | 'submitted'
  const [step, setStep] = useState(null);
  const close = () => setStep(null);

  return (
    <>
      <button
        type="button"
        onClick={() => setStep('choose')}
        className="flex h-[67px] w-[258px] cursor-pointer items-center justify-center gap-[14px] rounded-[10px] border-0 bg-[#CAB94B] p-0 font-[SF_Pro,system-ui,sans-serif] text-[15px] font-bold leading-[18px] text-white"
      >
        <WarningIcon className="h-[30px] w-[30px]" color="#FFFFFF" />
        Report a Problem
      </button>

      {step === 'choose' && <ReportTypeModal onClose={close} onPick={setStep} />}
      {(step === 'system' || step === 'user') && (
        <ReportFormModal key={step} kind={step} reporterRole={reporterRole} onClose={close} onSubmitted={() => setStep('submitted')} />
      )}
      {step === 'submitted' && <ReportSubmittedModal onClose={close} />}
    </>
  );
}