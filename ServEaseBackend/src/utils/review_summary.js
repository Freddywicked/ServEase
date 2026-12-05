// Shared rating calculations for public provider profiles and the provider's own screens.
const maskNamePart = (part) => {
  if (part.length <= 1) return part;
  if (part.length <= 4) return part[0] + '*'.repeat(part.length - 1);
  return part[0] + '*'.repeat(part.length - 3) + part.slice(-2);
};

const maskReviewerName = (name) =>
  String(name || 'Customer').trim().split(/\s+/).map(maskNamePart).join(' ');

// Chips are derived only from real review text/sentiment and provider statistics.
const deriveSummaryTags = (reviews, { rating, experienceYears } = {}) => {
  const text = reviews.map((review) => (review.comment || '').toLowerCase()).join(' ');
  const tags = [];
  const analyzed = reviews.filter((review) => review.sentiment);
  if (analyzed.length > 0 && analyzed.filter((review) => review.sentiment === 'positive').length / analyzed.length >= 0.7) {
    tags.push('Positive Reviews');
  }
  if (/profession/.test(text)) tags.push('Professional');
  if (/on time|punctual|prompt/.test(text)) tags.push('Always on Time');
  if (/clean|neat|tidy/.test(text)) tags.push('Clean Work');
  if (/afford|fair price|reasonable/.test(text)) tags.push('Fair Pricing');
  if (/friendly|approachable|accommodat/.test(text)) tags.push('Friendly');
  if (/recommend/.test(text)) tags.push('Recommended');
  if (tags.length === 0) {
    if (rating != null && rating >= 4.5) tags.push('Highly Rated');
    if ((experienceYears ?? 0) >= 5) tags.push('Experienced');
  }
  return tags.slice(0, 4);
};

const summarizeReviews = (reviews, { experienceYears } = {}) => {
  const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  const values = [];
  reviews.forEach((review) => {
    const value = Number(review.rating);
    if (!Number.isInteger(value) || value < 1 || value > 5) return;
    values.push(value);
    distribution[value] += 1;
  });

  const total = values.length;
  const average = total
    ? Math.round((values.reduce((sum, value) => sum + value, 0) / total) * 10) / 10
    : 0;
  return {
    average,
    total,
    distribution,
    positive_feedback_percent: total
      ? Math.round((values.filter((value) => value >= 4).length / total) * 100)
      : null,
    tags: deriveSummaryTags(reviews, { rating: total ? average : null, experienceYears }),
  };
};

module.exports = { maskReviewerName, deriveSummaryTags, summarizeReviews };
