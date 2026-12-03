import CustomerSidebar from '../components/CustomerSidebar';
import { HistoryListView } from '../components/HistoryShared';
import { getCustomerHistory } from '../api/client';

/* =====================================================================================
   HISTORY (customer) — live data
   Route: /customer/history
   -------------------------------------------------------------------------------------
   GET /api/service-requests/history?type=requests
   -> { items: [{ id, requestNumber, type: 'request', title, providerName, date, status, amount? }] }
   ONE row per finished request (completed / declined / cancelled...). `amount` is everything the
   customer paid for it. Clicking a row opens /customer/history/:requestNumber (HistoryDetails.jsx),
   which holds the whole request: repair, payments and the Rate and Review state.
   The "Search details" bar filters the loaded rows.
   ===================================================================================== */

const fetchHistory = () => getCustomerHistory('requests');

const detailsPath = (item) =>
  item.requestNumber ? `/customer/history/${encodeURIComponent(item.requestNumber)}` : null;

export default function History() {
  return (
    <CustomerSidebar>
      <HistoryListView fetchHistory={fetchHistory} detailsPath={detailsPath} personKey="providerName" />
    </CustomerSidebar>
  );
}