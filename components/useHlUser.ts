'use client';

import { useCallback, useEffect, useState } from 'react';

// The connected account's live Hyperliquid state for trading, read straight
// from Hyperliquid's public info endpoint (fresh after every order, no cache
// in between): open orders, spot balances, and per-market leverage and
// buying power.

const INFO = 'https://api.hyperliquid.xyz/info';
const info = async <T,>(body: unknown): Promise<T | null> => {
  try {
    const r = await fetch(INFO, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000) });
    return r.ok ? ((await r.json()) as T) : null;
  } catch {
    return null;
  }
};

export interface OpenOrder {
  coin: string;
  side: 'A' | 'B';
  limitPx: string;
  sz: string;
  origSz: string;
  oid: number;
  timestamp: number;
  orderType: string;
  reduceOnly: boolean;
  triggerPx?: string;
  isTrigger?: boolean;
}
export interface SpotBalance { coin: string; total: string; hold: string; entryNtl?: string }
export interface AssetData { leverage: { type: 'cross' | 'isolated'; value: number }; availableToTrade: [string, string]; maxTradeSzs: [string, string] }

export function useHlUser(user: string | null, coin: string | null, kind: 'perp' | 'spot') {
  const [orders, setOrders] = useState<OpenOrder[] | null>(null);
  const [spot, setSpot] = useState<SpotBalance[] | null>(null);
  const [asset, setAsset] = useState<AssetData | null>(null);
  const [tick, setTick] = useState(0);
  const refresh = useCallback(() => setTick((n) => n + 1), []);

  useEffect(() => {
    if (!user) {
      setOrders(null);
      setSpot(null);
      setAsset(null);
      return;
    }
    let live = true;
    const load = async () => {
      const [o, s, a] = await Promise.all([
        info<OpenOrder[]>({ type: 'frontendOpenOrders', user }),
        info<{ balances: SpotBalance[] }>({ type: 'spotClearinghouseState', user }),
        kind === 'perp' && coin ? info<AssetData>({ type: 'activeAssetData', user, coin }) : Promise.resolve(null),
      ]);
      if (!live) return;
      if (o) setOrders(o);
      if (s) setSpot(s.balances ?? []);
      setAsset(a);
    };
    load();
    const t = setInterval(() => document.visibilityState === 'visible' && load(), 8000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [user, coin, kind, tick]);

  return { orders, spot, asset, refresh };
}
