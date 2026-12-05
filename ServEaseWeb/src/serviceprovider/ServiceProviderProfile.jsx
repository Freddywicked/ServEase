import { useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import ServiceProviderSidebar from '../components/ServiceProviderSidebar.jsx';
import UserAvatar from '../components/UserAvatar.jsx';
import ReportProblem from '../components/ReportProblem.jsx';
import RatingSummary, { buildRatingCounts } from '../components/RatingsSummary.jsx';
import * as api from '../api/client';
import { useAuth } from '../context/auth_context';

// Returns the first non-empty value found under any of the given keys of `source`.
// Account fields are read from the logged-in user (useAuth) and the provider application
// (GET /api/me -> data.provider). If your backend names them differently, only the key lists
// and the small helpers in this file need to change.
const pickFirst = (source, keys) => {
  for (const key of keys) {
    const value = source?.[key];
    if (value !== undefined && value !== null && String(value).trim() !== '') return String(value);
  }
  return '';
};

const MOBILE_KEYS = [
  'phone',
  'phone_number',
  'phoneNumber',
  'mobile_number',
  'mobileNumber',
  'mobile',
  'mobile_no',
  'contact_number',
  'contactNumber',
  'contact_no',
  'contact',
];
const ADDRESS_KEYS = ['address', 'address_details', 'addressDetails', 'location'];

// Turns whatever the backend stores for a list of services into a clean string[]:
// a real array, a JSON string ('["Phone repair"]') or a comma separated string.
const toList = (value) => {
  if (!value) return [];
  if (Array.isArray(value)) {
    return value
      .map((item) => (typeof item === 'string' ? item : item?.name ?? item?.label ?? item?.category))
      .filter(Boolean);
  }
  if (typeof value === 'string') {
    try {
      return toList(JSON.parse(value));
    } catch {
      return value
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean);
    }
  }
  return [];
};

const SERVICE_KEYS = [
  'services',
  'service_categories',
  'serviceCategories',
  'selected_categories',
  'selectedCategories',
  'categories',
  'specialties',
  'specialities',
  'other_service',
  'otherService',
  'other_services',
  'otherServices',
  'home_repair_services',
  'homeRepairServices',
];

// Last resort when the backend uses names that are not listed above: look at every key of the
// record whose name matches `pattern` (ids, statuses and timestamps are skipped).
const SKIP_KEYS = /(^|_)id$|status|verif|_at$|created|updated|password|token|offer/i;
const valuesByKeyPattern = (record, pattern) =>
  Object.entries(record || {})
    .filter(([key]) => pattern.test(key) && !SKIP_KEYS.test(key))
    .map(([, value]) => value);

const firstText = (values) => {
  const found = values.find(
    (value) => (typeof value === 'string' || typeof value === 'number') && String(value).trim() !== ''
  );
  return found === undefined ? '' : String(found);
};

// Services the provider applied with (selected categories + the services they typed in).
const getServices = (provider) => {
  const known = SERVICE_KEYS.flatMap((key) => toList(provider?.[key]));
  const all =
    known.length > 0
      ? known
      : valuesByKeyPattern(provider, /categor|service|speciali?t/i).flatMap(toList);
  return [...new Set(all)];
};

// Supports availability as { days, hours }, as a string (or JSON string), or as separate columns.
const getAvailability = (provider) => {
  let source = provider?.availability ?? provider?.schedule;
  if (typeof source === 'string') {
    try {
      source = JSON.parse(source);
    } catch {
      return { days: source.trim(), hours: '' };
    }
  }
  const days =
    source?.days ??
    provider?.available_days ??
    provider?.availability_days ??
    provider?.working_days ??
    '';
  const hours =
    source?.hours ??
    provider?.available_hours ??
    provider?.availability_hours ??
    provider?.working_hours ??
    '';
  if (days || hours) return { days, hours };

  // Fallback: any text field that looks like an availability / schedule column.
  const texts = valuesByKeyPattern(provider, /avail|schedule|working/i).filter(
    (value) => typeof value === 'string' && value.trim() !== '' && !/^(true|false|0|1)$/i.test(value.trim())
  );
  return { days: texts[0] ?? '', hours: texts[1] ?? '' };
};

