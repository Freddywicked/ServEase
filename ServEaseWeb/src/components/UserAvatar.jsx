import { useState } from 'react';

export default function UserAvatar({
  name = '',
  src = null,
  initials, // optional override (e.g. the provider sidebar's two-letter initials)
  sizeClass, // e.g. 'h-[50px] w-[50px]'
  textClass, // e.g. 'text-[24px] leading-[29px]'
  dot = false, // red unread dot (MessagingWidget inbox)
  className = '',
}) {
  const [failedSrc, setFailedSrc] = useState(null);
  const showPhoto = Boolean(src) && src !== failedSrc;
  const fallback = initials || (name || '').trim()[0]?.toUpperCase() || '';

  return (
    <span
      className={`${dot ? 'relative ' : ''}flex flex-none items-center justify-center overflow-hidden rounded-full bg-[#0255AF] font-[Inter] font-bold text-white ${sizeClass} ${textClass} ${className}`}
    >
      {showPhoto ? (
        <img
          src={src}
          alt=""
          className="h-full w-full object-cover"
          onError={() => setFailedSrc(src)}
        />
      ) : (
        fallback
      )}
      {dot && (
        <span className="absolute right-0 top-0 h-[14px] w-[14px] rounded-full border-2 border-white bg-[#D32F2F]" />
      )}
    </span>
  );
}
