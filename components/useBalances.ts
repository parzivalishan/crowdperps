'use client';

import { useCallback, useEffect, useState } from 'react';
import { load, peek, subscribe } from '@/lib/cache';
import type { BalancesResponse } from '@/lib/chains';
import { customTokens, onTokensChange, tokensParam } from '@/lib/wallet/tokens';

const keyFor = (a: string) => `balances:${a.toLowerCase()}`;

/**
 * Native coin, USDC and imported tokens on each EVM network for [address].
 * Shared across the tab: every page sees the same numbers, opening an asset
 * keeps the list as it was, and a reload paints the last read at once.
 * Re-read every 30 s; `refresh()` reads now (after a send or a new token).
 */
export function useBalances(address: string | null) {
  const key = address ? keyFor(address) : '';
  const [data, setData] = useState<BalancesResponse | null>(() => (address ? peek<BalancesResponse>(key) : null));

  const fetchNow = useCallback(
    (force: boolean) => {
      if (!address) return Promise.resolve();
      return load<BalancesResponse>(
        key,
        async () => {
          const r = await fetch(`/api/balances/${address}?tokens=${tokensParam(customTokens())}${force ? `&r=${Date.now()}` : ''}`);
          return r.ok ? ((await r.json()) as BalancesResponse) : null;
        },
        25_000,
        force,
      );
    },
    [address, key],
  );
  const refresh = useCallback(() => void fetchNow(true), [fetchNow]);

  useEffect(() => {
    if (!address) {
      setData(null);
      return;
    }
    setData(peek<BalancesResponse>(key));
    const off = subscribe(key, () => setData(peek<BalancesResponse>(key)));
    fetchNow(false);
    const t = setInterval(() => document.visibilityState === 'visible' && fetchNow(false), 30_000);
    const offTokens = onTokensChange(() => fetchNow(true));
    return () => {
      off();
      offTokens();
      clearInterval(t);
    };
  }, [address, key, fetchNow]);

  return { data, refresh };
}
