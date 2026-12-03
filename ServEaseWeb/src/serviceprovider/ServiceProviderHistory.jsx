import ServiceProviderSidebar from '../components/ServiceProviderSidebar.jsx';
import { HistoryListView } from '../components/HistoryShared';
import { getProviderHistory } from '../api/client';

/* =====================================================================================
   SERVICE PROVIDER HISTORY — live data
   Route: /serviceprovider/history   (opened from "View All" in the dashboard History card)
   -------------------------------------------------------------------------------------
   GET /api/provider/history
   -> { items: [{ id, requestNumber, type: 'request', title, customerName, date, status, amount? }] }
   ONE row per finished request (completed and paid, declined or cancelled). `amount` is what the
   provider earned. Clicking a row opens /serviceprovider/history/:requestNumber
   (ProviderHistoryDetails.jsx): the request, repair, payments and the customer's review.
   ===================================================================================== */

const detailsPath = (item) =>
  item.requestNumber ? `/serviceprovider/history/${encodeURIComponent(item.requestNumber)}` : null;

export default function ServiceProviderHistory() {
  return (
    <ServiceProviderSidebar>
      <HistoryListView fetchHistory={getProviderHistory} detailsPath={detailsPath} personKey="customerName" />
    </ServiceProviderSidebar>
  );
}