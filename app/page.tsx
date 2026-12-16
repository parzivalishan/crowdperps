'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Avatar } from '@/components/Avatar';
import { Search } from '@/components/icons';
import { useMarkets } from '@/components/useMarkets';
import { useWide } from '@/components/useWide';
import { recall, remember } from '@/lib/cache';
import { pct, price, usdCompact } from '@/lib/format';
import type { Kind, MarketRow } from '@/lib/types';

type Filter = 'all' | 'called' | 'long' | 'short' | 'gainers' | 'losers';
type SortKey = 'volume' | 'price' | 'change' | 'oi' | 'funding' | 'crowd';

const FILTERS: [Filter, string][] = [
  ['all', 'All'],
  ['called', 'Most called'],
  ['long', 'Crowd long'],
  ['short', 'Crowd short'],
  ['gainers', 'Gainers'],
  ['losers', 'Losers'],
];

const calls = (m: MarketRow) => (m.crowd ? m.crowd.long + m.crowd.short : 0);
const val: Record<SortKey, (m: MarketRow) => number> = {
  volume: (m) => m.volume,
  price: (m) => m.price ?? -1,
  change: (m) => m.change24h ?? -1e9,
  oi: (m) => m.openInterestUsd ?? -1,
  funding: (m) => m.funding ?? -1e9,
  crowd: (m) => (m.crowd ? (m.crowd.longPct ?? 50) * 1e6 + calls(m) : -1),
};

const hrefFor = (m: MarketRow) => (m.kind === 'perp' ? `/m?c=${encodeURIComponent(m.id)}` : `/m?spot=${m.id}`);

/**
 * Markets: one toolbar (Perps/Spot, search, filters) and the list. On a wide
 * window a full-width table, as an exchange's market page, with sortable
 * columns; on a phone, compact rows.
 */
