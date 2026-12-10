import ServiceProviderSidebar from '../components/ServiceProviderSidebar.jsx';
import { HistoryListView } from '../components/HistoryShared';
import { getProviderHistory } from '../api/client';

const detailsPath = (item) =>
  item.requestNumber ? `/serviceprovider/history/${encodeURIComponent(item.requestNumber)}` : null;

export default function ServiceProviderHistory() {
  return (
    <ServiceProviderSidebar>
      <HistoryListView fetchHistory={getProviderHistory} detailsPath={detailsPath} personKey="customerName" />
    </ServiceProviderSidebar>
  );
}