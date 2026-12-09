import { useEffect, useRef, useState } from 'react';

const STORAGE_PREFIX = '@servease/applicationNoticeSeen';
const FINAL_STATUSES = new Set(['verified', 'rejected']);

export const applicationNoticeStorageKey = (userId, status) =>
  `${STORAGE_PREFIX}:${userId}:${status}`;

// Pending remains visible throughout review. A final decision is acknowledged locally
// after its first display; starting another application resets both acknowledgements.
// Exported separately from the hook so the storage behavior can be regression-tested.
export const acknowledgeApplicationNotice = (userId, status) => {
  if (!userId || !status) return false;
  if (status === 'pending') {
    try {
      localStorage.removeItem(applicationNoticeStorageKey(userId, 'verified'));
      localStorage.removeItem(applicationNoticeStorageKey(userId, 'rejected'));
    } catch {
      // The pending status still comes from the backend when storage is unavailable.
    }
    return true;
  }
  if (!FINAL_STATUSES.has(status)) return false;

  const storageKey = applicationNoticeStorageKey(userId, status);
  try {
    if (localStorage.getItem(storageKey) === 'true') return false;
    localStorage.setItem(storageKey, 'true');
  } catch {
    // Storage failure must not hide an important application decision.
  }
  return true;
};

const useApplicationNoticeVisibility = (userId, status) => {
  const [visible, setVisible] = useState(false);
  const handledKey = useRef(null);

  useEffect(() => {
    const key = `${userId ?? ''}:${status ?? ''}`;
    // React StrictMode replays effects in development. Do not acknowledge the same
    // notice twice and accidentally hide it during that replay.
    if (handledKey.current === key) return;
    handledKey.current = key;
    setVisible(acknowledgeApplicationNotice(userId, status));
  }, [userId, status]);

  return visible;
};

export default useApplicationNoticeVisibility;
