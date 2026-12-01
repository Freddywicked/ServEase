import { useCallback, useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import CustomerSidebar from '../components/CustomerSidebar.jsx';
import ExitRequestControl from '../components/ExitRequestControl.jsx';
import RadiusSlider, { FALLBACK_MAX_RADIUS_KM, FALLBACK_MIN_RADIUS_KM } from '../components/RadiusSlider.jsx';
import starIcon from '../assets/icon_star.png';
import {
  clearDraftRequestId,
  getDraftRequestId,
  getRecommendedProviders,
  getServiceRequestOptions,
  submitServiceRequest,
} from '../api/client';

// How long the slider must rest before the backend is asked again (same 500 ms as the mobile app),
// so dragging doesn't fire a request for every step.
const RADIUS_DEBOUNCE_MS = 500;

// Step progress: four 85px x 9px segments with a 4px gap (Figma). This screen is step 3 of 4.
function StepProgress({ activeStep, totalSteps = 4 }) {
  return (
    <div className="mt-[10px] flex w-full gap-3">
      {Array.from({ length: totalSteps }, (_, i) => (
        <div
          key={i}
          className={`h-[9px] flex-1 rounded-[10px] ${i < activeStep ? 'bg-[#0255AF]' : 'bg-[#D9D9D9]'}`}
        />
      ))}
    </div>
  );
}

// Blue circle with a white check (22px in the Figma design).
function CheckBadgeIcon({ size = 22 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className="shrink-0">
      <circle cx="12" cy="12" r="12" fill="#0255AF" />
      <path d="M6.8 12.6l3.5 3.5 6.9-7.4" fill="none" stroke="white" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// Live data: GET /api/service-requests/:requestId/providers[?radiusKm=] — verified providers,
// those matching the draft request's category first (matchesCategory). Each provider carries
// { id, name, photoUrl, specializations, rating, reviewCount, experience, locationName,
//   distanceKm, availabilitySchedule, offersHomeServices, verified, available, recommended }.
// Mapped here onto the shape the cards below render.
const toProviderCard = (p) => ({
  id: p.id, // the provider's user id — this is what submitServiceRequest expects
  name: p.name,
  category: (p.specializations || [])[0] || '',
  // photoUrl is a private storage path unless the server signed it (starts with http)
  avatarUrl: typeof p.photoUrl === 'string' && p.photoUrl.startsWith('http') ? p.photoUrl : null,
  verified: Boolean(p.verified),
  available: Boolean(p.available),
  rating: p.rating ?? 'New',
  reviewCount: p.reviewCount ?? 0,
  yearsExperience: p.experience ?? p.experienceYears ?? 0,
  specialities: (p.specializations || []).join(', '),
  location: [
    p.locationName,
    p.distanceKm != null ? `${Number(p.distanceKm).toFixed(1)} km away` : '',
  ]
    .filter(Boolean)
    .join(' · '),
  availability: p.availabilitySchedule || (p.offersHomeServices ? 'Offers home services' : ''),
  recommended: Boolean(p.recommended),
  matchesCategory: Boolean(p.matchesCategory),
  distanceKm: p.distanceKm != null ? Number(p.distanceKm) : null,
  homeServiceRadiusKm: p.homeServiceRadiusKm != null ? Number(p.homeServiceRadiusKm) : null,
  offersHomeServices: Boolean(p.offersHomeServices),
});

// A provider is only shown when ALL of these hold. The backend already filters (see recommendedProviders
// in servicerequest_controllers.js); this is a second safety net so a provider who is out of reach,
// unavailable on the requested day, or in another line of work is never displayed, even if the backend
// lets one through. It runs on the server's own numbers (radiusKm comes with the response), so it can
// never disagree with the backend about the radius.
//   - available      : false -> busy / marked unavailable on the requested day
//   - matchesCategory: false -> specialization does not match the request's category
//   - distanceKm     : farther than the customer's search radius (and, for a HOME request, farther
//                      than the provider's own home-service range)
const isEligible = (p, { radiusKm, locationType }) => {
  if (p.available === false) return false;
  if (p.matchesCategory === false) return false;
  const distance = p.distanceKm != null ? Number(p.distanceKm) : null;
  if (distance !== null) {
    if (radiusKm && distance > radiusKm) return false;
    if (locationType === 'home' && p.homeServiceRadiusKm != null && distance > Number(p.homeServiceRadiusKm)) {
      return false;
    }
  }
  if (locationType === 'home' && p.offersHomeServices === false) return false;
  return true;
};

// "Nov 18, 2026 · 10:00 AM" from the request's saved schedule (date is 'YYYY-MM-DD').
const formatSchedule = (schedule) => {
  if (!schedule?.date) return '';
  const date = new Date(`${schedule.date}T00:00:00`);
  const dateText = Number.isNaN(date.getTime())
    ? schedule.date
    : date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  return [dateText, schedule.time].filter(Boolean).join(' · ');
};

export default function RecommendServiceProvider() {
  const navigate = useNavigate();

  // The draft request created in step 1 (CreateServiceRequest.jsx saved its id).
  // Opened directly (no draft), this screen makes no sense — start over.
  const requestId = getDraftRequestId();

  const [providers, setProviders] = useState([]);
  const [status, setStatus] = useState('loading'); // 'loading' | 'done' | 'error'
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [notice, setNotice] = useState('');

  // Ids of every provider already shown on this visit, so "Find another Service
  // Provider" refreshes the list with providers the customer hasn't seen yet
  // instead of navigating away (same behaviour as the mobile app).
  const seenIdsRef = useRef(new Set());

  // What the list was filtered by (sent by the backend with the providers): the customer's search
  // radius, the requested date/time and how many providers were left out and why.
  const [scope, setScope] = useState({ radiusKm: null, schedule: null, hidden: null });

  // ---- Search radius slider (same behaviour as RecommendServiceProvider.js on mobile) ----
  // Starts at the radius the customer set on the map in CreateServiceRequest (the backend sends it back
  // as `radiusKm`); null until the first response. The slider can widen or narrow it at any time.
  const [searchRadiusKm, setSearchRadiusKm] = useState(null);
  const [radiusLimits, setRadiusLimits] = useState({
    minKm: FALLBACK_MIN_RADIUS_KM,
    maxKm: FALLBACK_MAX_RADIUS_KM,
  });
  const [isWidening, setIsWidening] = useState(false);
  const [radiusMessage, setRadiusMessage] = useState('');

  const isMountedRef = useRef(true);
  const radiusKmRef = useRef(null); // the radius the next request should use (null = the draft's saved one)
  const radiusDebounceRef = useRef(null);
  const providersRef = useRef([]);
  const isLoadingRef = useRef(true);
  const widenIdRef = useRef(0); // bumped on every slider change so an older merge can't overwrite a newer one
  const latestLoadIdRef = useRef(0); // bumped on every full search so a slow, older response is ignored

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (radiusDebounceRef.current) clearTimeout(radiusDebounceRef.current);
    };
  }, []);

  useEffect(() => {
    providersRef.current = providers;
  }, [providers]);

  useEffect(() => {
    isLoadingRef.current = status === 'loading';
  }, [status]);

  // The slider's range comes from the backend (the same limits every endpoint enforces), so web and
  // mobile can never disagree. If the call fails the 5-100 km fallback matches the backend.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const options = await getServiceRequestOptions();
        const range = options?.searchRadius ?? options?.options?.searchRadius;
        if (!cancelled && Number.isFinite(range?.minKm) && Number.isFinite(range?.maxKm)) {
          setRadiusLimits({ minKm: range.minKm, maxKm: range.maxKm });
        }
      } catch {
        /* keep the fallback range */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // One call to the backend for the ranked list, already narrowed by the same safety net as before.
  // `radiusOverride` (km) is the slider's value; without it the backend uses the draft's saved radius.
  const fetchRanked = useCallback(
    async (radiusOverride) => {
      const data = await getRecommendedProviders(
        requestId,
        radiusOverride ? { radiusKm: radiusOverride } : undefined
      );
      const serverRadius = Number(data?.radiusKm);
      const radiusKm = Number.isFinite(serverRadius) && serverRadius > 0 ? serverRadius : null;
      const filters = { radiusKm, locationType: data?.serviceLocationType ?? null };
      const ranked = (data?.providers ?? []).map(toProviderCard).filter((p) => isEligible(p, filters));
      return { ranked, radiusKm, schedule: data?.schedule ?? null, hidden: data?.hidden ?? null };
    },
    [requestId]
  );

  // Always re-fetches from the backend: the ranked list (category match first,
  // then rating, then distance, with availability for the request's preferred
  // schedule) is computed server-side for this draft request. With findAnother,
  // providers already shown are left out; once every provider has been seen the
  // rotation restarts from the best matches, never a less relevant set.
  const loadProviders = useCallback(
    async ({ findAnother = false } = {}) => {
      if (!requestId) return;
      const loadId = ++latestLoadIdRef.current;
      setStatus('loading');
      setNotice('');
      setRadiusMessage('');
      setIsWidening(false);
      try {
        const { ranked, radiusKm, schedule, hidden } = await fetchRanked(radiusKmRef.current);
        if (!isMountedRef.current || loadId !== latestLoadIdRef.current) return;

        if (radiusKm) {
          radiusKmRef.current = radiusKm;
          setSearchRadiusKm(radiusKm);
        }
        setScope({ radiusKm, schedule, hidden });
        if (!findAnother) seenIdsRef.current.clear();

        let next = findAnother ? ranked.filter((p) => !seenIdsRef.current.has(p.id)) : ranked;
        let restarted = false;
        if (findAnother && next.length === 0 && ranked.length > 0) {
          seenIdsRef.current.clear();
          next = ranked;
          restarted = true;
        }

        next.forEach((p) => seenIdsRef.current.add(p.id));
        setProviders(next);
        // The providers the backend recommends (recommended: true) start selected.
        setSelectedIds(new Set(next.filter((p) => p.recommended).map((p) => p.id)));
        if (restarted) {
          setNotice("You've seen every available service provider — showing the best matches again.");
        }
        setStatus('done');
      } catch {
        if (isMountedRef.current && loadId === latestLoadIdRef.current) setStatus('error');
      }
    },
    [requestId, fetchRanked]
  );

  useEffect(() => {
    loadProviders();
  }, [loadProviders]);

  // Applies the slider's radius WITHOUT replacing the list (same as mobile):
  //   1. providers already displayed stay, except any now farther than a smaller radius;
  //   2. the backend is asked for providers inside the new radius;
  //   3. the ones that are new are appended, so widening 5 km -> 50 km turns 2 providers into
  //      2 + every provider found between 5 and 50 km.
  const applyRadius = useCallback(
    async (km) => {
      // A full search is still running (it may have started with the old radius): just redo it.
      if (isLoadingRef.current) {
        loadProviders();
        return;
      }
      const loadId = latestLoadIdRef.current;
      const widenId = ++widenIdRef.current;
      const isCurrent = () =>
        isMountedRef.current && loadId === latestLoadIdRef.current && widenId === widenIdRef.current;

      const previous = providersRef.current;
      const kept = previous.filter((p) => p.distanceKm === null || p.distanceKm <= km);
      setIsWidening(true);
      setRadiusMessage('');
      try {
        const { ranked, radiusKm, schedule, hidden } = await fetchRanked(km);
        if (!isCurrent()) return;

        const keptIds = new Set(kept.map((p) => p.id));
        const added = ranked.filter((p) => !keptIds.has(p.id));
        const merged = [...kept, ...added];
        merged.forEach((p) => seenIdsRef.current.add(p.id));

        setProviders(merged);
        // Keep the customer's picks that survived; if none did, fall back to the recommended ones.
        setSelectedIds((current) => {
          const mergedIds = new Set(merged.map((p) => p.id));
          const next = new Set([...current].filter((id) => mergedIds.has(id)));
          if (next.size === 0) merged.filter((p) => p.recommended).forEach((p) => next.add(p.id));
          return next;
        });
        setScope({ radiusKm: radiusKm ?? km, schedule, hidden });
        // The backend clamps the radius to its allowed range: show the value it really used.
        if (radiusKm && radiusKm !== km) {
          radiusKmRef.current = radiusKm;
          setSearchRadiusKm(radiusKm);
        }

        const shownKm = radiusKm ?? km;
        if (merged.length === 0) {
          setRadiusMessage(`No service providers within ${shownKm} km. Increase the radius to see more.`);
        } else if (added.length > 0) {
          setRadiusMessage(
            `Added ${added.length} service provider${added.length === 1 ? '' : 's'} within ${shownKm} km.`
          );
        } else if (merged.length < previous.length) {
          setRadiusMessage(`Showing service providers within ${shownKm} km.`);
        } else {
          setRadiusMessage(`No additional service providers within ${shownKm} km.`);
        }
      } catch {
        if (isCurrent()) setRadiusMessage('Could not search the wider area. Please try again.');
      } finally {
        if (isCurrent()) setIsWidening(false);
      }
    },
    [fetchRanked, loadProviders]
  );

  // Slider: remember the new radius, then merge once the customer pauses (debounced so dragging
  // doesn't fire a backend request for every step). The backend saves it on the draft request.
  const handleRadiusChange = (km) => {
    radiusKmRef.current = km;
    setSearchRadiusKm(km);
    if (radiusDebounceRef.current) clearTimeout(radiusDebounceRef.current);
    radiusDebounceRef.current = setTimeout(() => applyRadius(km), RADIUS_DEBOUNCE_MS);
  };

  if (!requestId) return <Navigate to="/customer/requests/new" replace />;

  // Clicking a card toggles it; the selected ids are submitted with the request.
  const toggleProvider = (id) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Sends the draft request to the chosen providers (POST /:id/submit); it then
  // shows up in their Incoming Service Requests list.
  const handleSubmit = async () => {
    if (submitting || status === 'loading' || selectedIds.size === 0) return;
    if (radiusDebounceRef.current) clearTimeout(radiusDebounceRef.current);
    setSubmitting(true);
    setSubmitError('');
    try {
      await submitServiceRequest(requestId, [...selectedIds]);
      // The confirmation screen shows which request went to which providers.
      const sentTo = providers
        .filter((p) => selectedIds.has(p.id))
        .map((p) => ({ id: p.id, name: p.name }));
      clearDraftRequestId();
      navigate('/customer/requests/new/request-submitted', {
        state: { requestId, providers: sentTo },
      });
    } catch (err) {
      setSubmitError(err.message || 'Could not submit the request. Please try again.');
      setSubmitting(false);
    }
  };

  // Stay on this screen and show the next set of providers: re-fetch the ranked
  // list from the backend, leaving out the ones already shown (see loadProviders).
  const handleFindAnother = () => {
    if (status === 'loading' || submitting) return;
    loadProviders({ findAnother: true });
  };

  return (
    <CustomerSidebar>
      <div className="relative box-border px-4 py-6 sm:px-9">
        <ExitRequestControl requestId={requestId} />
        <h1 className="m-0 flex min-h-[68px] items-center font-[Quicksand] text-[32px] font-bold leading-tight text-[#005FCA] sm:text-[40px] lg:text-[48px] lg:leading-[32px]">
          Creating Service Request
        </h1>
        <StepProgress activeStep={3} />

        <h2 className="m-0 mt-10 font-[Roboto] text-[20px] font-semibold leading-[23px] text-[#292727] lg:mt-[50px]">
          Recommended Service Providers
        </h2>
        <p className="m-0 mt-4 max-w-[520px] font-[SF_Pro,system-ui,sans-serif] text-[20px] leading-[24px] text-[#484040]">
          Matched by specialization, customer satisfaction sentiments, ratings and distance from you.
        </p>
        {status === 'done' && (scope.radiusKm || scope.schedule?.date) && (
          <p className="m-0 mt-2 font-[Roboto] text-[13px] text-[#817C7C]">
            Showing only providers
            {scope.radiusKm ? ` within ${scope.radiusKm} km of your location` : ''}
            {scope.radiusKm && scope.schedule?.date ? ' and' : ''}
            {scope.schedule?.date ? ` free on ${formatSchedule(scope.schedule)}` : ''}.
          </p>
        )}

        {status === 'loading' && (
          <p className="m-0 mt-10 font-[Roboto] text-[14px] text-[#817C7C]">
            Finding recommended service providers…
          </p>
        )}
        {status === 'error' && (
          <div role="alert" className="mt-10 font-[Roboto] text-[14px] text-[#B91C1C]">
            <p className="m-0">Could not load recommended providers. Please try again.</p>
            <button
              type="button"
              onClick={() => loadProviders()}
              className="mt-2 cursor-pointer border-0 bg-transparent p-0 font-[Quicksand] text-[16px] font-medium text-[#3C3A3A] underline"
            >
              Try again
            </button>
          </div>
        )}
        {status === 'done' && providers.length === 0 && (
          <div className="mt-10 max-w-[520px] font-[Roboto] text-[14px] text-[#817C7C]">
            <p className="m-0">
              No service providers match your request right now. Only providers within your search radius,
              available on your preferred schedule and specialized in this category are shown. Try increasing
              the search radius below, or go back and choose a different date or time.
            </p>
            {scope.hidden && (
              <ul className="m-0 mt-2 list-disc pl-5 text-[13px]">
                {scope.hidden.outOfRange > 0 && (
                  <li>
                    {scope.hidden.outOfRange} outside your {scope.radiusKm ? `${scope.radiusKm} km ` : ''}search
                    radius (or their own home-service range)
                  </li>
                )}
                {scope.hidden.unavailable > 0 && (
                  <li>{scope.hidden.unavailable} not available on your requested date and time</li>
                )}
                {scope.hidden.unknownDistance > 0 && (
                  <li>{scope.hidden.unknownDistance} whose location could not be measured</li>
                )}
                {scope.hidden.noHomeService > 0 && <li>{scope.hidden.noHomeService} that do not offer home service</li>}
                {scope.hidden.category > 0 && <li>{scope.hidden.category} in a different line of work</li>}
              </ul>
            )}
          </div>
        )}

        {status !== 'loading' && (
          <div className="mt-[41px] overflow-x-auto">
            <div className="grid max-w-[927px] grid-cols-1 gap-x-[31px] gap-y-[21px] xl:grid-cols-2">
              {providers.map((provider) => {
                const selected = selectedIds.has(provider.id);
                return (
                  <button
                    key={provider.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggleProvider(provider.id)}
                    className={`relative box-border block h-[187px] w-full min-w-[448px] cursor-pointer rounded-[10px] border bg-white p-0 text-left font-[SF_Pro,system-ui,sans-serif] text-[#484040] ${
                      selected
                        ? 'border-[#689494] shadow-[inset_0_0_0_1px_#689494]'
                        : 'border-[#818080]'
                    }`}
                  >
                    {provider.avatarUrl ? (
                      <img
                        src={provider.avatarUrl}
                        alt={provider.name}
                        className="absolute left-[9px] top-[18px] h-[54px] w-[54px] rounded-full object-cover"
                      />
                    ) : (
                      <div className="absolute left-[9px] top-[18px] h-[54px] w-[54px] rounded-full bg-[#D9D9D9]" />
                    )}

                    <p className="absolute left-[77px] top-[22px] m-0 text-[13px] font-bold leading-[16px]">
                      {provider.name}
                    </p>
                    {provider.category && (
                      <p className="absolute left-[77px] top-[46px] m-0 text-[12px] leading-[14px]">
                        {provider.category}
                      </p>
                    )}

                    <div className="absolute right-[14px] top-[22px] flex gap-2">
                      {provider.verified && (
                        <span className="flex h-[28px] w-[118px] items-center rounded-[10px] bg-[rgba(87,127,187,0.46)] pl-1 text-[12px] leading-[14px] text-[#0255AF]">
                          <CheckBadgeIcon />
                          <span className="ml-[11px]">Verified</span>
                        </span>
                      )}
                      {provider.available && (
                        <span className="flex h-[28px] w-[110px] items-center justify-center rounded-[10px] bg-[#86FF8A] text-[12px] leading-[14px] text-[#167713]">
                          Available
                        </span>
                      )}
                    </div>

                    <div className="absolute left-[72px] top-[72px] flex items-center text-[12px] leading-[14px]">
                      <img src={starIcon} alt="" className="h-[27px] w-[27px]" />
                      <div className="ml-2 flex -translate-y-[2px] items-center">
                        <span>{provider.rating}</span>
                        <span className="ml-[31px]">{provider.reviewCount} reviews</span>
                        <span className="ml-[35px]">{provider.yearsExperience} years experience</span>
                      </div>
                    </div>

                    <div className="absolute left-[76px] top-[109px] text-[12px] leading-[14px]">
                      <p className="m-0">
                        <span className="font-bold">Specialities:</span> {provider.specialities}
                      </p>
                      <p className="m-0">
                        <span className="font-bold">Location:</span> {provider.location}
                      </p>
                      <p className="m-0">
                        <span className="font-bold">Available:</span> {provider.availability}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="mt-12 flex max-w-[927px] flex-col items-center lg:mt-[49px]">
          {notice && (
            <p className="m-0 mb-3 text-center font-[Roboto] text-[12px] text-[#817C7C]">
              {notice}
            </p>
          )}
          {submitError && (
            <p role="alert" className="m-0 mb-3 text-center font-[Roboto] text-[13px] text-[#B91C1C]">
              {submitError}
            </p>
          )}
          <button
            type="button"
            onClick={handleSubmit}
            disabled={selectedIds.size === 0 || submitting || status === 'loading'}
            className="box-border flex h-[46px] w-full max-w-[348px] cursor-pointer items-center justify-center rounded-lg border border-black/30 bg-gradient-to-r from-[#0255AF] to-[#04A5A5] font-[Quicksand] text-[16px] font-bold leading-[23px] text-white disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? 'Submitting…' : 'Submit Service Request'}
          </button>
          <button
            type="button"
            onClick={handleFindAnother}
            disabled={status === 'loading' || submitting}
            className="mt-[18px] cursor-pointer border-0 bg-transparent p-0 font-[Quicksand] text-[16px] font-medium leading-[20px] text-[#3C3A3A] underline disabled:cursor-not-allowed disabled:opacity-60"
          >
            {status === 'loading' ? 'Finding another service provider…' : 'Find another Service Provider'}
          </button>

          {/* Below "Find another Service Provider". Always visible (providers listed, loading or empty)
              so the customer can widen the search for more choices. Locked while submitting. Starts at
              the radius set in CreateServiceRequest. */}
          <div className="mt-10 w-full max-w-[520px] border-t border-[#D9D9D9] pt-6">
            <RadiusSlider
              label="Search radius"
              value={searchRadiusKm ?? radiusLimits.minKm}
              onChange={handleRadiusChange}
              min={radiusLimits.minKm}
              max={radiusLimits.maxKm}
              disabled={searchRadiusKm === null || submitting}
            />
            <p className="m-0 mt-4 font-[Roboto] text-[13px] leading-[16px] text-[#817C7C]">
              Want more choices? Increase the radius to include service providers farther away.
            </p>
            <p role="status" aria-live="polite" className="m-0 mt-2 min-h-[16px] font-[Roboto] text-[13px] leading-[16px] text-[#484040]">
              {isWidening
                ? `Searching within ${searchRadiusKm} km…`
                : radiusMessage}
            </p>
          </div>
        </div>
      </div>
    </CustomerSidebar>
  );
}