import { request, me } from './client';

export const fetchMyProfile = async () => {
    const data = await me();
    return data?.user || data;
};

export const updateMyProfile = async (fields) => {
    const data = await request('/users/me', { method: 'PATCH', body: fields });
    return data?.user || data;
};

export const uploadMyPhoto = (uri, fileName, mimeType) => {
    const form = new FormData();
    form.append('photo', {
        uri,
        name: fileName || 'profile.jpg',
        type: mimeType || 'image/jpeg',
    });
    return request('/users/me/photo', { method: 'POST', body: form });
};