import CustomerSidebar from '../components/CustomerSidebar';
import { HistoryListView } from '../components/HistoryShared';
import { getCustomerHistory } from '../api/client';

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