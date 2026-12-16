'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { HlFunds } from './HlFunds';
import { Lock } from './icons';
import type { AssetData, SpotBalance } from './useHlUser';
import { useWallet } from './WalletProvider';
import { price as fmtPrice } from '@/lib/format';
import type { AccountResponse, Kind, MarketResponse } from '@/lib/types';

// viem and the signer load only when trading is used.
const hl = () => import('@/lib/hl/exchange');
const agents = () => import('@/lib/hl/agent');

/** Max price move a market order accepts before it is cancelled (IOC). */
const SLIPPAGE = 0.03;
const MIN_NOTIONAL = 10;

export type Result = { ok: boolean; text: string } | null;

/** A trader's call the user chose to copy: side and their entry, nothing else. */
export interface CopyCall {
  key: number;
  direction: 'long' | 'short';
  trader: string;
  entry: number | null;
  /** Take-profit and stop-loss written in the trader's post, if any. */
  tp?: number | null;
  sl?: number | null;
}

/** Run [fn] with this account's trading key, and say plainly when it has lapsed. */
export async function withAgent<T>(user: string, fn: (agent: import('viem/accounts').LocalAccount) => Promise<T>): Promise<T> {
  const a = await agents();
  const agent = a.agentFor(user);
  if (!agent) throw new Error('Enable trading first.');
  try {
    return await fn(agent);
  } catch (e) {
    const x = await hl();
    if (x.agentGone(e)) {
      a.forgetAgent(user);
      throw new Error('The trading key is no longer approved. Enable trading again.');
    }
    throw e;
  }
}

/**
 * The order ticket, kept to what a trade needs: side, Market or Limit, the
 * USDC margin to put up and the leverage on perps (the position is margin ×
 * leverage), or the USDC amount on spot. Closing is the Close button on the
 * position, so there is no reduce-only here.
 */
