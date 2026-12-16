'use client';

import { useMemo } from 'react';
import { useMarkets } from './useMarkets';

export interface Ticker {
  price: number | null;
  change24h: number | null;
}

/** Unit price and 24h change by coin, from Hyperliquid's perp list (USDC is 1). */
export function useTickers(): Map<string, Ticker> {
  const { data } = useMarkets('perp', 30_000);
  return useMemo(() => {
    const m = new Map<string, Ticker>();
    for (const r of data?.markets ?? []) m.set(r.id, { price: r.price, change24h: r.change24h });
    m.set('USDC', { price: 1, change24h: 0 });
    return m;
  }, [data]);
}
