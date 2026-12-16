'use client';

import { useEffect, useLayoutEffect, useState } from 'react';

// Before paint in the browser, so a wide window never shows the narrow layout first.
const useIso = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/** True on a window at least [min] px wide. */
export function useWide(min = 1100) {
  const [wide, setWide] = useState(false);
  useIso(() => {
    const q = window.matchMedia(`(min-width: ${min}px)`);
    const on = () => setWide(q.matches);
    on();
    q.addEventListener('change', on);
    return () => q.removeEventListener('change', on);
  }, [min]);
  return wide;
}
