'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Avatar } from '@/components/Avatar';
import { Back, Chevron } from '@/components/icons';
import { CallsChart } from '@/components/CallsChart';
import { MarketSwitcher } from '@/components/MarketSwitcher';
import { OrderBook } from '@/components/OrderBook';
import { TickerStrip } from '@/components/TickerStrip';
import { TradeActivity } from '@/components/TradeActivity';
import { TradePanel, type CopyCall } from '@/components/TradePanel';
import { useHlUser, type OpenOrder, type SpotBalance } from '@/components/useHlUser';
import { refreshAccount, useAccount } from '@/components/useAccount';
import { useWallet } from '@/components/WalletProvider';
import { ago, pct, price, usdCompact } from '@/lib/format';
import { exitsFromPost } from '@/lib/posts';
import type { AccountResponse, CallMarker, Kind, MarketResponse, Post, TraderView } from '@/lib/types';

const RANGES = ['1D', '1W', '1M', '3M'] as const;

/** True on a screen wide enough for the full-page workspace. */
function useWide(min = 1100) {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const q = window.matchMedia(`(min-width: ${min}px)`);
    const on = () => setWide(q.matches);
    on();
    q.addEventListener('change', on);
    return () => q.removeEventListener('change', on);
  }, [min]);
  return wide;
}

/**
 * One market, laid out like a full-page trading workspace:
 * a header bar with the market's figures, then chart | order book | side
 * panel (the ticket, the crowd and open calls),
 * an activity band across the bottom, and the busiest markets as a ticker.
 * Narrow screens get the phone layout: one column, no book.
 */
