import { API_BASE_URL as BASE_URL, getToken } from './client';
const API_PREFIX = ''; // see ADAPT #1
const API_BASE_URL = `${BASE_URL}${API_PREFIX}`;
const DEFAULT_TIMEOUT_MS = 15000;
const DIAGNOSIS_TIMEOUT_MS = 60000;
const getAccessToken = getToken;
const toCamelCase = (key) => key.replace(/_([a-z0-9])/g, (match, char) => char.toUpperCase());
const camelizeKeys = (value) => {
    if (Array.isArray(value)) return value.map(camelizeKeys);
    if (value && typeof value === 'object') {
        return Object.fromEntries(Object.entries(value).map(([key, inner]) => [toCamelCase(key), camelizeKeys(inner)]));
    }
    return value;
};

const pick = (key) => (data) => (data && !Array.isArray(data) && data[key] !== undefined ? data[key] : data);

export class ApiError extends Error {
    constructor(message, { status = 0, code = null } = {}) {
        super(message);
        this.name = 'ApiError';
        this.status = status;
        this.code = code;
    }
}

const buildQuery = (query) => {
    if (!query) return '';
    const parts = Object.entries(query)
        .filter(([, value]) => value !== undefined && value !== null && value !== '')
        .map(([key, value]) => {
            const text = Array.isArray(value) ? value.join(',') : String(value);
            return `${encodeURIComponent(key)}=${encodeURIComponent(text)}`;
        });
    return parts.length ? `?${parts.join('&')}` : '';
};

export const request = async (path, { method = 'GET', query, body, formData, headers, timeoutMs = DEFAULT_TIMEOUT_MS, signal } = {}) => {
    const token = await getAccessToken();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    if (signal) {
        if (signal.aborted) controller.abort();
        else signal.addEventListener('abort', () => controller.abort());
    }

    try {
        const response = await fetch(`${API_BASE_URL}${path}${buildQuery(query)}`, {
            method,
            headers: {
                Accept: 'application/json',
                ...(body ? { 'Content-Type': 'application/json' } : {}),
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
                ...headers,
            },
            body: formData || (body ? JSON.stringify(body) : undefined),
            signal: controller.signal,
        });

        const payload = response.status === 204 ? null : await response.json().catch(() => null);
        if (!response.ok) {
            const details = payload?.details ?? payload?.error?.details;
            const detailMessages =
                details && typeof details === 'object'
                    ? Object.values(details).filter((value) => typeof value === 'string')
                    : [];
            throw new ApiError(detailMessages.length ? detailMessages.join('\n') : payload?.message || `Request failed (${response.status})`, {
                status: response.status,
                code: payload?.code ?? null,
            });
        }
        return camelizeKeys(payload && payload.data !== undefined ? payload.data : payload);
    } catch (error) {
        if (error instanceof ApiError) throw error;
        if (error.name === 'AbortError') {
            throw new ApiError('The request timed out. Please try again.', { code: 'TIMEOUT' });
        }
        throw new ApiError('Network error. Check your connection and try again.', { code: 'NETWORK' });
    } finally {
        clearTimeout(timer);
    }
};

//step 1
export const getCategories = () => request('/categories').then(pick('categories'));
export const getAppointmentTimeSlots = () => request('/appointment-time-slots').then(pick('timeSlots'));
export const uploadServiceRequestPhoto = (asset) => {
    const formData = new FormData();
    formData.append('photo', {
        uri: asset.uri,
        name: asset.fileName || `photo-${Date.now()}.jpg`,
        type: asset.type || 'image/jpeg',
    });
    return request('/service-requests/photos', { method: 'POST', formData, timeoutMs: 60000 }).then(pick('photo'));
};

export const uploadServiceRequestVideo = (asset) => {
    const formData = new FormData();
    formData.append('video', {
        uri: asset.uri,
        name: asset.fileName || `video-${Date.now()}.mp4`,
        type: asset.type || 'video/mp4',
    });
    return request('/service-requests/videos', { method: 'POST', formData, timeoutMs: 180000 }).then(pick('video'));
};

// Reverse-geocodes on the backend so the Google Maps key never ships inside the app.
export const reverseGeocode = ({ latitude, longitude }) =>
    request('/location/reverse-geocode', { query: { latitude, longitude } }).then(pick('location'));
export const getRadiusMap = ({ latitude, longitude, radiusKm }) =>
    request('/location/radius-map', { query: { latitude, longitude, radiusKm } }).then(pick('mapImageUri'));

//step 2

