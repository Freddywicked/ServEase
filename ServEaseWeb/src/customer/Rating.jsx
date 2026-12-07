import { useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import CustomerSidebar from '../components/CustomerSidebar';
import starFilled from '../assets/icon_star.png';
import starEmpty from '../assets/icon_star_grey.png';
import { rateRequest } from '../api/client';

/* =====================================================================================
   RATE AND REVIEW (customer)
   Route: /customer/requests/:requestId/review
   -------------------------------------------------------------------------------------
   The only data this screen sends is the star rating
   and the review text. The service provider is NOT sent from the browser: the backend
   finds it from the request, so a customer can only rate the provider they actually used.

   BACKEND INTEGRATION (LIVE)
     POST /api/service-requests/:requestId/rating   body: { rating: 1-5, review: string }
     -> 201 { rating } | 409 when the request is not completed yet or already rated.
     The provider's profile stats (average, review count, masked review list) are
     computed from the ratings table by GET /api/service-providers/:id.
   ===================================================================================== */

const MAX_STARS = 5;
const MAX_REVIEW_LENGTH = 500;

// Empty = icon_star_grey.png, selected = icon_star.png. Use a high-resolution version of the
// icons (about 118 x 118 px) if they look soft at 59 x 59.
function Star({ filled }) {
  return (
    <img
      src={filled ? starFilled : starEmpty}
      alt=""
      aria-hidden="true"
      className="block h-[59px] w-[59px] object-contain"
    />
  );
}

export default function Rating() {
  const navigate = useNavigate();
  const { requestId } = useParams();

  const [rating, setRating] = useState(0);
  const [hoverRating, setHoverRating] = useState(0);
  const [review, setReview] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // The screen only makes sense for a real request — without one, go back to the list.
  if (!requestId) return <Navigate to="/customer/requests" replace />;

  const shownRating = hoverRating || rating;
  const canSend = rating > 0 && !submitting;

  const handleSend = async () => {
    if (!canSend) return;
    setSubmitting(true);
    setError('');
    try {
      await rateRequest(requestId, { rating, review: review.trim() });
      navigate('/customer/requests?tab=done');
    } catch (err) {
      // A retry after a lost response must not trap the customer on an already-rated request.
      if (err.status === 409 && /already rated/i.test(err.message || '')) {
        navigate('/customer/requests?tab=done');
        return;
      }
      setError(err.message || 'Could not send your review. Please try again.');
      setSubmitting(false);
    }
  };

  return (
    <CustomerSidebar>
      <div className="box-border px-[42px] pb-10 pt-[25px]">
        <h1 className="m-0 flex h-[68px] items-center font-[Quicksand] text-[32px] font-bold leading-[32px] text-[#005FCA] sm:text-[40px] lg:text-[48px]">
          Rate and Review
        </h1>

        <h2 className="m-0 mt-[25px] font-[Inter] text-[20px] font-bold leading-[34px] text-[#292727]">
          Request #{requestId}
        </h2>

        {error && (
          <p role="alert" className="m-0 mt-3 font-[Inter] text-[13px] text-[#B91C1C]">
            {error}
          </p>
        )}

        {/* Figma: content column is 1000px wide, starting at the same x as the title. */}
        <div className="w-full max-w-[1000px]">
          <p className="m-0 mt-[46px] font-[Roboto] text-[20px] font-semibold leading-[23px] text-[#292727]">
            Rate
          </p>

          {/* Stars: 59px each, 86px apart (27px gap), first star 248px from the left edge. */}
          <div
            role="radiogroup"
            aria-label="Rating"
            className="mt-[27px] flex justify-center gap-[27px] lg:justify-start lg:pl-[248px]"
            onMouseLeave={() => setHoverRating(0)}
          >
            {Array.from({ length: MAX_STARS }, (_, i) => i + 1).map((value) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={rating === value}
                aria-label={`${value} star${value > 1 ? 's' : ''}`}
                onClick={() => setRating(value)}
                onMouseEnter={() => setHoverRating(value)}
                onFocus={() => setHoverRating(value)}
                onBlur={() => setHoverRating(0)}
                className="cursor-pointer rounded-[4px] border-none bg-transparent p-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#0255AF]"
              >
                <Star filled={value <= shownRating} />
              </button>
            ))}
          </div>

          <label
            htmlFor="review-text"
            className="mt-[37px] block font-[Roboto] text-[20px] font-semibold leading-[23px] text-[#292727]"
          >
            Review
          </label>

          <textarea
            id="review-text"
            value={review}
            onChange={(e) => setReview(e.target.value)}
            maxLength={MAX_REVIEW_LENGTH}
            placeholder="Enter your review and sentiments here."
            className="mt-[41px] box-border block h-[300px] w-full resize-none rounded-[10px] border border-[#818080] bg-white px-[27px] py-[15px] font-[Inter] text-[12px] leading-[14px] text-[#333333] outline-none placeholder:text-[#333333] focus:border-[#0255AF]"
          />

          {/* Submit: 400 x 50 gradient button aligned to the right edge of the text box. */}
          <div className="mt-[83px] flex justify-end">
            <button
              type="button"
              onClick={handleSend}
              disabled={!canSend}
              style={{ background: 'linear-gradient(270deg, #04A5A5 0%, #0255AF 100%)' }}
              className="box-border h-[50px] w-full max-w-[400px] cursor-pointer rounded-[10px] border border-[#B1A8A8] font-[Inter] text-[15px] font-bold leading-[26px] text-white hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0255AF] disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:brightness-100"
            >
              {submitting ? 'Submitting…' : 'Submit'}
            </button>
          </div>
        </div>
      </div>
    </CustomerSidebar>
  );
}