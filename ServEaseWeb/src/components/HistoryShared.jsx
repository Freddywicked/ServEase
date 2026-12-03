import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { MapPin, Play, Search, Star } from 'lucide-react';

/* =====================================================================================
   HISTORY — shared building blocks
   Used by:
     customer:  History.jsx (list)            HistoryDetails.jsx (details)
     provider:  ServiceProviderHistory.jsx    ProviderHistoryDetails.jsx
   Nothing here is hard-coded: every row, step, amount, review and attachment comes from the
   backend. See the comments in each page for the endpoint + response shape it expects.
   ===================================================================================== */

// ---------- formatters ------------------------------------------------------------------

// ISO timestamp (or date-only string) -> "Dec 2, 2026"
export const formatDate = (iso) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
};

// ISO timestamp -> "24 Oct" (timeline dates)
export const formatShortDate = (iso) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
};

// 840 -> "₱840.00" (list rows)
export const formatPeso = (n) =>
  `₱${Number(n || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// 2000 -> "₱2,000", 70.5 -> "₱70.50" (payment breakdown)
export const formatPesoCompact = (n) => {
  const value = Number(n || 0);
  return `₱${value.toLocaleString('en-PH', {
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
};

// ---------- shared button styles (Figma: Button/View Receipt, Button/Rate and Review) ----

export const BUTTON_PRIMARY =
  'box-border flex h-[35px] w-[168px] cursor-pointer items-center justify-center rounded-[10px] border-0 bg-gradient-to-r from-[#0255AF] to-[#04A5A5] px-3 py-[10px] font-[Roboto] text-[13px] font-bold leading-[15px] text-white no-underline';
export const BUTTON_GOLD =
  'box-border flex h-[35px] w-[168px] cursor-pointer items-center justify-center rounded-[10px] border-0 bg-[rgba(202,189,103,0.95)] px-3 py-[10px] font-[Roboto] text-[13px] font-bold leading-[15px] text-white no-underline';

/* =====================================================================================
   LIST  (History / Service Provider History)
   Figma: "History - Customer" — heading, "Search details" bar, one 86px card per entry:
     left : title (bold) + "Person | Date"      right: amount (bold) + status
   ===================================================================================== */

/**
 * fetchHistory()      -> Promise<{ items: [...] }>   (module-level function, so its identity is stable)
 * detailsPath(item)   -> string | null               where a click on the row goes
 * personKey           -> item field shown after the title ("providerName" / "customerName")
 *
 * item: one finished request — { id, requestNumber, title, <personKey>, date, status, amount? }
 * Its repair, payments and review all open in the details screen.
 */
export function HistoryListView({ fetchHistory, detailsPath, personKey }) {
  const [query, setQuery] = useState('');
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    fetchHistory()
      .then((data) => {
        if (!cancelled) setItems(data?.items ?? []);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || 'Could not load your history.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [fetchHistory]);

  // "Search details": matches the title, request number, person, status, date and amount.
  const visibleItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter((item) =>
      [
        item.title,
        item[personKey],
        item.status,
        item.requestNumber,
        formatDate(item.date),
        item.amount != null ? formatPeso(item.amount) : '',
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [items, query, personKey]);

  return (
    <div className="box-border px-[35px] pb-10 pt-[25px]">
      <h1 className="m-0 flex h-[68px] items-center font-[Quicksand] text-[48px] font-bold leading-[32px] text-[#005FCA]">
        History
      </h1>

      {/* Figma: Rectangle 23893 + "Search details" */}
      <div className="relative mt-[17px] w-full">
        <Search
          aria-hidden="true"
          size={22}
          strokeWidth={2}
          className="pointer-events-none absolute left-[19px] top-1/2 -translate-y-1/2 text-[#393939]"
        />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search details"
          aria-label="Search history"
          className="box-border h-[49px] w-full rounded-[14px] border border-[#7E7A7A] bg-white pl-[69px] pr-4 font-[Inter] text-[16px] font-medium leading-[24px] tracking-[-0.3125px] text-[#292727] outline-none placeholder:text-[#718096] focus:border-[#021E79]"
        />
      </div>

      {error && (
        <p role="alert" className="m-0 mt-4 font-[Roboto] text-[13px] text-[#B91C1C]">
          {error}
        </p>
      )}

      <div className="mt-5 flex w-full flex-col gap-[17px]">
        {loading ? (
          <p className="m-0 font-[Roboto] text-[14px] font-medium text-[#817C7C]">Loading history…</p>
        ) : visibleItems.length === 0 ? (
          <p className="m-0 font-[Roboto] text-[14px] font-medium text-[#817C7C]">
            {query.trim() ? 'No matching history' : 'No history yet'}
          </p>
        ) : (
          visibleItems.map((item) => {
            const to = detailsPath(item);
            const Wrapper = to ? Link : 'div';
            const wrapperProps = to ? { to } : {};
            const subtitle = [item[personKey], formatDate(item.date)].filter(Boolean).join(' | ');
            return (
              <Wrapper
                key={item.id}
                {...wrapperProps}
                className={`box-border flex min-h-[86px] w-full items-start justify-between gap-4 rounded-[14px] border border-[#C9C2C2] bg-white px-[26px] py-[16px] text-inherit no-underline ${
                  to ? 'cursor-pointer hover:bg-[#FAFAFA]' : ''
                }`}
              >
                <div className="min-w-0">
                  <p className="m-0 font-[SF_Pro,system-ui,sans-serif] text-[16px] font-bold leading-[24px] tracking-[-0.3125px] text-black">
                    {item.requestNumber ? `${item.title} (Request #${item.requestNumber})` : item.title}
                  </p>
                  <p className="m-0 mt-[3px] font-[SF_Pro,system-ui,sans-serif] text-[16px] font-normal leading-[24px] tracking-[-0.3125px] text-black">
                    {subtitle}
                  </p>
                </div>
                <div className="flex-none text-right">
                  {item.amount != null && (
                    <p className="m-0 font-[SF_Pro,system-ui,sans-serif] text-[16px] font-bold leading-[24px] tracking-[-0.3125px] text-black">
                      {formatPeso(item.amount)}
                    </p>
                  )}
                  <p
                    className={`m-0 font-[SF_Pro,system-ui,sans-serif] text-[16px] font-normal leading-[24px] tracking-[-0.3125px] text-black ${
                      item.amount != null ? '' : 'mt-[2px]'
                    }`}
                  >
                    {item.status}
                  </p>
                </div>
              </Wrapper>
            );
          })
        )}
      </div>
    </div>
  );
}

/* =====================================================================================
   DETAILS  (HistoryDetails / ProviderHistoryDetails)
   Figma: "History - Customer" details (with / without attachments)
   ===================================================================================== */

function SectionTitle({ children, className = '' }) {
  return (
    <h3
      className={`m-0 font-[SF_Pro,system-ui,sans-serif] text-[16px] font-bold leading-[19px] text-[#5B5959] ${className}`}
    >
      {children}
    </h3>
  );
}

// 5 small stars; `rating` is 0-5 (Figma: #FFDD03 filled, #C4BEBE empty).
export function StarRating({ rating = 0 }) {
  const filled = Math.round(Number(rating) || 0);
  return (
    <span className="flex items-center gap-[3px]" role="img" aria-label={`${filled} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          size={14}
          strokeWidth={1.5}
          color={n <= filled ? '#FFDD03' : '#C4BEBE'}
          fill={n <= filled ? '#FFDD03' : '#C4BEBE'}
        />
      ))}
    </span>
  );
}

// 63x90 thumbnails; the 4th one shows "+N" when there are more attachments.
function AttachmentStrip({ attachments }) {
  const MAX = 4;
  const shown = attachments.slice(0, MAX);
  const extra = attachments.length - MAX;
  return (
    <div className="mt-[9px] flex flex-wrap gap-3">
      {shown.map((file, index) => {
        const isVideo = file.type === 'video';
        const showMore = extra > 0 && index === MAX - 1;
        return (
          <a
            key={file.id ?? `${file.url}-${index}`}
            href={file.url}
            target="_blank"
            rel="noreferrer"
            aria-label={isVideo ? 'Open video attachment' : 'Open image attachment'}
            className="relative block h-[90px] w-[63px] flex-none overflow-hidden bg-[#D9D9D9]"
          >
            {isVideo ? (
              <video src={file.url} preload="metadata" muted className="h-full w-full object-cover" />
            ) : (
              <img src={file.url} alt="" loading="lazy" className="h-full w-full object-cover" />
            )}
            {isVideo && (
              <span className="absolute inset-0 flex items-center justify-center bg-black/20">
                <Play size={25} color="#FFFFFF" fill="#FFFFFF" />
              </span>
            )}
            {showMore && (
              <span className="absolute inset-0 flex items-center justify-center bg-black/35 font-[SF_Pro,system-ui,sans-serif] text-[15px] font-bold text-white">
                +{extra}
              </span>
            )}
          </a>
        );
      })}
    </div>
  );
}

// "Initial Payment ......... ₱2,000" rows; the last row is the bold total.
export function PaymentRows({ rows = [], total, totalLabel }) {
  const hasTotal = total != null;
  return (
    <div className="mt-[9px] flex w-full max-w-[330px] flex-col gap-[4px] font-[Roboto] text-[14px] leading-[16px] text-[#5B5959]">
      {rows.map((row, index) => (
        <div key={`${row.label}-${index}`} className="flex items-center justify-between gap-2">
          <span className="font-normal">{row.label}</span>
          <span className="font-medium">{formatPesoCompact(row.amount)}</span>
        </div>
      ))}
      {hasTotal && (
        <div className="flex items-center justify-between gap-2 font-bold">
          <span>{totalLabel}</span>
          <span>{formatPesoCompact(total)}</span>
        </div>
      )}
    </div>
  );
}

/**
 * heading        "History" (customer) / "History Details" (provider)
 * person         { name, address, photo, rating? }   rating only shows when the backend sends one
 * concern        free-text narration from the customer
 * attachments    [{ id, type: 'image' | 'video', url }]   section hidden when empty
 * timeline       [{ label, date }]                        labels/dates come from the request's real stages
 * payments       [{ label, amount }]  total/totalLabel    bold last row
 * review         undefined = no review section (customer side)
 *                null      = review section shown but blank (provider side, not rated yet)
 *                { rating, comment }
 * children       the button row
 */
export function HistoryDetailsView({
  heading,
  requestNumber,
  personTitle,
  person,
  concernTitle,
  concern,
  attachments = [],
  timeline = [],
  paymentTitle,
  payments = [],
  total,
  totalLabel,
  review,
  children,
}) {
  const hasRating = person?.rating != null && person.rating !== '';
  return (
    <div className="box-border px-[35px] pb-10 pt-[25px]">
      <h1 className="m-0 flex h-[68px] items-center font-[Quicksand] text-[48px] font-bold leading-[32px] text-[#005FCA]">
        {heading}
      </h1>

      <div className="mt-[27px] w-full max-w-[860px] lg:pl-[22px]">
        <h2 className="m-0 font-[SF_Pro,system-ui,sans-serif] text-[20px] font-bold leading-[34px] text-[#292727]">
          Request #{String(requestNumber ?? '').replace(/^#/, '')}
        </h2>

        {/* Person */}
        <SectionTitle className="mt-[14px]">{personTitle}</SectionTitle>
        <div className="mt-[9px] flex items-center gap-5">
          {person?.photo || person?.avatarUrl ? (
            <img
              src={person.photo || person.avatarUrl}
              alt=""
              className="h-[70px] w-[69px] flex-none rounded-full bg-[#D9D9D9] object-cover"
            />
          ) : (
            <span className="h-[70px] w-[69px] flex-none rounded-full bg-[#D9D9D9]" aria-hidden="true" />
          )}
          <div className="min-w-0 font-[SF_Pro,system-ui,sans-serif] text-[14px] leading-[24px] text-[#5B5959]">
            <p className="m-0 flex items-center gap-4">
              <span className="font-bold">{person?.name}</span>
              {hasRating && (
                <span className="flex items-center gap-1 font-normal">
                  <Star size={13} fill="#5B5959" color="#5B5959" /> {Number(person.rating).toFixed(1)}
                </span>
              )}
            </p>
            {person?.address && (
              <p className="m-0 flex items-center gap-1 font-normal">
                <MapPin size={15} aria-hidden="true" className="flex-none" />
                <span className="truncate">{person.address}</span>
              </p>
            )}
          </div>
        </div>

        {/* Concern */}
        <SectionTitle className="mt-[14px]">{concernTitle}</SectionTitle>
        <p className="m-0 mt-[2px] whitespace-pre-wrap font-[SF_Pro,system-ui,sans-serif] text-[14px] font-normal leading-[24px] text-[#292727]">
          {concern}
        </p>

        {attachments.length > 0 && <AttachmentStrip attachments={attachments} />}

        {/* Timeline */}
        {timeline.length > 0 && (
          <>
            <SectionTitle className="mt-[20px]">Timeline</SectionTitle>
            <ul className="m-0 mt-[9px] flex list-none flex-col gap-[2px] p-0">
              {timeline.map((step, index) => (
                <li
                  key={`${step.label}-${index}`}
                  className="flex h-[18px] items-center justify-between gap-4 font-[SF_Pro,system-ui,sans-serif] text-[15px] leading-[18px]"
                >
                  <span className="flex items-center gap-[10px] font-[510] text-[#5B5959]">
                    <span className="h-3 w-3 flex-none rounded-full bg-[#021E79]" aria-hidden="true" />
                    {step.label}
                  </span>
                  <span className="font-normal text-[#586880]">{formatShortDate(step.date)}</span>
                </li>
              ))}
            </ul>
          </>
        )}

        {/* Payment / Earnings */}
        {payments.length > 0 && (
          <>
            <SectionTitle className="mt-[18px]">{paymentTitle}</SectionTitle>
            <PaymentRows rows={payments} total={total} totalLabel={totalLabel} />
          </>
        )}

        {/* Customer review (provider side). Stays blank until the customer submits one. */}
        {review !== undefined && (
          <div className="mt-[22px]">
            <div className="flex items-center gap-[17px]">
              <SectionTitle>Customer Review</SectionTitle>
              {review?.rating != null && <StarRating rating={review.rating} />}
            </div>
            {review?.comment && (
              <p className="m-0 mt-[9px] whitespace-pre-wrap font-[Roboto] text-[14px] font-normal leading-[16px] text-[#5B5959]">
                {review.comment}
              </p>
            )}
          </div>
        )}

        {/* Buttons */}
        <div className="mt-[56px] flex flex-wrap justify-end gap-[12px]">{children}</div>
      </div>
    </div>
  );
}