export function TradePanel({
  d,
  kind,
  account,
  asset,
  spot,
  copy = null,
  onClearCopy,
  onDone,
}: {
  d: MarketResponse;
  kind: Kind;
  account: AccountResponse | null;
  asset: AssetData | null;
  spot: SpotBalance[] | null;
  copy?: CopyCall | null;
  onClearCopy?: () => void;
  onDone(): void;
}) {
  const w = useWallet();
  const user = w.address;
  const [hasAgent, setHasAgent] = useState<boolean | null>(null);
  const [buy, setBuy] = useState(true);
  const [type, setType] = useState<'market' | 'limit'>('market');
  const [px, setPx] = useState('');
  const [amount, setAmount] = useState('');
  const [lev, setLev] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result>(null);
  const [tp, setTp] = useState('');
  const [sl, setSl] = useState('');
  const [funds, setFunds] = useState<'deposit' | 'withdraw' | null>(null);

  const spotMarket = kind === 'spot';
  const { asset: assetId, szDecimals } = d.trade;
  const mark = d.price ?? 0;
  const base = d.coin;
  const quote = spotMarket ? (d.label.split('/')[1] ?? 'USDC') : 'USDC';

  useEffect(() => {
    if (!user) return setHasAgent(null);
    agents().then((a) => setHasAgent(!!a.agentFor(user)));
  }, [user]);
  useEffect(() => {
    if (asset) setLev((l) => l ?? asset.leverage.value);
  }, [asset]);
  // Copying a call sets the side and a market order; margin and leverage stay the user's.
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!copy) return;
    setBuy(copy.direction === 'long');
    setType('market');
    setTp(copy.tp ? String(copy.tp) : '');
    setSl(copy.sl ? String(copy.sl) : '');
    setResult(null);
    ref.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    ref.current?.querySelector<HTMLInputElement>('.tfield input')?.focus({ preventScroll: true });
  }, [copy]);

  useEffect(() => {
    setTp('');
    setSl('');
    setPx('');
    setAmount('');
    setResult(null);
    setLev(null);
  }, [d.id, kind]);

  const limitPx = Number(px);
  const execPx = type === 'limit' && limitPx > 0 ? limitPx : mark;
  const usdc = Number(amount) > 0 ? Number(amount) : 0;
  const leverage = spotMarket ? 1 : (lev ?? asset?.leverage.value ?? 1);
  const maxLev = d.maxLeverage ?? 1;
  const notional = usdc * leverage;
  const coinSize = execPx > 0 ? notional / execPx : 0;

  // USDC that can go into this order: free margin on perps, the quote balance
  // (buying) or the coin's value (selling) on spot.
  const free = (c: string) => {
    const b = spot?.find((x) => x.coin === c);
    return b ? Math.max(0, Number(b.total) - Number(b.hold)) : 0;
  };
  const available = useMemo(() => {
    if (!spotMarket) {
      const v = Number(asset?.availableToTrade?.[buy ? 0 : 1]);
      return Number.isFinite(v) ? v : (account?.withdrawable ?? null);
    }
    if (!spot) return null;
    return buy ? free(quote) : free(base) * execPx;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spotMarket, asset, account, buy, spot, execPx, quote, base]);

  const position = !spotMarket ? account?.positions.find((p) => p.coin === d.id) : undefined;
  const money = (v: number) => `${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${quote}`;

  const setFraction = (f: number) => {
    if (available === null) return;
    setAmount((Math.floor(available * f * 100) / 100).toFixed(2));
  };

  // Hyperliquid's base fees (tier 0): perps 0.045% taker / 0.015% maker, spot 0.07% / 0.04%.
  const feeRate = spotMarket ? (type === 'market' ? 0.0007 : 0.0004) : type === 'market' ? 0.00045 : 0.00015;
  // Liquidation if this order's margin were all that backs it (isolated). On
  // cross margin the rest of the account also backs it, so it is further away.
  // Maintenance margin is half the initial margin at max leverage.
  const liqEst = (() => {
    if (spotMarket || !(usdc > 0) || !(execPx > 0) || !(leverage > 0)) return null;
    const mm = 1 / (2 * maxLev);
    const move = 1 / leverage - mm;
    if (move <= 0) return null;
    // Equity (margin + P&L) falls to maintenance: E/L + (P − E) = mm·P for a long.
    return buy ? (execPx * (1 - 1 / leverage)) / (1 - mm) : (execPx * (1 + 1 / leverage)) / (1 + mm);
  })();
  const tpPx = Number(tp) > 0 ? Number(tp) : 0;
  const slPx = Number(sl) > 0 ? Number(sl) : 0;
  const showExits = !spotMarket && (!!copy || tp !== '' || sl !== '');
  const problem = (() => {
    if (!(execPx > 0)) return 'No price yet.';
    if (type === 'limit' && !(limitPx > 0)) return 'Enter a limit price.';
    if (!(usdc > 0)) return null;
    if (notional < MIN_NOTIONAL) return spotMarket ? `Orders start at ${MIN_NOTIONAL} ${quote}.` : `Margin × leverage must be at least ${MIN_NOTIONAL} USDC.`;
    if (!spotMarket && tpPx > 0 && (buy ? tpPx <= execPx : tpPx >= execPx)) return `Take profit must be ${buy ? 'above' : 'below'} the entry.`;
    if (!spotMarket && slPx > 0 && (buy ? slPx >= execPx : slPx <= execPx)) return `Stop loss must be ${buy ? 'below' : 'above'} the entry.`;
    if (available !== null && usdc > available * 1.0001) return spotMarket && !buy ? `Not enough ${base}.` : `Not enough ${quote}.`;
    return null;
  })();
  const canSubmit = !!user && hasAgent && usdc > 0 && !problem && !busy;

  const submit = async () => {
    if (!user) return;
    setBusy(true);
    setResult(null);
    try {
      const x = await hl();
      // Selling everything on spot: use the exact balance, not a USDC round trip.
      const all = spotMarket && !buy && available !== null && usdc >= available * 0.999;
      const sz = x.roundSz(all ? free(base) : coinSize, szDecimals);
      if (!(sz > 0)) throw new Error(`Below the smallest size (${10 ** -szDecimals} ${base}).`);
      const rawPx = type === 'limit' ? limitPx : mark * (buy ? 1 + SLIPPAGE : 1 - SLIPPAGE);
      const p = x.roundPx(rawPx, szDecimals, spotMarket);
      const st = await withAgent(user, async (agent) => {
        if (!spotMarket && asset && leverage !== asset.leverage.value) {
          await x.updateLeverage(agent, assetId, leverage, asset.leverage.type === 'cross');
        }
        const order = {
          asset: assetId,
          isBuy: buy,
          px: x.wire(p),
          sz: x.wire(sz),
          reduceOnly: false,
          tif: (type === 'market' ? 'Ioc' : 'Gtc') as 'Ioc' | 'Gtc',
        };
        return !spotMarket && (tpPx > 0 || slPx > 0)
          ? x.placeOrderWithTpsl(agent, order, { tp: tpPx || undefined, sl: slPx || undefined }, szDecimals)
          : x.placeOrder(agent, order);
      });
      setResult(
        st.filled
          ? { ok: true, text: `Filled ${st.filled.totalSz} ${base} at ${fmtPrice(Number(st.filled.avgPx))}` }
          : st.resting
            ? { ok: true, text: `Order placed: ${x.wire(sz)} ${base} at ${fmtPrice(p)}` }
            : { ok: true, text: 'Order sent.' },
      );
      setAmount('');
      setTp('');
      setSl('');
      onClearCopy?.();
      onDone();
    } catch (e) {
      setResult({ ok: false, text: String((e as Error).message ?? e) });
    } finally {
      setBusy(false);
    }
  };

  const sideLabel = spotMarket ? (buy ? 'Buy' : 'Sell') : buy ? 'Long' : 'Short';

  return (
    <section className="card ticket" ref={ref}>
      {copy && (
        <div className={`copybar ${copy.direction}`}>
          <span>
            Copying <b>{copy.trader}</b>: {copy.direction}
            {copy.entry ? ` from ${fmtPrice(copy.entry)}` : ''}
            {copy.entry && mark ? <span className="sub" style={{ margin: 0 }}> · now {fmtPrice(mark)} ({(((mark - copy.entry) / copy.entry) * 100).toFixed(1)}%)</span> : null}
          </span>
          <button className="linkbtn" style={{ padding: 0 }} onClick={onClearCopy} aria-label="Stop copying">✕</button>
        </div>
      )}
      <div className="ticket-sides" role="tablist">
        <button role="tab" aria-selected={buy} className={`buy ${buy ? 'on' : ''}`} onClick={() => (setBuy(true), copy && copy.direction !== 'long' && onClearCopy?.())}>{spotMarket ? 'Buy' : 'Long'}</button>
        <button role="tab" aria-selected={!buy} className={`sell ${!buy ? 'on' : ''}`} onClick={() => (setBuy(false), copy && copy.direction !== 'short' && onClearCopy?.())}>{spotMarket ? 'Sell' : 'Short'}</button>
      </div>

      <div className="rangetabs ticket-type">
        <button className={type === 'market' ? 'on' : ''} onClick={() => setType('market')}>Market</button>
        <button className={type === 'limit' ? 'on' : ''} onClick={() => (setType('limit'), !px && mark && setPx(String(mark)))}>Limit</button>
      </div>

      {type === 'limit' && (
        <label className="tfield">
          <span>Price</span>
          <input className="input mono" inputMode="decimal" value={px} onChange={(e) => setPx(e.target.value.replace(',', '.'))} />
          <button className="tunit" onClick={() => mark && setPx(String(mark))}>Mid</button>
        </label>
      )}

      <label className="tfield">
        <span>{spotMarket ? 'Amount' : 'Margin'}</span>
        <input className={`input mono ${problem && usdc > 0 ? 'bad' : ''}`} inputMode="decimal" placeholder="0.00" value={amount} onChange={(e) => setAmount(e.target.value.replace(',', '.'))} />
        <span className="tunit static">{quote}</span>
      </label>
      <div className="fracs">
        {[0.25, 0.5, 0.75, 1].map((f) => (
          <button key={f} disabled={available === null} onClick={() => setFraction(f)}>{f === 1 ? 'Max' : `${f * 100}%`}</button>
        ))}
      </div>

      {!spotMarket && (
        <div className="levrow">
          <span>Leverage</span>
          <input type="range" min={1} max={maxLev} step={1} value={leverage} onChange={(e) => setLev(Number(e.target.value))} />
          <b className="mono">{leverage}x</b>
        </div>
      )}
      {!spotMarket && maxLev > 1 && (
        <div className="levmarks">
          {[...new Set([1, Math.round(maxLev / 4), Math.round(maxLev / 2), Math.round((maxLev * 3) / 4), maxLev])].filter((v) => v >= 1).map((v) => (
            <button key={v} onClick={() => setLev(v)}>{v}x</button>
          ))}
        </div>
      )}

      {showExits && (
        <div className="exits">
          <label className="tfield">
            <span>Take profit</span>
            <input className="input mono" inputMode="decimal" placeholder="optional" value={tp} onChange={(e) => setTp(e.target.value.replace(',', '.'))} />
            {tpPx > 0 && execPx > 0 ? <span className="tunit static up">{pctMove(tpPx, execPx, leverage)}</span> : null}
          </label>
          <label className="tfield">
            <span>Stop loss</span>
            <input className="input mono" inputMode="decimal" placeholder="optional" value={sl} onChange={(e) => setSl(e.target.value.replace(',', '.'))} />
            {slPx > 0 && execPx > 0 ? <span className="tunit static down">{pctMove(slPx, execPx, leverage)}</span> : null}
          </label>
          {copy && (copy.tp || copy.sl) ? <p className="sub" style={{ margin: 0 }}>Filled in from {copy.trader}&apos;s post. Change or clear them as you like.</p> : null}
        </div>
      )}

      <div className="ticket-sum">
        <div className="kv"><span>Available{spotMarket ? '' : ' to trade'}</span><span>{available === null ? '—' : money(available)}</span></div>
        {!spotMarket && <div className="kv"><span>Order value</span><span>{notional > 0 ? money(notional) : '—'}</span></div>}
        {!spotMarket && <div className="kv"><span>Margin</span><span>{usdc > 0 ? `${money(usdc)} at ${leverage}x` : '—'}</span></div>}
        <div className="kv"><span>Size</span><span>{coinSize > 0 ? `${Number(coinSize.toFixed(Math.min(szDecimals, 6)))} ${base}` : '—'}</span></div>
        {!spotMarket && liqEst !== null && (
          <div className="kv"><span>Liquidation<span className="est">est.</span></span><span>{fmtPrice(liqEst)}</span></div>
        )}
        <div className="kv"><span>Fee<span className="est">{type === 'market' ? 'taker' : 'maker'}</span></span><span>{notional > 0 || (spotMarket && usdc > 0) ? `${(feeRate * (spotMarket ? usdc : notional)).toFixed(2)} ${quote}` : '—'}</span></div>
        {position && <div className="kv"><span>Open now</span><span className={position.size >= 0 ? 'up' : 'down'}>{position.size} {base}</span></div>}
      </div>

      {!spotMarket && user && (
        <div className="ticket-funds">
          <button className="btn secondary small" onClick={() => setFunds('deposit')}>Deposit</button>
          <button className="btn secondary small" disabled={!(account && account.withdrawable > 0)} onClick={() => setFunds('withdraw')}>Withdraw</button>
        </div>
      )}

      {problem && usdc > 0 && !(available === 0 && !spotMarket) && <p className="error" style={{ margin: 0 }}>{problem}</p>}
      {!spotMarket && user && available === 0 && <p className="sub" style={{ margin: 0 }}>No USDC on Hyperliquid yet. Deposit from Arbitrum to start.</p>}
      {result && <p className={result.ok ? 'up' : 'error'} style={{ margin: 0, fontSize: 13 }}>{result.text}</p>}

      {!user ? (
        <Link className="btn" href="/wallet">Connect a wallet to trade</Link>
      ) : !spotMarket && available !== null && available < 1 && !position ? (
        <button className="btn" onClick={() => setFunds('deposit')}>Deposit USDC to trade</button>
      ) : hasAgent === false ? (
        <EnableTrading user={user} onEnabled={() => setHasAgent(true)} />
      ) : (
        <button className={`btn ${buy ? 'btn-buy' : 'btn-sell'}`} disabled={!canSubmit} onClick={submit}>
          {busy ? <span className="spinner" /> : `${sideLabel} ${base}`}
        </button>
      )}
      {funds && user && <HlFunds user={user} mode={funds} withdrawable={account?.withdrawable ?? null} onClose={() => setFunds(null)} onDone={onDone} />}
    </section>
  );
}