export const diagnoseServiceRequest = (draft, { signal } = {}) =>
    request('/service-requests/diagnose', {
        method: 'POST',
        body: {
            category: draft.categoryKey,
            description: draft.description.trim(),
            photoPath: draft.photoPath,
            latitude: draft.location?.latitude ?? null,
            longitude: draft.location?.longitude ?? null,
        },
        timeoutMs: DIAGNOSIS_TIMEOUT_MS,
        signal,
    }).then(pick('diagnosis'));

//step 3.1
export const getRecommendedProviders = ({
    categoryKey, latitude, longitude, preferredDate, preferredTime, radiusKm, serviceLocationType, exclude,
}) =>
    request('/service-providers/recommended', {
        query: {
            category: categoryKey, latitude, longitude, preferredDate, preferredTime, radiusKm, serviceLocationType, exclude,
        },
    }).then(pick('providers'));

//step 3.2
export const createServiceRequest = (draft, extra = {}) =>
    request('/service-requests', {
        method: 'POST',
        headers: { 'Idempotency-Key': draft.clientRequestId },
        body: {
            clientRequestId: draft.clientRequestId,
            category: draft.categoryKey,
            description: draft.description.trim(),
            photoPath: draft.photoPath,
            attachmentPaths: (draft.mediaItems ?? [])
                .filter((item) => item.path && item.status !== 'uploading')
                .map((item) => ({ path: item.path, type: item.type })),
            searchRadiusKm: draft.searchRadiusKm ?? null,
            latitude: draft.location?.latitude ?? null,
            longitude: draft.location?.longitude ?? null,
            address: draft.location?.address ?? null,
            preferredDate: draft.preferredDate,
            preferredTime: draft.preferredTime,
            serviceLocationType: draft.serviceLocationType ?? null,
            aiDiagnosis: draft.aiDiagnosis,
            providerId: extra.providerId ?? draft.providerId ?? null,
            resolvedByAi: Boolean(extra.resolvedByAi),
        },
    });

//customer dashboard

export const getActiveRepair = async () => {
    try {
        const data = await request('/service-requests/active');
        if (Array.isArray(data?.activeRepairs)) return data.activeRepairs;
        return pick('activeRepair')(data);
    } catch (error) {
        if (error.status === 404 && !/^(Cannot |Route not found)/.test(error.message)) return null;
        throw error;
    }
};

export const getNotifications = ({ limit, audience } = {}) => request('/notifications', { query: { limit, audience } }).then(pick('notifications'));
export const getUnreadNotificationCount = ({ audience } = {}) =>
    request('/notifications/unread-count', { query: { audience } }).then((data) => {
        const count = Number(data?.count ?? data?.unreadCount ?? 0);
        return Number.isFinite(count) && count > 0 ? count : 0;
    });

export const markNotificationsSeen = ({ audience } = {}) =>
    request('/notifications/mark-seen', { method: 'PATCH', query: { audience } });

//repair tracking customer
export const getTrackedRequests = () =>
    request('/service-requests/tracking', { query: { includeAwaitingPayment: true } });
export const acceptScheduleProposal = (requestId, proposalId) =>
    request(`/service-requests/${requestId}/schedule-proposals/${proposalId}/accept`, { method: 'POST' });
export const rejectScheduleProposal = (requestId, proposalId) =>
    request(`/service-requests/${requestId}/schedule-proposals/${proposalId}/reject`, { method: 'POST' });

const requireReason = (reason) => {
    const trimmed = String(reason ?? '').trim();
    return trimmed ? trimmed : null;
};
const missingReason = () => Promise.reject(new Error('State a reason for rejection.'));

// Customer answers a provider's request for additional payment. Backend notifies the provider.
export const approveAdditionalPayment = (requestId, paymentRequestId) =>
    request(`/service-requests/${requestId}/payment-requests/${paymentRequestId}/approve`, { method: 'POST' });
// Explicitly defer an approved extra to the final payment. Approval alone must not remove its card.
export const deferAdditionalPayment = (requestId, paymentRequestId) =>
    request(`/service-requests/${requestId}/payment-requests/${paymentRequestId}/pay-later`, { method: 'POST' });
// Decline sends the trimmed reason collected by the Track "Reason for Rejection" modal (shown after
// the "Warning!" confirmation), so the provider can see why the additional payment was declined.
export const rejectAdditionalPayment = (requestId, paymentRequestId, { reason } = {}) => {
    const trimmed = requireReason(reason);
    if (!trimmed) return missingReason();
    return request(`/service-requests/${requestId}/payment-requests/${paymentRequestId}/reject`, {
        method: 'POST',
        body: { reason: trimmed },
    });
};

