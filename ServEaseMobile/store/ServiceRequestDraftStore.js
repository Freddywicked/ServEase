import { create } from 'zustand';

// Shared draft for the 5-screen "Create Service Request" flow:
// CreateServiceRequest -> AIDiagnosis -> AIResult -> RecommendServiceProvider -> SubmitServiceRequest
// Every screen reads/writes this store instead of passing ever-growing route.params.

// Used as the Idempotency-Key / clientRequestId so a double tap or a retry after a
// network drop can't create two SERVICE_REQUEST rows for the same draft.
const newClientRequestId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

const emptyDraft = () => ({
    clientRequestId: newClientRequestId(),
    categoryKey: null,        // matches SERVICE_REQUEST.category (key from GET /categories)
    description: '',
    mediaItems: [],           // [{ id, type: 'photo'|'video', uri, path, duration, status }] picked in CreateServiceRequest.
                              // MUST be reset with the rest of the draft, or the previous request's photos reappear.
    photoUri: null,           // local file URI, for preview only
    photoPath: null,          // Storage path returned by the upload (the bucket is private, like the provider
                              // documents, so the backend signs short-lived URLs on read) -> SERVICE_REQUEST_ATTACHMENT.file_url
    location: null,           // { latitude, longitude, address, mapImageUri }
    preferredDate: null,      // 'YYYY-MM-DD' -> SERVICE_REQUEST.preferred_date
    preferredTime: null,      // 'HH:mm' (slot value from the backend) -> SERVICE_REQUEST.preferred_time
    serviceLocationType: null, // 'home' | 'shop' (CreateServiceRequest dropdown) -> SERVICE_REQUEST.service_location_type
    searchRadiusKm: null,     // this request's provider search radius (km); null = use the customer's saved default
    aiDiagnosis: null,        // { probableCause, confidence, tags[], troubleshootingSteps[] }
    providerId: null,
    providerName: null,       // display only (confirmation screen and direct-submit buttons)
    providerCategoryKeys: [], // categories offered by a provider selected before starting the draft
    submittedRequestId: null, // request_id returned by POST /service-requests
    submittedReferenceCode: null, // per-customer reference (e.g. "SR-0001") returned by POST /service-requests
});

export const useServiceRequestDraftStore = create((set) => ({
    ...emptyDraft(),
    setDraft: (partial) => set(partial),
    startProviderDraft: (provider) => {
        const providerCategoryKeys = Array.isArray(provider?.categories)
            ? [...new Set(provider.categories.map((category) => category?.key).filter(Boolean))]
            : [];
        set({
            ...emptyDraft(),
            providerId: provider?.id ?? null,
            providerName: provider?.name ?? null,
            providerCategoryKeys,
            categoryKey: providerCategoryKeys.length === 1 ? providerCategoryKeys[0] : null,
        });
    },
    resetDraft: () => set(emptyDraft()),
}));