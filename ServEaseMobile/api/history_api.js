// History / transaction API calls (shares the base URL, token and error handling of api/client.js).
import { request } from './client';

const toList = (data) => {
    if (Array.isArray(data)) return data;
    for (const key of ['history', 'requests', 'items', 'data']) {
        if (Array.isArray(data?.[key])) return data[key];
    }
    return [];
};

// Provider: all repairs + transactions, newest first.
export const getProviderHistory = async () => toList(await request('/provider/history'));

// Provider: one request from "Request received" up to the customer's review.
export const getProviderHistoryDetails = (requestId) =>
    request(`/provider/history/${encodeURIComponent(requestId)}`);

// Customer: one request from "Request received" up to the last payment (+ whether it was reviewed).
export const getCustomerHistoryDetails = (requestId) =>
    request(`/service-requests/${encodeURIComponent(requestId)}/history`);