export default function Markets() {
  const wide = useWide(900);
  const [kind, setKindRaw] = useState<Kind>(() => (recall('markets.kind') === 'spot' ? 'spot' : 'perp'));
  const setKind = (k: Kind) => (setKindRaw(k), remember('markets.kind', k));
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: 'volume', desc: true });
  const { data, error } = useMarkets(kind);

  const rows = useMemo(() => {
    let list = data?.markets ?? [];
    const q = query.trim().toLowerCase();
    if (q) list = list.filter((m) => m.label.toLowerCase().includes(q) || m.base.toLowerCase().includes(q));
    const lp = (m: MarketRow) => m.crowd?.longPct ?? 50;
    if (filter === 'called') list = list.filter((m) => m.crowd).sort((a, b) => calls(b) - calls(a));
    else if (filter === 'long') list = list.filter((m) => m.crowd && lp(m) > 50).sort((a, b) => lp(b) - lp(a));
    else if (filter === 'short') list = list.filter((m) => m.crowd && lp(m) < 50).sort((a, b) => lp(a) - lp(b));
    else if (filter === 'gainers') list = list.filter((m) => (m.change24h ?? 0) > 0).sort((a, b) => b.change24h! - a.change24h!);
    else if (filter === 'losers') list = list.filter((m) => (m.change24h ?? 0) < 0).sort((a, b) => a.change24h! - b.change24h!);
    else {
      const f = val[sort.key];
      list = [...list].sort((a, b) => (sort.desc ? f(b) - f(a) : f(a) - f(b)));
    }
    return list;
  }, [data, query, filter, sort]);

  const centaurOff = data && (data.centaur === 'no_key' || data.centaur === 'error');
  const crowdFilter = filter === 'called' || filter === 'long' || filter === 'short';
  const head = (key: SortKey, label: string, cls = '') => (
    <button
      className={`th-sort ${cls} ${filter === 'all' && sort.key === key ? 'on' : ''}`}
      onClick={() => {
        setFilter('all');
        setSort((s) => ({ key, desc: s.key === key ? !s.desc : true }));
      }}
    >
      {label}
      {filter === 'all' && sort.key === key && <span>{sort.desc ? '↓' : '↑'}</span>}
    </button>
  );

  return (
    <div className="markets">
      <header className="mk-bar">
        <div className="mk-title">
          <h1>Markets</h1>
          <span className="eyebrow"><span className="live-dot" /> Hyperliquid · {data ? data.markets.length : '…'} {kind === 'perp' ? 'perps' : 'spot pairs'}</span>
        </div>
        <div className="seg mk-seg" role="tablist">
          <button role="tab" aria-selected={kind === 'perp'} className={kind === 'perp' ? 'on' : ''} onClick={() => setKind('perp')}>Perps</button>
          <button role="tab" aria-selected={kind === 'spot'} className={kind === 'spot' ? 'on' : ''} onClick={() => setKind('spot')}>Spot</button>
        </div>
        <div className="searchbox mk-search">
          <Search size={16} />
          <input className="search" placeholder="Search markets" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
      </header>

      <div className="chips mk-chips" role="tablist">
        {FILTERS.map(([f, label]) => (
          <button key={f} role="tab" aria-selected={filter === f} className={`chip ${filter === f ? 'on' : ''}`} onClick={() => setFilter(f)}>
            {label}
          </button>
        ))}
        {centaurOff && <span className="mk-note">Trader crowd is off: {data!.centaur === 'no_key' ? 'no Centaur key on the server' : 'Centaur is not answering'}.</span>}
      </div>

      {error && !data && <p className="note">Could not load markets. Retrying…</p>}

      {wide ? (
        <div className="mk-table" role="table">
          <div className="mk-tr mk-th" role="row">
            <span className="c-rank">#</span>
            <span className="c-market">Market</span>
            {head('price', 'Price', 'num')}
            {head('change', '24h', 'num')}
            {head('volume', '24h volume', 'num')}
            {kind === 'perp' ? head('oi', 'Open interest', 'num') : <span />}
            {kind === 'perp' ? head('funding', 'Funding / 1h', 'num') : <span />}
            {head('crowd', 'Trader crowd', 'c-crowd')}
          </div>
          {!data && Array.from({ length: 12 }, (_, i) => <div key={i} className="mk-tr"><span className="skel" style={{ gridColumn: '1 / -1', height: 28, margin: 0 }} /></div>)}
          {rows.map((m, i) => (
            <Link key={`${m.kind}-${m.id}`} href={hrefFor(m)} className="mk-tr" role="row">
              <span className="c-rank">{i + 1}</span>
              <span className="c-market">
                <Avatar srcs={m.logos} name={m.base} size={28} />
                <b>{m.label}</b>
                {m.maxLeverage ? <span className="badge">{m.maxLeverage}x</span> : <span className="badge">SPOT</span>}
              </span>
              <span className="num">{price(m.price)}</span>
              <span className={`num ${(m.change24h ?? 0) >= 0 ? 'up' : 'down'}`}>{pct(m.change24h)}</span>
              <span className="num">{usdCompact(m.volume)}</span>
              <span className="num">{m.openInterestUsd != null ? usdCompact(m.openInterestUsd) : ''}</span>
              <span className={`num ${m.funding == null ? '' : m.funding >= 0 ? 'up' : 'down'}`}>{m.funding != null ? `${(m.funding * 100).toFixed(4)}%` : ''}</span>
              <span className="c-crowd"><Crowd m={m} /></span>
            </Link>
          ))}
          {data && rows.length === 0 && <p className="note" style={{ padding: 16 }}>{crowdFilter && centaurOff ? 'This filter needs trader data.' : 'No markets match.'}</p>}
        </div>
      ) : (
        <div className="mk-list">
          {!data && Array.from({ length: 8 }, (_, i) => <div key={i} className="skel" style={{ height: 56 }} />)}
          {rows.map((m) => (
            <Link key={`${m.kind}-${m.id}`} href={hrefFor(m)} className="arow">
              <Avatar srcs={m.logos} name={m.base} size={38} />
              <div className="grow">
                <div className="aname">{m.label} {m.maxLeverage ? <span className="badge">{m.maxLeverage}x</span> : null}</div>
                <div className="asub">Vol {usdCompact(m.volume)}{m.crowd ? ` · ${m.crowd.long}L / ${m.crowd.short}S` : ''}</div>
              </div>
              <div className="aright">
                <b>{price(m.price)}</b>
                <span className={(m.change24h ?? 0) >= 0 ? 'up' : 'down'}>{pct(m.change24h)}</span>
              </div>
            </Link>
          ))}
          {data && rows.length === 0 && <p className="note">No markets match.</p>}
        </div>
      )}
    </div>
  );
}

function Crowd({ m }: { m: MarketRow }) {
  const c = m.crowd;
  if (!c) return <span className="sub" style={{ margin: 0 }}>—</span>;
  const lp = c.longPct ?? 50;
  return (
    <span className="crowdcell" title={`${c.holders} traders · ${c.long} long, ${c.short} short`}>
      <span className="up mono">{lp.toFixed(0)}%</span>
      <span className="crowdbar"><i style={{ width: `${lp}%`, background: 'var(--up)' }} /><i style={{ width: `${100 - lp}%`, background: 'var(--down)' }} /></span>
      <span className="sub mono" style={{ margin: 0 }}>{c.long + c.short}</span>
    </span>
  );
}