/** "+12.4% · +124%": the price move and, at this leverage, the move on margin. */
function pctMove(target: number, entry: number, lev: number) {
  const m = ((target - entry) / entry) * 100;
  const f = (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`;
  return lev > 1 ? `${f(m)} · ${f(m * lev)}` : f(m);
}

/** Approve this browser's trading key once (it can trade, not withdraw). */
function EnableTrading({ user, onEnabled }: { user: string; onEnabled(): void }) {
  const w = useWallet();
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const local = w.source === 'local';
  const go = async () => {
    setBusy(true);
    setError(null);
    try {
      const a = await agents();
      if (local) {
        const secret = await w.reveal(pw);
        setPw('');
        if (secret === null) throw new Error('Wrong password.');
        await a.approveWithSecret(user, w.current!.wallet.kind, secret, w.current!.account.index);
      } else {
        const p = w.provider();
        if (!p) throw new Error('The wallet is not connected.');
        await a.approveWithProvider(user as `0x${string}`, p);
      }
      onEnabled();
    } catch (e) {
      const m = String((e as Error).message ?? e);
      setError(/rejected|denied/i.test(m) ? 'You declined in your wallet.' : /does not exist|must deposit/i.test(m) ? 'Deposit to Hyperliquid first; a new account cannot approve a key.' : m);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="enable">
      <p className="note" style={{ margin: 0 }}>
        <Lock size={14} /> One approval creates a trading key in this browser. It can place and cancel orders; it cannot withdraw or move funds.
      </p>
      {local && <input className={`input ${error ? 'bad' : ''}`} type="password" placeholder="Password" value={pw} onChange={(e) => (setPw(e.target.value), setError(null))} />}
      {error && <span className="error">{error}</span>}
      <button className="btn" disabled={busy || (local && !pw)} onClick={go}>{busy ? <span className="spinner" /> : 'Enable trading'}</button>
    </div>
  );
}
