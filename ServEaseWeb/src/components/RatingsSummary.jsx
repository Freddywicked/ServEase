import starIcon from '../assets/icon_star.png';

const STARS = [5, 4, 3, 2, 1];

// Builds { 5: n, 4: n, 3: n, 2: n, 1: n } from the provider details returned by
// GET /api/providers/:id (api.getServiceProviderDetails).
// Preferred: the backend sends the breakdown as `ratingBreakdown` (also accepted:
// `ratingDistribution` / `ratingCounts`), either as { "5": 19, "4": 4, ... } or as
// [{ stars: 5, count: 19 }, ...]. If it is missing, the counts are derived from `reviews`.
export function buildRatingCounts(provider) {
  const counts = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  const raw = provider?.ratingBreakdown ?? provider?.ratingDistribution ?? provider?.ratingCounts ?? null;

  if (Array.isArray(raw)) {
    raw.forEach((item) => {
      const star = Number(item?.stars ?? item?.rating ?? item?.star);
      if (counts[star] !== undefined) counts[star] = Number(item?.count ?? item?.total ?? 0) || 0;
    });
    return counts;
  }
  if (raw && typeof raw === 'object') {
    STARS.forEach((star) => {
      counts[star] = Number(raw[star] ?? raw[String(star)] ?? 0) || 0;
    });
    return counts;
  }
  (provider?.reviews || []).forEach((review) => {
    const star = Math.round(Number(review.rating));
    if (counts[star] !== undefined) counts[star] += 1;
  });
  return counts;
}

// Ratings container: average + review count on the left, 5 -> 1 star bars on the right.
// Used by ServiceProviderProfile.jsx and ProviderReviews.jsx.
export default function RatingSummary({ rating = 0, reviewCount = 0, counts }) {
  const safeCounts = counts || { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  const total = STARS.reduce((sum, star) => sum + (safeCounts[star] || 0), 0);

  return (
    <section className="box-border flex min-h-[148px] items-center rounded-[10px] border border-black/[0.46] bg-[#FDFFFF] py-[14px] pl-[24px] pr-[16px]">
      <div className="w-[190px] shrink-0 font-[Quicksand] text-[#292727]">
        <h2 className="m-0 text-[20px] font-bold leading-[25px]">Ratings</h2>
        <div className="mt-[10px] flex items-center gap-[6px]">
          <img src={starIcon} alt="" className="h-[39px] w-[39px]" />
          <span className="font-[Roboto] text-[32px] font-bold leading-[38px]">{Number(rating || 0).toFixed(1)}</span>
        </div>
        <p className="m-0 mt-[2px] pl-[11px] text-[15px] leading-[19px] text-[#484040]">
          {reviewCount} {reviewCount === 1 ? 'review' : 'reviews'}
        </p>
      </div>

      <div className="min-w-0 flex-1 font-[Roboto] text-[16px] leading-[19px] text-[#586880]">
        {STARS.map((star) => {
          const count = safeCounts[star] || 0;
          const percent = total > 0 ? (count / total) * 100 : 0;
          return (
            <div key={star} className="flex h-[22px] items-center gap-[6px]">
              <span className="w-[10px] font-medium">{star}</span>
              <div className="relative h-[15px] min-w-0 flex-1 rounded-[3px] bg-[#F6FAF9]">
                {count > 0 && (
                  <div
                    className="absolute left-0 top-px h-[13px] rounded-[19px] bg-[#0255AF]"
                    style={{ width: `${percent}%`, minWidth: 5 }}
                  />
                )}
              </div>
              <span className="min-w-[18px] text-right">{count}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
}