// ── Availability = the provider's working hours ──────────────────────────
// Set on the Edit Profile screen (days + start/end time, e.g. a shop that opens 10:00 AM -
// 6:00 PM, or a freelancer's own hours). It is NOT the calendar: the time slots under
// "Manage your Calendar" are the universal appointment slots, and a provider can still accept
// a request outside their working hours.

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

// ['Monday','Tuesday','Wednesday','Friday'] -> 'Monday - Wednesday, Friday'
const formatDayRanges = (days) => {
  const indexes = WEEKDAYS.map((day, i) => (days.includes(day) ? i : -1)).filter((i) => i >= 0);
  const ranges = [];
  let runStart = null;
  indexes.forEach((index, position) => {
    if (runStart === null) runStart = index;
    const isEndOfRun = indexes[position + 1] !== index + 1;
    if (isEndOfRun) {
      ranges.push(runStart === index ? WEEKDAYS[index] : `${WEEKDAYS[runStart]} - ${WEEKDAYS[index]}`);
      runStart = null;
    }
  });
  return ranges.join(', ');
};

// GET /api/providers/me/profile -> other: { availabilityDays: ['Mon', ...] | null,
// availabilityHours: '10:00 AM - 6:00 PM' | null }
const buildWorkingHours = (other) => {
  const days = (Array.isArray(other?.availabilityDays) ? other.availabilityDays : [])
    .map((value) => WEEKDAYS.find((day) => day.slice(0, 3).toLowerCase() === String(value).slice(0, 3).toLowerCase()))
    .filter(Boolean);
  return { days: formatDayRanges(days), hours: other?.availabilityHours || '' };
};


const COMPANY_NAME_KEYS = ['company_name', 'companyName', 'work_name', 'workName'];
const COMPANY_ADDRESS_KEYS = ['company_address', 'companyAddress', 'work_address', 'workAddress'];

function EditButton({ onClick, className = '' }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`box-border h-[39px] w-[109px] cursor-pointer rounded-[10px] border border-[#3F4143] bg-white p-0 font-[SF_Pro,system-ui,sans-serif] text-[16px] font-bold leading-[27px] text-black ${className}`}
    >
      Edit
    </button>
  );
}

// Blue banner + white strip with the avatar, name and Edit button.
// photoUrl is the signed URL from GET /api/providers/me/profile, with the account
// photo (user.photoUrl) as fallback; UserAvatar shows the initial when there is no photo.
function ProfileBanner({ name, photoUrl, onEdit }) {
  return (
    <div className="relative">
      <div className="box-border h-[142px] rounded-b-[1px] rounded-t-[10px] border border-b-0 border-black/[0.14] bg-[#7DABDD]" />
      <div className="relative box-border h-[82px] rounded-b-[10px] border border-t-0 border-black/40 bg-[#FDFFFF]">
        <p className="absolute left-[189px] top-[18px] m-0 max-w-[calc(100%-420px)] truncate font-[Quicksand] text-[24px] font-bold leading-[30px] text-[#292727]">
          {name}
        </p>
        <EditButton onClick={onEdit} className="absolute right-[34px] top-[21px]" />
      </div>

      {/* Positioned wrapper keeps the avatar overlapping the banner; UserAvatar itself
          renders in normal flow inside it. */}
      <div className="absolute left-[27px] top-[82px]">
        <UserAvatar
          name={name}
          src={photoUrl}
          sizeClass="h-[121px] w-[121px]"
          textClass="text-[64px] leading-[77px]"
        />
      </div>
    </div>
  );
}

