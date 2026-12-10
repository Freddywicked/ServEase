import { request } from './client';

const pick = (obj, ...keys) => {
    for (const key of keys) {
        if (obj && obj[key] !== undefined && obj[key] !== null) {
            return obj[key];
        }
    }
    return null;
};

export function normalizeProfile(raw) {
    const p = raw?.profile ?? raw ?? {};
    const ai = pick(p, 'aiSummary', 'ai_summary') || {};
    const account = p.account || {};
    const other = p.other || {};

    return {
        fullName: pick(p, 'fullName', 'full_name'),
        specialty: pick(p, 'specialty', 'category', 'service_category'),
        yearsExperience: pick(p, 'yearsExperience', 'years_experience'),
        photoUrl: pick(p, 'photoUrl', 'photo_url', 'profile_photo_url'),
        rating: pick(p, 'rating', 'average_rating'),
        reviewCount: pick(p, 'reviewCount', 'review_count') ?? 0,
        aiSummary: {
            positiveFeedbackPercent: pick(ai, 'positiveFeedbackPercent', 'positive_feedback_percent'),
            tags: Array.isArray(ai.tags) ? ai.tags : [],
        },
        reviews: Array.isArray(p.reviews)
            ? p.reviews.map((r, i) => ({
                  id: String(pick(r, 'id') ?? i),
                  reviewer: pick(r, 'reviewer', 'reviewer_name') || '',
                  rating: Number(pick(r, 'rating')) || 0,
                  service: pick(r, 'service', 'service_availed') || '',
                  comment: pick(r, 'comment', 'review') || '',
              }))
            : [],
        account: {
            email: pick(account, 'email') ?? pick(p, 'email'),
            address: pick(account, 'address') ?? pick(p, 'address'),
            phoneNumber: pick(account, 'phoneNumber', 'phone_number') ?? pick(p, 'phoneNumber', 'phone_number'),
        },
        other: {
            availabilityDays: pick(other, 'availabilityDays', 'availability_days'),
            availabilityHours: pick(other, 'availabilityHours', 'availability_hours'),
            companyAddress: pick(other, 'companyAddress', 'company_address'),
            companyName: pick(other, 'companyName', 'company_name'),
        },
    };
}

export async function fetchMyProviderProfile() {
    return normalizeProfile(await request('/providers/me/profile'));
}

export async function updateMyProviderProfile(fields) {
    return normalizeProfile(
        await request('/providers/me/profile', { method: 'PATCH', body: fields })
    );
}

export function uploadMyProviderPhoto(uri, fileName, mimeType) {
    const form = new FormData();
    form.append('photo', {
        uri,
        name: fileName || 'profile.jpg',
        type: mimeType || 'image/jpeg',
    });
    return request('/providers/me/photo', { method: 'POST', body: form });
}