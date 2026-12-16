'use client';

import { useEffect, useState } from 'react';
import { load, peek, subscribe } from '@/lib/cache';
import type { Kind, MarketsResponse } from '@/lib/types';

/**
 * Markets for [kind], shared across the tab. Paints the last read (or the
 * snapshot saved at build time) at once, then refreshes live every [every] ms.
 * A failed read keeps what is on screen.
 */
export function useMarkets(kind: Kind, every = 20_000) {
  const key = `markets:${kind}`;
  const [data, setData] = useState<MarketsResponse | null>(() => peek<MarketsResponse>(key));
  const [error, setError] = useState(false);

  useEffect(() => {
    setData(peek<MarketsResponse>(key));
    const off = subscribe(key, () => setData(peek<MarketsResponse>(key)));
    // Nothing cached yet: show the build-time snapshot while the live list loads.
    if (!peek(key)) {
      fetch(`/snapshot/${kind}.json`)
        .then((r) => (r.ok ? r.json() : null))
        .then((s: MarketsResponse | null) => s && !peek(key) && setData(s))
        .catch(() => {});
    }
    const read = () =>
      load<MarketsResponse>(key, async () => {
        const r = await fetch(`/api/markets?kind=${kind}`);
        if (!r.ok) {
          setError(true);
          return null;
        }
        setError(false);
        return (await r.json()) as MarketsResponse;
      }, every - 2000);
    read();
    const t = setInterval(() => document.visibilityState === 'visible' && read(), every);
    return () => {
      off();
      clearInterval(t);
    };
  }, [key, kind, every]);

  return { data, error };
}