// A label with one or more bold value lines.
function Field({ label, lines }) {
  return (
    <div className="min-w-0 font-[SF_Pro,system-ui,sans-serif] text-[16px] leading-[27px]">
      <p className="m-0 whitespace-nowrap text-[#484040]">{label}</p>
      {lines.length > 0 ? (
        lines.map((line) => (
          <p key={line} className="m-0 break-words font-bold text-black">
            {line}
          </p>
        ))
      ) : (
        <p className="m-0 font-bold text-black">—</p>
      )}
    </div>
  );
}

function SectionTitle({ children }) {
  return (
    <h2 className="m-0 font-[Quicksand] text-[20px] font-bold leading-[25px] text-[#292727]">{children}</h2>
  );
}

export default function ServiceProviderProfile() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const [provider, setProvider] = useState(undefined); // undefined = still loading, null = never applied
  const [workingHours, setWorkingHours] = useState(null); // { days, hours } from the profile endpoint; null = not loaded
  const [account, setAccount] = useState(null); // user fields returned by GET /api/me (may have more than useAuth)
  const [providerPhotoUrl, setProviderPhotoUrl] = useState(null); // signed URL from GET /api/providers/me/profile
  const [loadError, setLoadError] = useState('');

  // Ratings summary for this provider (the same data customers see on ServiceProviderDetails.jsx):
  //   provider: { rating, reviewCount, ratingBreakdown?: { "5": n, ..., "1": n }, reviews?: [{ rating }] }
  const [feedback, setFeedback] = useState({ rating: 0, reviewCount: 0, counts: null });

  // Load this account's provider application from the backend.
  useEffect(() => {
    if (!user) return undefined;
    let cancelled = false;
    api
      .me()
      .then((data) => {
        if (cancelled) return;
        // Dev-only: shows exactly which fields the backend returns, to match the key lists above.
        if (import.meta.env.DEV) console.debug('[profile] GET /api/me ->', data);
        setAccount(data.user || null);
        setProvider(data.provider || null);
      })
      .catch((err) => {
        if (!cancelled) setLoadError(err.message || "Couldn't load your account.");
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  // The provider photo is stored on the provider record (service_providers.profile_photo),
  // not in users.photo_url, so GET /api/auth/me cannot supply it. Use the same provider
  // profile endpoint as the mobile app and keep the account photo as a fallback.
  useEffect(() => {
    if (!provider) return undefined;
    let cancelled = false;
    api
      .getMyProviderProfile()
      .then((data) => {
        if (cancelled) return;
        setProviderPhotoUrl(data?.photoUrl || null);
        setWorkingHours(buildWorkingHours(data?.other));
      })
      .catch(() => {}); // keep the account photo / initial fallback when unavailable
    return () => {
      cancelled = true;
    };
  }, [provider]);

  // Only verified providers have ratings, so this is skipped otherwise.
  useEffect(() => {
    if (!provider || provider.verification_status !== 'verified') return undefined;
    let cancelled = false;
    api
      .getServiceProviderDetails(user.user_id)
      .then((data) => {
        if (cancelled) return;
        const p = data.provider || {};
        setFeedback({
          rating: p.rating ?? 0,
          reviewCount: p.reviewCount ?? 0,
          counts: buildRatingCounts(p),
        });
      })
      .catch(() => {}); // no ratings yet / not found — the empty container stays
    return () => {
      cancelled = true;
    };
  }, [provider, user]);

  if (loading) return null;
  if (!user) return <Navigate to="/login" replace />;
  if (loadError) {
    return <p className="m-0 p-6 font-[Roboto] text-[14px] text-[#B91C1C]">{loadError}</p>;
  }
  if (provider === undefined) return null;
  // No provider application on this account: send them to choose a role / apply.
  if (provider === null) return <Navigate to="/role-selection" replace />;

  const profile = { ...user, ...(account || {}) };
  const mobile =
    pickFirst(profile, MOBILE_KEYS) ||
    pickFirst(provider, MOBILE_KEYS) ||
    firstText([
      ...valuesByKeyPattern(profile, /phone|mobile|contact/i),
      ...valuesByKeyPattern(provider, /phone|mobile|contact/i),
    ]);
  const address = pickFirst(profile, ADDRESS_KEYS);
  const services = getServices(provider);
  const companyName = pickFirst(provider, COMPANY_NAME_KEYS);
  const companyAddress = pickFirst(provider, COMPANY_ADDRESS_KEYS) || pickFirst(provider, ADDRESS_KEYS);
  // Working hours saved on the Edit Profile screen; the provider record's text column until loaded.
  const availability = workingHours ?? getAvailability(provider);
  const availabilityLines = [availability.days, availability.hours].filter(Boolean);

  // Both Edit buttons open the same edit screen (ServiceProviderEditProfile.jsx), which
  // loads and saves the photo, account details, availability and company details.
  const goToEditProfile = () => navigate('/serviceprovider/profile/edit');

  return (
    <ServiceProviderSidebar>
      <div className="box-border min-w-[820px] px-4 pb-[56px] pt-6 sm:pl-[31px] sm:pr-[66px]">
        <h1 className="m-0 flex min-h-[68px] items-center pl-[23px] font-[Quicksand] text-[32px] font-bold leading-tight text-[#005FCA] sm:text-[40px] lg:text-[48px] lg:leading-[32px]">
          Profile
        </h1>

        <div className="mt-[17px]">
          <ProfileBanner name={user.name} photoUrl={providerPhotoUrl || profile.photoUrl} onEdit={goToEditProfile} />
        </div>

        <div className="mt-[22px] flex justify-end pr-[2px]">
          <button
            type="button"
            onClick={() => navigate('/serviceprovider/reviews')}
            className="cursor-pointer border-0 bg-transparent p-0 font-[SF_Pro,system-ui,sans-serif] text-[15px] font-bold leading-[18px] text-[#032147] underline"
          >
            View Ratings
          </button>
        </div>

        <div className="mt-[12px]">
          <RatingSummary rating={feedback.rating} reviewCount={feedback.reviewCount} counts={feedback.counts} />
        </div>

        <section className="relative mt-[36px] box-border rounded-[10px] border border-black/[0.46] bg-[#FDFFFF] px-[26px] pb-[20px] pt-[20px]">
          <EditButton onClick={goToEditProfile} className="absolute right-[34px] top-[21px]" />

          <SectionTitle>Account Details</SectionTitle>
          <div className="mt-[18px] grid grid-cols-[254fr_286fr_400fr] gap-x-[16px]">
            <Field label="Email Address" lines={user.email ? [user.email] : []} />
            <Field label="Address Details" lines={address ? [address] : []} />
            <Field label="Phone Number" lines={mobile ? [mobile] : []} />
          </div>

          <div className="mt-[30px]">
            <SectionTitle>Other Details</SectionTitle>
          </div>
          <div className="mt-[18px] grid grid-cols-[256fr_289fr_204fr_300fr] gap-x-[16px]">
            <Field label="Category" lines={services} />
            <Field label="Availability" lines={availabilityLines} />
            <Field label="Company Address" lines={companyAddress ? [companyAddress] : []} />
            <Field label="Company Name" lines={companyName ? [companyName] : []} />
          </div>
        </section>

        <div className="mt-[16px] flex justify-end">
          <ReportProblem reporterRole="service_provider" />
        </div>

        {/* DEV ONLY: raw account data from GET /api/me, to see which fields the backend returns.
            Remove this block once the profile fields show correctly. */}
        {import.meta.env.DEV && (
          <details className="mt-6 font-[Roboto] text-[12px] text-[#484040]">
            <summary className="cursor-pointer">Debug: raw /api/me data (dev only)</summary>
            <pre className="mt-2 overflow-x-auto rounded-md bg-[#F3F3F3] p-3 text-[11px]">
              {JSON.stringify({ user: account, provider }, null, 2)}
            </pre>
          </details>
        )}
      </div>

    </ServiceProviderSidebar>
  );
}