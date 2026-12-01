import { useId } from 'react';

// Web counterpart of the mobile components/RadiusSlider.js: a distance slider in kilometres.
// Used for the customer's "Search radius" (RecommendServiceProvider.jsx) and, later, the provider's
// "Home service range" (ServiceCategory.jsx), so both apps stay on the same scale.
//
// min / max come from the backend (GET /api/service-requests/options -> searchRadius), which enforces
// the same 5-100 km range on every endpoint; the defaults below only matter if that call fails.
export const FALLBACK_MIN_RADIUS_KM = 5;
export const FALLBACK_MAX_RADIUS_KM = 100;

export default function RadiusSlider({
  label = 'Search radius',
  value,
  onChange,
  min = FALLBACK_MIN_RADIUS_KM,
  max = FALLBACK_MAX_RADIUS_KM,
  step = 1,
  disabled = false,
}) {
  const id = useId();
  const numeric = Number(value);
  const safeValue = Math.min(Math.max(Number.isFinite(numeric) ? numeric : min, min), max);
  const percent = max > min ? ((safeValue - min) / (max - min)) * 100 : 0;

  return (
    <div className={`w-full font-[Roboto] ${disabled ? 'opacity-60' : ''}`}>
      <div className="flex items-baseline justify-between">
        <label htmlFor={id} className="text-[16px] font-semibold leading-[19px] text-[#292727]">
          {label}
        </label>
        <span className="text-[16px] font-semibold leading-[19px] text-[#0255AF]">{safeValue} km</span>
      </div>

      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={safeValue}
        disabled={disabled}
        onChange={(event) => onChange?.(Number(event.target.value))}
        aria-valuetext={`${safeValue} kilometres`}
        style={{
          background: `linear-gradient(to right, #0255AF 0%, #04A5A5 ${percent}%, #D9D9D9 ${percent}%, #D9D9D9 100%)`,
        }}
        className="mt-4 block h-2 w-full cursor-pointer appearance-none rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-8 focus-visible:outline-[#0255AF] disabled:cursor-not-allowed [&::-moz-range-thumb]:h-5 [&::-moz-range-thumb]:w-5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-white [&::-moz-range-thumb]:bg-[#0255AF] [&::-webkit-slider-thumb]:h-5 [&::-webkit-slider-thumb]:w-5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-white [&::-webkit-slider-thumb]:bg-[#0255AF] [&::-webkit-slider-thumb]:shadow-md"
      />

      <div className="mt-2 flex justify-between text-[12px] leading-[14px] text-[#817C7C]">
        <span>{min} km</span>
        <span>{max} km</span>
      </div>
    </div>
  );
}