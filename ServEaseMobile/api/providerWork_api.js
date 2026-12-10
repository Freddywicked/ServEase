import { request } from './client';

export const getProviderJobs = () => request('/provider/jobs');
export const getProviderJob = (jobId) => request(`/provider/jobs/${jobId}`);
export const MAX_UPDATE_ATTACHMENTS = 5;
export const updateJobStatus = (jobId, { stage, notes, media = [] }) => {
    if (media.length > MAX_UPDATE_ATTACHMENTS) {
        throw new Error(`You can attach up to ${MAX_UPDATE_ATTACHMENTS} photos or videos per update.`);
    }
    if (media.length > 0) {
        const form = new FormData();
        form.append('stage', stage);
        form.append('notes', notes || '');
        media.forEach((m, index) => {
            form.append('attachments', {
                uri: m.uri,
                type: m.type || (m.isVideo ? 'video/mp4' : 'image/jpeg'),
                name: m.fileName || `update-${index}.${m.isVideo ? 'mp4' : 'jpg'}`,
            });
        });
        return request(`/provider/jobs/${jobId}/status`, {
            method: 'PATCH',
            body: form,
            timeoutMs: media.some((m) => m.isVideo) ? 180000 : 60000,
        });
    }
    return request(`/provider/jobs/${jobId}/status`, { method: 'PATCH', body: { stage, notes } });
};

export const getProviderJobQuotations = () => request('/provider/jobs/quotations?includePaymentRequests=true');

export const acceptNegotiation = (jobId, paymentRequestId) =>
    request(
        `/provider/jobs/${encodeURIComponent(jobId)}/payment-requests/${encodeURIComponent(paymentRequestId)}/negotiation/accept`,
        { method: 'POST' },
    );
export const rejectNegotiation = (jobId, paymentRequestId, reason) =>
    request(
        `/provider/jobs/${encodeURIComponent(jobId)}/payment-requests/${encodeURIComponent(paymentRequestId)}/negotiation/reject`,
        { method: 'POST', body: { reason } },
    );

export const notifyAdditionalParts = (jobId, { additionalCost, notes }) =>
    request(`/provider/jobs/${jobId}/additional-parts`, {
        method: 'POST',
        body: { additionalCost, notes },
    });

//messages
export const getConversations = () => request('/conversations');
export const getConversationMessages = (conversationId) =>
    request(`/conversations/${conversationId}/messages`);
export const sendConversationMessage = (conversationId, text) =>
    request(`/conversations/${conversationId}/messages`, { method: 'POST', body: { text } });
export const deleteConversation = (conversationId) =>
    request(`/conversations/${encodeURIComponent(conversationId)}`, { method: 'DELETE' });

//earnings
export const getProviderEarnings = () => request('/provider/earnings');