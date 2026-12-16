'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { withAgent } from './TradePanel';
import type { OpenOrder, SpotBalance } from './useHlUser';
import { useMarkets } from './useMarkets';
import { pct, price as fmtPrice } from '@/lib/format';
import type { AccountResponse, MarketRow } from '@/lib/types';

const hl = () => import('@/lib/hl/exchange');

/**
 * Positions (with Close), open orders (with Cancel and Cancel all) and spot
 * balances, for every market.
 */
export function TradeActivity({
  user,
  tab,
  account,
  orders,
  spot,
  currentId,
  onDone,
}: {
  user: string;
  tab: 'positions' | 'orders' | 'balances';
  account: AccountResponse | null;
  orders: OpenOrder[] | null;
  spot: SpotBalance[] | null;
  currentId: string;
  onDone(): void;
}) {
  const perps = useMarkets('perp', 30_000).data?.markets ?? [];
  const spots = useMarkets('spot', 30_000).data?.markets ?? [];
  const byWire = useMemo(() => {
    const m = new Map<string, MarketRow>();
    for (const r of [...perps, ...spots]) if (r.wire) m.set(r.wire, r);
    return m;
  }, [perps, spots]);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const run = async (id: string, fn: () => Promise<string>) => {
    setBusy(id);
    setMsg(null);
    try {
      setMsg({ ok: true, text: await fn() });
      onDone();
    } catch (e) {
      setMsg({ ok: false, text: String((e as Error).message ?? e) });
    } finally {
      setBusy(null);
    }
  };

  const cancel = (os: OpenOrder[]) =>
    run(os.length === 1 ? `c${os[0]!.oid}` : 'all', async () => {
      const x = await hl();
      const list = os.map((o) => ({ asset: byWire.get(o.coin)?.asset, oid: o.oid })).filter((c): c is { asset: number; oid: number } => c.asset !== undefined);
      if (!list.length) throw new Error('Could not match the order to a market.');
      await withAgent(user, (a) => x.cancelOrders(a, list));
      return list.length === 1 ? 'Order cancelled.' : `${list.length} orders cancelled.`;
    });

  const close = (coin: string, size: number) =>
    run(`p${coin}`, async () => {
      const m = byWire.get(coin);
      if (!m || m.asset === undefined || m.szDecimals === undefined || !m.price) throw new Error('No price for this market yet.');
      const x = await hl();
      const buy = size < 0;
      const p = x.roundPx(m.price * (buy ? 1.03 : 0.97), m.szDecimals, false);
      const st = await withAgent(user, (a) =>
        x.placeOrder(a, { asset: m.asset!, isBuy: buy, px: x.wire(p), sz: x.wire(Math.abs(size)), reduceOnly: true, tif: 'Ioc' }),
      );
      return st.filled ? `Closed ${st.filled.totalSz} ${coin} at ${fmtPrice(Number(st.filled.avgPx))}.` : 'Close order sent.';
    });

  const label = (coin: string) => byWire.get(coin)?.label ?? coin;
  const href = (coin: string) => {
    const m = byWire.get(coin);
    return !m ? '#' : m.kind === 'perp' ? `/m?c=${encodeURIComponent(m.id)}` : `/m?spot=${m.id}`;
  };

  return (
    <div>
      {msg && <p className={msg.ok ? 'up' : 'error'} style={{ margin: '0 0 8px', fontSize: 13 }}>{msg.text}</p>}

      {tab === 'positions' &&
        (!account ? (
          <div className="skel" style={{ height: 60 }} />
        ) : account.positions.length === 0 ? (
          <p className="note">No open positions.</p>
        ) : (
          <div className="table">
            <div className="tr th tr6"><span>Market</span><span>Size</span><span>Entry</span><span>Liq.</span><span>P&amp;L</span><span /></div>
            {account.positions.map((p) => (
              <div className={`tr tr6 ${p.coin === currentId ? 'hl' : ''}`} key={p.coin}>
                <Link className="name" href={href(p.coin)}>{p.coin} <span className={`side ${p.size >= 0 ? 'long' : 'short'}`}>{p.size >= 0 ? 'Long' : 'Short'} {p.leverage}x</span></Link>
                <span className="mono">{Math.abs(p.size)}</span>
                <span className="mono">{fmtPrice(p.entryPx)}</span>
                <span className="mono">{fmtPrice(p.liqPx)}</span>
                <span className={`mono ${p.pnl >= 0 ? 'up' : 'down'}`}>{p.pnl >= 0 ? '+' : '−'}${Math.abs(p.pnl).toFixed(2)} ({pct(p.roe)})</span>
                <span style={{ textAlign: 'right' }}>
                  <button className="btn secondary small" disabled={!!busy} onClick={() => close(p.coin, p.size)}>{busy === `p${p.coin}` ? <span className="spinner" /> : 'Close'}</button>
                </span>
              </div>
            ))}
          </div>
        ))}

      {tab === 'orders' &&
        (!orders ? (
          <div className="skel" style={{ height: 60 }} />
        ) : orders.length === 0 ? (
          <p className="note">No open orders.</p>
        ) : (
          <div className="table">
            <div className="tr th tr6">
              <span>Market</span><span>Side</span><span>Price</span><span>Size</span><span>Type</span>
              <span style={{ textAlign: 'right' }}>
                {orders.length > 1 && <button className="linkbtn" style={{ padding: 0 }} disabled={!!busy} onClick={() => cancel(orders)}>Cancel all</button>}
              </span>
            </div>
            {orders.map((o) => (
              <div className="tr tr6" key={o.oid}>
                <Link className="name" href={href(o.coin)}>{label(o.coin)}</Link>
                <span className={o.side === 'B' ? 'up' : 'down'}>{o.side === 'B' ? 'Buy' : 'Sell'}{o.reduceOnly ? ' · reduce' : ''}</span>
                <span className="mono">{fmtPrice(Number(o.isTrigger && o.triggerPx ? o.triggerPx : o.limitPx))}</span>
                <span className="mono">{o.sz}{o.sz !== o.origSz ? ` / ${o.origSz}` : ''}</span>
                <span className="sub" style={{ margin: 0 }}>{o.orderType}</span>
                <span style={{ textAlign: 'right' }}>
                  <button className="btn secondary small" disabled={!!busy} onClick={() => cancel([o])}>{busy === `c${o.oid}` ? <span className="spinner" /> : 'Cancel'}</button>
                </span>
              </div>
            ))}
          </div>
        ))}

      {tab === 'balances' &&
        (!spot ? (
          <div className="skel" style={{ height: 60 }} />
        ) : spot.filter((b) => Number(b.total) > 0).length === 0 ? (
          <p className="note">No spot balances on Hyperliquid.</p>
        ) : (
          <div className="table">
            <div className="tr th"><span>Coin</span><span>Total</span><span>In orders</span><span>Available</span></div>
            {spot.filter((b) => Number(b.total) > 0).map((b) => (
              <div className="tr" key={b.coin}>
                <span className="name">{b.coin}</span>
                <span className="mono">{Number(b.total).toLocaleString('en-US', { maximumFractionDigits: 6 })}</span>
                <span className="mono">{Number(b.hold) > 0 ? Number(b.hold).toLocaleString('en-US', { maximumFractionDigits: 6 }) : '—'}</span>
                <span className="mono">{(Number(b.total) - Number(b.hold)).toLocaleString('en-US', { maximumFractionDigits: 6 })}</span>
              </div>
            ))}
          </div>
        ))}
    </div>
  );
}
