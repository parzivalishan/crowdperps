'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Avatar } from './Avatar';
import { Search } from './icons';
import { pct, price, usdCompact } from '@/lib/format';
import { useMarkets } from './useMarkets';
import type { Kind, MarketRow } from '@/lib/types';

export const hrefFor = (m: { kind: Kind; id: string }) =>
  m.kind === 'perp' ? `/m?c=${encodeURIComponent(m.id)}` : `/m?spot=${m.id}`;

/** A drop-down market list, opened from the market name in the header. */
export function MarketSwitcher({ kind, onClose }: { kind: Kind; onClose(): void }) {
  const router = useRouter();
  const [tab, setTab] = useState<Kind>(kind);
  const [q, setQ] = useState('');
  const rows: MarketRow[] | null = useMarkets(tab, 30_000).data?.markets ?? null;
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    const onDown = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && onClose();
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onDown);
    };
  }, [onClose]);

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (rows ?? []).filter((m) => !t || m.label.toLowerCase().includes(t) || m.base.toLowerCase().includes(t));
  }, [rows, q]);

  return (
    <div className="switcher" ref={box} role="dialog" aria-label="Choose a market">
      <div className="seg" role="tablist">
        <button className={tab === 'perp' ? 'on' : ''} onClick={() => setTab('perp')}>Perps</button>
        <button className={tab === 'spot' ? 'on' : ''} onClick={() => setTab('spot')}>Spot</button>
      </div>
      <div className="searchbox" style={{ marginTop: 10 }}>
        <Search size={16} />
        <input className="search" autoFocus placeholder="Search markets" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="switcher-head"><span>Market</span><span>Price</span><span>24h</span><span>Volume</span></div>
      <div className="switcher-list">
        {!rows && [0, 1, 2, 3, 4].map((i) => <div key={i} className="skel" style={{ height: 36 }} />)}
        {shown.map((m) => (
          <button
            key={`${m.kind}-${m.id}`}
            className="switcher-row"
            onClick={() => {
              onClose();
              router.push(hrefFor(m));
            }}
          >
            <span className="name">
              <Avatar srcs={m.logos} name={m.base} size={22} />
              {m.label}
              {m.maxLeverage ? <span className="badge">{m.maxLeverage}x</span> : null}
            </span>
            <span className="mono">{price(m.price)}</span>
            <span className={`mono ${(m.change24h ?? 0) >= 0 ? 'up' : 'down'}`}>{pct(m.change24h)}</span>
            <span className="mono sub" style={{ margin: 0 }}>{usdCompact(m.volume)}</span>
          </button>
        ))}
        {rows && shown.length === 0 && <p className="note">No markets match.</p>}
      </div>
    </div>
  );
}