export const respondToQuotation = (requestId, { approve, reason }) =>
    request(`/service-requests/${requestId}/quotation/respond`, {
        method: 'POST',
        body: { approve, ...(approve ? {} : { reason: String(reason ?? '').trim() }) },
    });

export const negotiateAdditionalPayment = (requestId, paymentRequestId, { proposedAmount, message }) =>
    request(`/service-requests/${requestId}/payment-requests/${paymentRequestId}/negotiate`, {
        method: 'POST',
        body: { proposedAmount, message },
    });

export const normalizeRepairDetails = (data) => ({
    ...(data || {}),
    steps: (Array.isArray(data?.steps) ? data.steps : []).map((step) => ({
        ...step,
        timestamp: step.timestamp ?? step.updatedAt ?? null,
        updates: (Array.isArray(step.updates) ? step.updates : []).map((update) => ({
            ...update,
            note: update.note ?? update.notes ?? '',
            createdAt: update.createdAt ?? update.updatedAt ?? null,
            media: Array.isArray(update.media)
                ? update.media
                : (Array.isArray(update.attachments) ? update.attachments : []),
        })),
    })),
});

export const getRepairDetails = (requestId) =>
    request(`/service-requests/${requestId}/repair-details`).then(normalizeRepairDetails);

export const getMyServiceRequests = () => request('/service-requests').then(pick('requests'));

export const getServiceRequest = (requestId) => request(`/service-requests/${requestId}`).then(pick('request'));

export const payForServiceRequest = (requestId, { amount, method, stage, paymentRequestId }) =>
    request(`/service-requests/${requestId}/payment`, {
        method: 'POST',
        body: { amount, method, stage, ...(stage === 'additional' && paymentRequestId ? { paymentRequestId } : {}) },
    });

export const getPaymentDue = (requestId, { paymentRequestId } = {}) =>
    request(`/service-requests/${requestId}/payment-due`, { query: { paymentRequestId } });

export const getPaymentStatus = (requestId) =>
    request(`/service-requests/${requestId}/payment-status`).then(pick('payment'));

export const rateServiceRequest = (requestId, { rating, review }) =>
    request(`/service-requests/${requestId}/rating`, { method: 'POST', body: { rating, review } });

const currentCalendarQuery = () => {
    const now = new Date();
    const pad = (value) => String(value).padStart(2, '0');
    return {
        date: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`,
        slot: `${pad(now.getHours())}:00`,
    };
};

export const browseServiceProviders = ({ category, search, available, sort } = {}) =>
    request('/service-providers', {
        query: { category, search, available: available ? true : undefined, sort, ...currentCalendarQuery() },
    }).then(pick('providers'));

export const getServiceProviderDetails = (providerId) =>
    request(`/service-providers/${encodeURIComponent(providerId)}`, { query: currentCalendarQuery() }).then(pick('provider'));

//provider side
export const getProviderDashboard = () => request('/provider/dashboard');

export const getIncomingRequests = ({ filter = 'all' } = {}) =>
    request('/provider/service-requests', { query: { filter } }).then(pick('requests'));

export const getProviderServiceRequest = (requestId) => request(`/provider/service-requests/${requestId}`).then(pick('request'));

export const acceptServiceRequest = (requestId) =>
    request(`/provider/service-requests/${requestId}/accept`, { method: 'POST' });

export const declineServiceRequest = (requestId, { reason } = {}) => {
    const trimmed = requireReason(reason);
    if (!trimmed) return missingReason();
    return request(`/provider/service-requests/${requestId}/decline`, { method: 'POST', body: { reason: trimmed } });
};

export const submitQuotation = (requestId, { laborCost, partsCost, remarks }) =>
    request(`/provider/service-requests/${requestId}/quotation`, {
        method: 'POST',
        body: { laborCost, partsCost, remarks },
    });

export const proposeSchedule = (requestId, { scheduledAt, reason }) =>
    request(`/provider/service-requests/${requestId}/schedule-proposals`, {
        method: 'POST',
        body: { scheduledAt, reason },
    });

export const requestAdditionalPayment = (requestId, { amount, reason }) =>
    request(`/provider/service-requests/${requestId}/payment-requests`, {
        method: 'POST',
        body: { amount, reason },
    });

export const updateJobProgress = (requestId, { step }) =>
    request(`/provider/service-requests/${requestId}/progress`, { method: 'POST', body: { step } });

export const completeJob = (requestId) =>
    request(`/provider/service-requests/${requestId}/complete`, { method: 'POST' });

export const getProviderBadgeCounts = () => request('/provider/badge-counts');

export const markProviderBadgeSeen = (tab) =>
    request('/provider/badge-counts/seen', { method: 'POST', body: { tab } });
