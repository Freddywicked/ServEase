import { request } from './client';
export async function getMyReviewSummary() {
  return request('/providers/me/reviews/summary');
}

export async function getMyReviews({ rating = null, page = 1, limit = 10 } = {}) {
  const params = new URLSearchParams({ page: String(page), limit: String(limit) });
  if (rating) params.set('rating', String(rating));
  return request(`/providers/me/reviews?${params.toString()}`);
}