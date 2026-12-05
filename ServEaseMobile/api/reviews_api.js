// api/reviews_api.js
// Backend calls for the logged-in service provider's ratings & reviews.
import { request } from './client';

/**
 * GET /providers/me/reviews/summary
 * -> {
 *      average: 4.8,
 *      total: 24,
 *      distribution: { "5": 19, "4": 4, "3": 1, "2": 0, "1": 0 },
 *      positive_feedback_percent: 92,
 *      tags: ["Professional", "Always on Time"]
 *    }
 */
export async function getMyReviewSummary() {
  return request('/providers/me/reviews/summary');
}

/**
 * GET /providers/me/reviews?rating=5&page=1&limit=10
 * -> {
 *      reviews: [{ id, reviewer_name, rating, service_availed, comment, created_at }],
 *      page, has_more
 *    }
 * `rating` omitted = "All".
 * reviewer_name is already masked by the backend (e.g. "A** R**es").
 */
export async function getMyReviews({ rating = null, page = 1, limit = 10 } = {}) {
  const params = new URLSearchParams({ page: String(page), limit: String(limit) });
  if (rating) params.set('rating', String(rating));
  return request(`/providers/me/reviews?${params.toString()}`);
}