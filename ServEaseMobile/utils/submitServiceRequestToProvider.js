import { createServiceRequest } from '../api/servicerequest_api';
import { useServiceRequestDraftStore } from '../store/ServiceRequestDraftStore';

// Submits the existing draft to the provider chosen on ProviderDetails. Both AI exit paths
// use this helper so the request body, response handling, and confirmation data stay identical.
export const submitServiceRequestToProvider = async () => {
    const draft = useServiceRequestDraftStore.getState();
    if (!draft.providerId) throw new Error('Choose a service provider before submitting this request.');

    const created = await createServiceRequest(draft, { providerId: draft.providerId });
    useServiceRequestDraftStore.getState().setDraft({
        submittedRequestId: created.requestId,
        submittedReferenceCode: created.referenceCode,
    });
    return created;
};
