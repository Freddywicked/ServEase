import { useEffect, useMemo, useState } from 'react';
import { Navigate } from 'react-router-dom';
import ServiceProviderSidebar from '../components/ServiceProviderSidebar.jsx';
import RatingSummary, { buildRatingCounts } from '../components/RatingsSummary.jsx';
import * as api from '../api/client';
import { useAuth } from '../context/auth_context';
import starIcon from '../assets/icon_star.png';

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 5, label: '5 ★' },
  { key: 4, label: '4 ★' },
  { key: 3, label: '3 ★' },
  { key: 2, label: '2 ★' },
  { key: 1, label: '1 ★' },
];

// "2026-10-20T08:00:00Z" -> "20 Oct 2026"
const formatDate = (value) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
};

function ReviewCard({ review }) {
  return (
    <article className="box-border flex flex-col gap-[5px] rounded-[14px] border border-[#A4A4A4] bg-white px-[14px] py-[10px]">
      <div className="flex h-[30px] items-center gap-[8px]">
        <div className="h-[30px] w-[30px] shrink-0 rounded-full bg-[#CACACA]" />
        <p className="m-0 min-w-0 flex-1 truncate font-[Roboto] text-[14px] font-bold leading-[16px] text-[#032147]">
          {review.reviewerName}
        </p>
        <span className="font-[Roboto] text-[11px] leading-[13px] text-[#586880]">{formatDate(review.createdAt)}</span>
      </div>
      <div className="flex gap-[3px]">
        {Array.from({ length: review.rating }, (_, i) => (
          <img key={i} src={starIcon} alt="" className="h-[13px] w-[13px]" />
        ))}
      </div>
      <p className="m-0 font-[SF_Pro,system-ui,sans-serif] text-[12px] leading-[14px] text-[#292727]">
        Service Availed: {review.serviceAvailed}
      </p>
      {review.comment && (
        <p className="m-0 break-words font-[Roboto] text-[12px] leading-[14px] text-[#292727]">{review.comment}</p>
      )}
    </article>
  );
}

export default function ProviderReviews() {
  const { user, loading } = useAuth();
  const [feedback, setFeedback] = useState({ rating: 0, reviewCount: 0, counts: null, reviews: [] });
  const [fetching, setFetching] = useState(true);
  const [filter, setFilter] = useState('all');

  // Ratings + reviews customers submitted for this provider. Same endpoint the customer-side
  // ServiceProviderDetails.jsx uses, called with this provider's own id. It must return:
  //   provider: {
  //     rating, reviewCount,
  //     ratingBreakdown: { "5": n, ..., "1": n },        // optional, derived from reviews if absent
  //     reviews: [{ id, reviewerName (masked), rating, serviceAvailed, comment, createdAt }],
  //   }
  // and, for this screen, ALL of the provider's reviews (not only the few shown to customers).
  useEffect(() => {
    if (!user) return undefined;
    let cancelled = false;
    api
      .getServiceProviderDetails(user.user_id)
      .then((data) => {
        if (cancelled) return;
        const p = data.provider || {};
        const reviews = (p.reviews || [])
          .map((r, i) => ({
            id: r.id ?? i,
            reviewerName: r.reviewerName || 'Customer',
            rating: Math.min(5, Math.max(0, Math.round(Number(r.rating)) || 0)),
            serviceAvailed: r.serviceAvailed || 'Service',
            comment: r.comment ?? r.review ?? '',
            createdAt: r.createdAt ?? r.created_at ?? r.date ?? null,
          }))
          .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
        setFeedback({
          rating: p.rating ?? 0,
          reviewCount: p.reviewCount ?? reviews.length,
          counts: buildRatingCounts({ ...p, reviews }),
          reviews,
        });
      })
      .catch(() => {}) // no reviews yet / not found — the empty state stays
      .finally(() => {
        if (!cancelled) setFetching(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  const visibleReviews = useMemo(
    () => (filter === 'all' ? feedback.reviews : feedback.reviews.filter((review) => review.rating === filter)),
    [feedback.reviews, filter]
  );

  if (loading) return null;
  if (!user) return <Navigate to="/login" replace />;

  return (
    <ServiceProviderSidebar>
      <div className="box-border min-w-[820px] px-4 pb-[56px] pt-6 sm:pl-[31px] sm:pr-[66px]">
        <h1 className="m-0 flex min-h-[68px] items-center pl-[23px] font-[Quicksand] text-[32px] font-bold leading-tight text-[#005FCA] sm:text-[40px] lg:text-[48px] lg:leading-[32px]">
          Ratings &amp; Reviews
        </h1>

        <div className="mt-[17px]">
          <RatingSummary rating={feedback.rating} reviewCount={feedback.reviewCount} counts={feedback.counts} />
        </div>

        <div className="mt-[19px] flex flex-wrap gap-[8px]">
          {FILTERS.map(({ key, label }) => {
            const active = filter === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                aria-pressed={active}
                className={`box-border h-[28px] cursor-pointer rounded-[16px] border px-[18px] py-0 font-[Roboto] text-[12px] font-medium leading-[14px] ${
                  active ? 'border-[#183468] bg-[#183468] text-white' : 'border-[#C4BEBE] bg-white text-[#032147]'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        <div className="mt-[16px] flex flex-col gap-[9px]">
          {visibleReviews.length > 0 ? (
            visibleReviews.map((review) => <ReviewCard key={review.id} review={review} />)
          ) : (
            <p className="m-0 font-[Roboto] text-[13px] text-[#817C7C]">
              {fetching
                ? 'Loading reviews…'
                : filter === 'all'
                  ? 'No reviews yet.'
                  : `No ${filter}-star reviews.`}
            </p>
          )}
        </div>
      </div>
    </ServiceProviderSidebar>
  );
}