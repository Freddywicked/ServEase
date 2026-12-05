import { useCallback, useEffect, useState } from 'react';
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

const PAGE_SIZE = 10;

const toReviewCard = (r, i) => ({
  id: r.id ?? `${r.created_at ?? ''}-${i}`,
  reviewerName: r.reviewer_name || r.reviewerName || 'Customer',
  rating: Math.min(5, Math.max(0, Math.round(Number(r.rating)) || 0)),
  serviceAvailed: r.service_availed || r.serviceAvailed || 'Service',
  comment: r.comment ?? r.review ?? '',
  createdAt: r.created_at ?? r.createdAt ?? null,
});

export default function ProviderReviews() {
  const { user, loading } = useAuth();
  const [summary, setSummary] = useState({ rating: 0, reviewCount: 0, counts: null });
  const [reviews, setReviews] = useState([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [fetching, setFetching] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('all');

  // Same endpoints as the mobile Ratings & Reviews screen:
  //   GET /api/providers/me/reviews/summary -> { average, total, distribution }
  //   GET /api/providers/me/reviews?rating=&page=&limit= -> { reviews, has_more }
  // The summary always covers every review; the list is paged and filtered by the backend.
  useEffect(() => {
    if (!user) return undefined;
    let cancelled = false;
    api
      .getMyReviewSummary()
      .then((data) => {
        if (cancelled) return;
        setSummary({
          rating: Number(data?.average) || 0,
          reviewCount: Number(data?.total) || 0,
          counts: buildRatingCounts({ ratingBreakdown: data?.distribution }),
        });
      })
      .catch(() => {
        if (!cancelled) setError('Unable to load ratings. Please try again.');
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  const loadReviews = useCallback(async (key, nextPage, isCancelled = () => false) => {
    if (nextPage === 1) setFetching(true);
    else setLoadingMore(true);
    try {
      const data = await api.getMyReviews({
        rating: key === 'all' ? null : key,
        page: nextPage,
        limit: PAGE_SIZE,
      });
      if (isCancelled()) return;
      const next = (data?.reviews || []).map(toReviewCard);
      setReviews((current) => (nextPage === 1 ? next : [...current, ...next]));
      setPage(nextPage);
      setHasMore(Boolean(data?.has_more));
      setError('');
    } catch {
      if (!isCancelled()) setError('Unable to load reviews. Please try again.');
    } finally {
      if (!isCancelled()) {
        setFetching(false);
        setLoadingMore(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!user) return undefined;
    let cancelled = false;
    loadReviews(filter, 1, () => cancelled);
    return () => {
      cancelled = true;
    };
  }, [user, filter, loadReviews]);

  const visibleReviews = reviews;
  const feedback = summary;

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
                : error ||
                  (filter === 'all' ? 'No reviews yet.' : `No ${filter}-star reviews.`)}
            </p>
          )}
          {hasMore && (
            <button
              type="button"
              onClick={() => loadReviews(filter, page + 1)}
              disabled={loadingMore}
              className="mt-2 box-border h-[32px] w-[140px] cursor-pointer self-center rounded-[16px] border border-[#183468] bg-white font-[Roboto] text-[12px] font-medium text-[#183468] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loadingMore ? 'Loading…' : 'Load more'}
            </button>
          )}
        </div>
      </div>
    </ServiceProviderSidebar>
  );
}