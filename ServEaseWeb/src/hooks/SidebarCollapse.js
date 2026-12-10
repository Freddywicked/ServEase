import { useSyncExternalStore } from 'react';

const STORAGE_KEY = 'servease.sidebarCollapsed';
const AUTO_COLLAPSE_QUERY = '(max-width: 900px)';

const readInitial = () => {
  if (typeof window === 'undefined') return false;
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved !== null) return saved === 'true';
  } catch {
    /* storage unavailable, fall through */
  }
  return window.matchMedia(AUTO_COLLAPSE_QUERY).matches;
};

// Lives at module level, so it is NOT reset when a sidebar unmounts/remounts on tab change.
let collapsed = readInitial();
const listeners = new Set();

const setCollapsed = (next, { persist = true } = {}) => {
  const value = typeof next === 'function' ? next(collapsed) : next;
  if (value === collapsed) return;
  collapsed = value;
  if (persist) {
    try {
      window.localStorage.setItem(STORAGE_KEY, String(value));
    } catch {
    }
  }
  listeners.forEach((listener) => listener());
};

if (typeof window !== 'undefined') {
  window
    .matchMedia(AUTO_COLLAPSE_QUERY)
    .addEventListener('change', (e) => setCollapsed(e.matches, { persist: false }));
}

const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const getSnapshot = () => collapsed;

export default function useSidebarCollapsed() {
  const value = useSyncExternalStore(subscribe, getSnapshot, () => false);
  return [value, setCollapsed];
}