'use client';

import Link from 'next/link';
import { hrefFor } from './MarketSwitcher';
import { pct, price } from '@/lib/format';
import { useMarkets } from './useMarkets';

/** The busiest perps along the foot of the workspace. */
export function TickerStrip({ current }: { current: string }) {
  const rows = (useMarkets('perp').data?.markets ?? []).slice(0, 24);
  return (
    <div className="ticker" aria-label="Busiest markets">
      {rows.map((m) => (
        <Link key={m.id} href={hrefFor(m)} className={`tick ${m.id === current ? 'on' : ''}`}>
          <b>{m.label}</b>
          <span className="mono">{price(m.price)}</span>
          <span className={`mono ${(m.change24h ?? 0) >= 0 ? 'up' : 'down'}`}>{pct(m.change24h)}</span>
        </Link>
      ))}
    </div>
  );
}