export function MarketView({ kind, id }: { kind: Kind; id: string }) {
  const wide = useWide();
  const [range, setRange] = useState<(typeof RANGES)[number]>('1W');
  const [data, setData] = useState<MarketResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<CallMarker[]>([]);
  const [switching, setSwitching] = useState(false);
  const [copy, setCopy] = useState<CopyCall | null>(null);
  // Wide layout: the chart takes the whole height of its column (as tall as
  // the order book beside it), down to the positions band.
  const chartBox = useRef<HTMLElement>(null);
  const [chartH, setChartH] = useState(440);
  useEffect(() => {
    const el = chartBox.current;
    if (!el || !wide) return;
    const fit = () => {
      const other = [...el.children].filter((c) => !c.classList.contains('chartwrap')).reduce((n, c) => n + (c as HTMLElement).offsetHeight, 0);
      const cs = getComputedStyle(el);
      const room = el.clientHeight - other - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) - 4;
      const h = Math.max(380, Math.min(900, Math.round(room)));
      setChartH((old) => (Math.abs(old - h) > 6 ? h : old));
    };
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    const book = el.parentElement?.querySelector('.ws-book');
    if (book) ro.observe(book);
    return () => ro.disconnect();
  }, [wide]);
  useEffect(() => setCopy(null), [id, kind]);

  useEffect(() => {
    let live = true;
    setPicked([]);
    const load = () =>
      fetch(`/api/market/${encodeURIComponent(id)}?range=${range}${kind === 'spot' ? '&kind=spot' : ''}`)
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
        .then((d: MarketResponse) => live && (setData(d), setError(null)))
        .catch(() => live && setError('Could not load this market.'));
    load();
    const t = setInterval(() => document.visibilityState === 'visible' && load(), 30_000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [id, kind, range]);

  const d = data?.id === id && data.kind === kind ? data : null;
  const account = useAccount();
  const { address } = useWallet();
  const hlUser = useHlUser(address, d ? d.trade.wire : null, kind);
  const traded = () => {
    hlUser.refresh();
    void refreshAccount(address);
    // Hyperliquid can take a moment to show a fill everywhere; read once more.
    setTimeout(() => (hlUser.refresh(), void refreshAccount(address)), 1500);
  };
  // Your perp position on this coin (spot holdings have no entry or liquidation).
  const mine = kind === 'perp' ? account?.positions.find((p) => p.coin === id) : undefined;
  const lines = mine
    ? [
        ...(mine.entryPx ? [{ price: mine.entryPx, title: `You ${mine.size >= 0 ? 'long' : 'short'}`, color: mine.size >= 0 ? '#3ddc97' : '#ff6b5e' }] : []),
        ...(mine.liqPx ? [{ price: mine.liqPx, title: 'Liq.', color: '#ffc24a' }] : []),
      ]
    : [];

  // Spot cannot go short, so only long calls can be copied there.
  const copyable = (direction: 'long' | 'short') => kind === 'perp' || direction === 'long';
  const startCopy = (direction: 'long' | 'short', traderId: number, entry: number | null, text?: string | null) => {
    if (!d || !copyable(direction)) return;
    // Exits are read against the trader's entry; perps only (spot has no reduce-only exits here).
    const exits = kind === 'perp' ? exitsFromPost(text, direction, entry) : { tp: null, sl: null };
    setCopy({ key: Date.now(), direction, trader: d.traders[traderId]?.name ?? 'trader', entry, ...exits });
  };
  const copyCall = (c: CallMarker) => startCopy(c.direction, c.traderId, c.price, c.messageId ? d?.posts?.[c.messageId]?.text : null);
  const ticket = d && (
    <TradePanel d={d} kind={kind} account={account} asset={hlUser.asset} spot={hlUser.spot} copy={copy} onClearCopy={() => setCopy(null)} onDone={traded} />
  );

  const title = kind === 'perp' ? `${id}-PERP` : (d?.label ?? '…');
  const change = d?.change24h ?? null;

  const header = (
    <div className="ws-head">
      <div className="ws-market">
        <button className="ws-pick" onClick={() => setSwitching((v) => !v)} aria-expanded={switching}>
          <Avatar srcs={d?.logos ?? []} name={d?.coin ?? id} size={wide ? 30 : 40} />
          <span className="name" style={{ fontSize: wide ? 17 : 19 }}>
            {title}
            {d?.maxLeverage ? <span className="badge">{d.maxLeverage}x</span> : null}
            {kind === 'spot' && <span className="badge">SPOT</span>}
          </span>
          <span className="ws-caret"><Chevron size={16} /></span>
        </button>
        {switching && <MarketSwitcher kind={kind} onClose={() => setSwitching(false)} />}
      </div>
      <div className="ws-figure">
        <b className="mono">{price(d?.price)}</b>
        <span className={`mono ${(change ?? 0) >= 0 ? 'up' : 'down'}`}>{pct(change)}</span>
      </div>
      {wide && d && (
        <div className="ws-stats">
          {kind === 'perp' && <Stat label="Oracle" value={price(d.stats.oraclePx)} />}
          <Stat label="24h volume" value={usdCompact(d.stats.volume)} />
          {kind === 'perp' && d.stats.openInterest !== null && d.price !== null && (
            <Stat label="Open interest" value={usdCompact(d.stats.openInterest * d.price)} />
          )}
          {kind === 'perp' && d.stats.funding !== null && (
            <Stat
              label="Funding / 1h"
              value={`${(d.stats.funding * 100).toFixed(4)}%`}
              cls={d.stats.funding >= 0 ? 'up' : 'down'}
            />
          )}
        </div>
      )}
    </div>
  );

  const chart = (
    <section className="ws-chart panel" ref={chartBox}>
      {error && <p className="note">{error}</p>}
      {d && d.candles.length > 1 ? (
        <CallsChart candles={d.candles} barSeconds={d.barSeconds} calls={d.calls} traders={d.traders} posts={d.posts} onCopy={copyCall} onPick={setPicked} lines={lines} height={wide ? chartH : 320} />
      ) : (
        !error && <div className="skel" style={{ height: wide ? chartH : 320, marginTop: 12 }} />
      )}
      <div className="ranges">
        {RANGES.map((r) => (
          <button key={r} className={`chip ${range === r ? 'on' : ''}`} onClick={() => setRange(r)}>{r}</button>
        ))}
      </div>
      {picked.length > 0 && d && (
        <div className="pick">{picked.map((c) => <CallRow key={c.id} c={c} t={d.traders[c.traderId]} post={c.messageId ? d.posts?.[c.messageId] : undefined} onCopy={copyable(c.direction) && (c.type === 'open' || c.type === 'increase') ? () => copyCall(c) : undefined} />)}</div>
      )}
    </section>
  );

  if (!wide) {
    return (
      <>
        <Link href="/" className="back"><Back size={18} /> Markets</Link>
        {header}
        {chart}
        {ticket}
        {d && <Activity d={d} account={account} kind={kind} orders={hlUser.orders} spot={hlUser.spot} onDone={traded} />}
        {d && <SidePanel d={d} onCopy={(o) => startCopy(o.direction, o.traderId, o.openPrice)} copyable={copyable} />}
      </>
    );
  }

  return (
    <div className="ws">
      {header}
      <div className="ws-grid">
        {chart}
        <section className="ws-book panel">
          <h2>Order book</h2>
          <OrderBook kind={kind} id={id} />
        </section>
        <aside className="ws-side">
          {d ? (
            <>
              {ticket}
              <SidePanel d={d} onCopy={(o) => copyable(o.direction) && startCopy(o.direction, o.traderId, o.openPrice)} copyable={copyable} />
            </>
          ) : (
            <div className="skel" style={{ height: 300 }} />
          )}
        </aside>
        <section className="ws-drawer panel">
          {d ? <Activity d={d} account={account} kind={kind} orders={hlUser.orders} spot={hlUser.spot} onDone={traded} /> : <div className="skel" style={{ height: 160 }} />}
        </section>
      </div>
      <TickerStrip current={kind === 'perp' ? id : ''} />
    </div>
  );
}

function Stat({ label, value, cls = '' }: { label: string; value: string; cls?: string }) {
  return (
    <div className="stat-inline">
      <span>{label}</span>
      <b className={`mono ${cls}`}>{value}</b>
    </div>
  );
}

// ── Side panel: crowd + open calls ────

function SidePanel({ d, onCopy, copyable }: { d: MarketResponse; onCopy(o: MarketResponse['open'][number]): void; copyable(dir: 'long' | 'short'): boolean }) {
  if (d.centaur === 'no_key') return <div className="card"><h2>Traders</h2><p className="note" style={{ margin: 0 }}>Trader calls appear once the Centaur key is set on the server.</p></div>;
  if (d.centaur === 'not_tracked') return <div className="card"><h2>Traders</h2><p className="note" style={{ margin: 0 }}>No tracked trader has called {d.coin} yet.</p></div>;
  if (d.centaur === 'error') return <div className="card"><h2>Traders</h2><p className="note" style={{ margin: 0 }}>Trader calls are unavailable right now.</p></div>;
  const c = d.crowd;
  return (
    <>
      {c && (
        <div className="card">
          <h2>Crowd</h2>
          <div className="split">
            <span className="up">{c.long} long</span>
            <span className="note">{c.holders} traders</span>
            <span className="down">{c.short} short</span>
          </div>
          {c.longPct !== null && (
            <div className="crowdbar big">
              <i style={{ width: `${c.longPct}%`, background: 'var(--up)' }} />
              <i style={{ width: `${100 - c.longPct}%`, background: 'var(--down)' }} />
            </div>
          )}
        </div>
      )}
      <div className="card">
        <h2>Open calls</h2>
        {d.open.length === 0 && <p className="note" style={{ margin: 0 }}>No open calls on {d.coin}.</p>}
        {d.open.slice(0, 20).map((o) => {
          const t = d.traders[o.traderId];
          return (
            <div className="call" key={o.id}>
              <Avatar srcs={[t?.avatarUrl]} name={t?.name ?? '?'} size={32} />
              <div className="grow">
                <TraderName t={t} />
                <div className="sub">
                  Entry {price(o.openPrice)} · {ago(o.openAt)}
                  {t?.winRate30d != null && ` · ${t.winRate30d.toFixed(0)}% win (30d, ${t.positions30d})`}
                </div>
              </div>
              <div className="right">
                <span className={`side ${o.direction}`}>{o.direction === 'long' ? 'Long' : 'Short'}</span>
                <div className={`sub ${(o.returnPct ?? 0) >= 0 ? 'up' : 'down'}`}>{pct(o.returnPct)}</div>
                {copyable(o.direction) && <button className="copybtn" onClick={() => onCopy(o)}>Copy</button>}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}

// ── Activity band: calls in range, and your own positions ───────────────────

type ActTab = 'positions' | 'orders' | 'balances' | 'calls';

function Activity({
  d,
  account,
  kind,
  orders,
  spot,
  onDone,
}: {
  d: MarketResponse;
  account: AccountResponse | null;
  kind: Kind;
  orders: OpenOrder[] | null;
  spot: SpotBalance[] | null;
  onDone(): void;
}) {
  const { address } = useWallet();
  const [tab, setTab] = useState<ActTab>(address ? (kind === 'spot' ? 'balances' : 'positions') : 'calls');
  const tabBtn = (t: ActTab, label: string, count?: number | null) => (
    <button role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>
      {label} {count != null && <span className="count">{count}</span>}
    </button>
  );
  const recent = [...d.calls].sort((a, b) => b.time - a.time).slice(0, 40);
  return (
    <div className="activity">
      <div className="tabs" role="tablist">
        {tabBtn('positions', 'Positions', account?.positions.length)}
        {tabBtn('orders', 'Open orders', orders?.length)}
        {tabBtn('balances', 'Spot balances')}
        {tabBtn('calls', 'Trader calls', d.calls.length)}
        {d.coverage && tab === 'calls' && (
          <span className="sub tabs-note">
            {new Date(d.coverage.start).toLocaleDateString()} – {new Date(d.coverage.end).toLocaleDateString()}
          </span>
        )}
      </div>
      {tab !== 'calls' ? (
        !address ? (
          <p className="note">
            <Link href="/wallet" style={{ textDecoration: 'underline' }}>Connect a wallet</Link> to see positions, orders and balances.
          </p>
        ) : (
          <TradeActivity user={address} tab={tab} account={account} orders={orders} spot={spot} currentId={d.id} onDone={onDone} />
        )
      ) : d.centaur !== 'ok' ? (
          <p className="note">No trader calls to show.</p>
        ) : recent.length === 0 ? (
          <p className="note">No calls in this range.</p>
        ) : (
          <div className="table">
            <div className="tr th"><span>Trader</span><span>Action</span><span>Price</span><span>When</span></div>
            {recent.map((c) => {
              const t = d.traders[c.traderId];
              return (
                <div className="tr" key={c.id}>
                  <span className="name"><Avatar srcs={[t?.avatarUrl]} name={t?.name ?? '?'} size={22} /><TraderName t={t} /></span>
                  <span>
                    <span className={`side ${c.direction}`}>{VERB[c.type]} {c.direction}</span>
                    {c.inferred && <span className="tag">inferred</span>}
                    {c.retrospective && <span className="tag">posted later</span>}
                  </span>
                  <span className="mono">{price(c.price)}</span>
                  <span className="sub" style={{ margin: 0 }}>{ago(new Date(c.time * 1000).toISOString())}</span>
                </div>
              );
            })}
          </div>
        )}
    </div>
  );
}

function TraderName({ t }: { t: TraderView | undefined }) {
  const label = t?.name ?? 'Unknown trader';
  const handle = t?.handle ? ` @${t.handle.replace(/^@/, '')}` : '';
  return t?.profileUrl ? (
    <a className="name" href={t.profileUrl} target="_blank" rel="noreferrer">
      {label}
      <span className="sub" style={{ margin: 0 }}>{handle}</span>
    </a>
  ) : (
    <span className="name">{label}</span>
  );
}

const VERB: Record<CallMarker['type'], string> = {
  open: 'Opened',
  increase: 'Added',
  decrease: 'Trimmed',
  close: 'Closed',
};

function CallRow({ c, t, post, onCopy }: { c: CallMarker; t: TraderView | undefined; post?: Post; onCopy?: () => void }) {
  return (
    <div className="call" style={{ alignItems: 'flex-start' }}>
      <Avatar srcs={[t?.avatarUrl]} name={t?.name ?? '?'} size={28} />
      <div className="grow">
        <TraderName t={t} />
        <div className="sub">
          {VERB[c.type]} {c.direction} at {price(c.price)} · {ago(new Date(c.time * 1000).toISOString())}
          {c.inferred && <span className="tag">inferred</span>}
          {c.retrospective && <span className="tag">posted later</span>}
        </div>
        {post?.text && <p className="postcard-text" style={{ margin: '6px 0 0' }}>{post.text}</p>}
        {(post?.url || onCopy) && (
          <div className="postcard-actions">
            {post?.url && <a className="btn secondary small" href={post.url} target="_blank" rel="noreferrer noopener">Open post ↗</a>}
            {onCopy && <button className="btn small" onClick={onCopy}>Copy {c.direction}</button>}
          </div>
        )}
      </div>
      <span className={`side ${c.direction}`}>{c.direction === 'long' ? 'Long' : 'Short'}</span>
    </div>
  );
}
