'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { MarketView } from '@/components/MarketView';

// One static page for every market (the frontend is a static export):
// /m?c=BTC for a perp, /m?spot=107 for a spot pair.
function Market() {
  const q = useSearchParams();
  const spot = q.get('spot');
  const coin = q.get('c');
  if (spot && /^\d{1,6}$/.test(spot)) return <MarketView kind="spot" id={spot} />;
  if (coin && /^[A-Za-z0-9]{1,20}$/.test(coin)) return <MarketView kind="perp" id={coin} />;
  return <p className="note">Unknown market.</p>;
}

export default function MarketPage() {
  return (
    <Suspense fallback={<div className="skel" style={{ height: 380, marginTop: 16 }} />}>
      <Market />
    </Suspense>
  );
}
