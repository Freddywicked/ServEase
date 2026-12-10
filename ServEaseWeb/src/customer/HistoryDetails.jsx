import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import CustomerSidebar from '../components/CustomerSidebar';
import { BUTTON_GOLD, BUTTON_PRIMARY, HistoryDetailsView } from '../components/HistoryShared';
import { PaymentReceiptModal, STAGE_COPY, buildReceipt } from './Payment';
import { getCustomerHistoryDetails } from '../api/client';

export default function HistoryDetails() {
  const { requestId } = useParams();
  const [details, setDetails] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [receiptOpen, setReceiptOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    getCustomerHistoryDetails(requestId)
      .then((data) => {
        if (!cancelled) setDetails(data);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || 'Could not load this history entry.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [requestId]);

  const paymentRows = details
    ? [
        ...(details.payments ?? []).map((p) => ({ label: p.label, amount: p.amount })),
        ...(details.serviceFee != null ? [{ label: 'Service Fee', amount: details.serviceFee }] : []),
      ]
    : [];
  const receipt = details?.receipt ? buildReceipt(details.receipt, null, { stage: 'final' }) : null;

  return (
    <CustomerSidebar>
      {loading ? (
        <p className="m-0 px-[35px] pt-[25px] font-[Roboto] text-[14px] font-medium text-[#817C7C]">
          Loading history…
        </p>
      ) : error || !details ? (
        <p role="alert" className="m-0 px-[35px] pt-[25px] font-[Roboto] text-[13px] text-[#B91C1C]">
          {error || 'This history entry was not found.'}
        </p>
      ) : (
        <>
          <HistoryDetailsView
            heading="History"
            requestNumber={details.requestNumber}
            personTitle="Service Provider Information"
            person={details.provider}
            concernTitle="Your Concern"
            concern={details.description}
            attachments={details.attachments ?? []}
            timeline={details.timeline ?? []}
            paymentTitle="Payment"
            payments={paymentRows}
            total={paymentRows.length > 0 ? details.totalPaid : undefined}
            totalLabel="Total paid"
          >
            {receipt && (
              <button type="button" onClick={() => setReceiptOpen(true)} className={BUTTON_PRIMARY}>
                View Receipt
              </button>
            )}
            {details.canReview && (
              <Link
                to={`/customer/requests/${encodeURIComponent(details.requestNumber)}/review`}
                className={BUTTON_GOLD}
              >
                Rate and Review
              </Link>
            )}
          </HistoryDetailsView>

          {receiptOpen && (
            <PaymentReceiptModal
              receipt={receipt}
              subtitle={STAGE_COPY.final.subtitle}
              primaryLabel="Done"
              onClose={() => setReceiptOpen(false)}
              onPrimary={() => setReceiptOpen(false)}
            />
          )}
        </>
      )}
    </CustomerSidebar>
  );
}