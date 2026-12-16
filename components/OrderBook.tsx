'use client';

import { useEffect, useState } from 'react';
import { price } from '@/lib/format';
import type { BookResponse, Kind } from '@/lib/types';

const sizeFmt = (v: number) =>
  v >= 1000 ? v.toLocaleString('en-US', { maximumFractionDigits: 0 }) : v.toLocaleString('en-US', { maximumFractionDigits: 4 });

/** The top of Hyperliquid's book, asks over bids, with cumulative depth bars. */
export function OrderBook({ kind, id, rows = 12 }: { kind: Kind; id: string; rows?: number }) {
  const [book, setBook] = useState<BookResponse | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let live = true;
    setBook(null);
    const load = () =>
      fetch(`/api/book/${encodeURIComponent(id)}${kind === 'spot' ? '?kind=spot' : ''}`)
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error())))
        .then((b: BookResponse) => live && (setBook(b), setError(false)))
        .catch(() => live && setError(true));
    load();
    // Paused while the tab is hidden.
    const t = setInterval(() => document.visibilityState === 'visible' && load(), 3000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [id, kind]);

  if (!book) {
    return error ? <p className="note">The order book is not answering.</p> : <div className="skel" style={{ height: '100%', minHeight: 300 }} />;
  }
  const asks = book.asks.slice(0, rows);
  const bids = book.bids.slice(0, rows);
  const cum = (l: { sz: number }[]) => l.reduce<number[]>((a, x, i) => (a.push((a[i - 1] ?? 0) + x.sz), a), []);
  const askCum = cum(asks);
  const bidCum = cum(bids);
  const max = Math.max(askCum[askCum.length - 1] ?? 0, bidCum[bidCum.length - 1] ?? 0) || 1;
  const bestAsk = asks[0]?.px;
  const bestBid = bids[0]?.px;
  const spread = bestAsk && bestBid ? bestAsk - bestBid : null;
  const mid = bestAsk && bestBid ? (bestAsk + bestBid) / 2 : null;

  return (
    <div className="book">
      <div className="book-head"><span>Price</span><span>Size</span><span>Total</span></div>
      <div className="book-side asks">
        {asks
          .map((l, i) => ({ l, total: askCum[i]! }))
          .reverse()
          .map(({ l, total }) => (
            <div className="lvl" key={`a${l.px}`}>
              <i style={{ width: `${(total / max) * 100}%` }} />
              <span className="down">{price(l.px)}</span>
              <span>{sizeFmt(l.sz)}</span>
              <span>{sizeFmt(total)}</span>
            </div>
          ))}
      </div>
      <div className="book-mid">
        <b>{price(mid)}</b>
        {spread !== null && mid && <span>Spread {price(spread)} · {((spread / mid) * 100).toFixed(3)}%</span>}
      </div>
      <div className="book-side bids">
        {bids.map((l, i) => (
          <div className="lvl" key={`b${l.px}`}>
            <i style={{ width: `${(bidCum[i]! / max) * 100}%` }} />
            <span className="up">{price(l.px)}</span>
            <span>{sizeFmt(l.sz)}</span>
            <span>{sizeFmt(bidCum[i]!)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
