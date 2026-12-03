import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import ServiceProviderSidebar from '../components/ServiceProviderSidebar.jsx';
import { BUTTON_PRIMARY, HistoryDetailsView } from '../components/HistoryShared';
import { PaymentReceiptModal, STAGE_COPY, buildReceipt } from '../customer/Payment';
import { getProviderHistoryDetails } from '../api/client';

/* =====================================================================================
   PROVIDER HISTORY DETAILS — live data
   Route: /serviceprovider/history/:requestId   (opened from a row in ServiceProviderHistory.jsx)
   -------------------------------------------------------------------------------------
   GET /api/provider/history/:requestId   (getProviderHistoryDetails, workflow_controllers.js)
   -> { requestNumber, description, attachments: [{ url, type }],
        customer: { name, address, photo },
        timeline: [{ label, date }],
        payments: [{ label, amount }], netEarnings,
        receipt (final payment) | null,
        review: { rating, comment } | null }
   While `review` is null (the customer has not rated yet) the "Customer Review" section is blank.
   ===================================================================================== */

export default function ProviderHistoryDetails() {
  const { requestId } = useParams();
  const [details, setDetails] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [receiptOpen, setReceiptOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    getProviderHistoryDetails(requestId)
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

  const earningRows = (details?.payments ?? []).map((p) => ({ label: p.label, amount: p.amount }));
  const receipt = details?.receipt ? buildReceipt(details.receipt, null, { stage: 'final' }) : null;

  return (
    <ServiceProviderSidebar>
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
            heading="History Details"
            requestNumber={details.requestNumber}
            personTitle="Customer Information"
            person={details.customer}
            concernTitle="Customer Concern"
            concern={details.description}
            attachments={details.attachments ?? []}
            timeline={details.timeline ?? []}
            paymentTitle="Earnings"
            payments={earningRows}
            total={earningRows.length > 0 ? details.netEarnings : undefined}
            totalLabel="Total Payment"
            review={details.review ?? null}
          >
            {receipt && (
              <button type="button" onClick={() => setReceiptOpen(true)} className={BUTTON_PRIMARY}>
                View Receipt
              </button>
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
    </ServiceProviderSidebar>
  );
}