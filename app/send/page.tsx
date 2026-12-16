'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { amountFmt, TokenMark, usd } from '@/components/assetBits';
import { Identicon } from '@/components/Identicon';
import { Back, Check, Chevron, Close, External, Paste } from '@/components/icons';
import { useBalances } from '@/components/useBalances';
import { short, useWallet } from '@/components/WalletProvider';
import { chainById, type Holding } from '@/lib/chains';
import { record, recentRecipients } from '@/lib/wallet/history';
import { recipientError } from '@/lib/wallet/recipient';
import type { Quote } from '@/lib/wallet/send';

// viem (~100 kB) loads only when a send is being prepared.
const sendLib = () => import('@/lib/wallet/send');

type Step = 'form' | 'review' | 'sent';

/** Trim a decimal string to [d] places without rounding up. */
const clip = (v: number, d: number) => {
  if (!(v > 0)) return '';
  const s = v.toFixed(Math.min(d, 18));
  return s.includes('.') ? s.replace(/0+$/, '').replace(/\.$/, '') : s;
};

function Send() {
  const q = useSearchParams();
  const w = useWallet();
  const { data: bal, refresh } = useBalances(w.address);
  const [step, setStep] = useState<Step>('form');
  const [assetKey, setAssetKey] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [to, setTo] = useState('');
  const [toFocus, setToFocus] = useState(false);
  const [amount, setAmount] = useState('');
  const [inUsd, setInUsd] = useState(false);
  const [quoteData, setQuote] = useState<Quote | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [hash, setHash] = useState<string | null>(null);

  const holdings = useMemo(
    // Every coin and token on every network, held ones first: the form is
    // always there, and an empty one says so at the amount instead of hiding.
    () =>
      (bal?.holdings ?? [])
        .filter((h) => !h.error)
        .sort((a, b) => Number(Number(b.amount) > 0) - Number(Number(a.amount) > 0) || (b.usd ?? 0) - (a.usd ?? 0)),
    [bal],
  );
  const keyOf = (h: Holding) => `${h.chain}:${(h.contract ?? 'native').toLowerCase()}`;
  const asset = holdings.find((h) => keyOf(h) === assetKey) ?? null;

  // Start on the asset in the link (from an asset page), else the largest one.
  useEffect(() => {
    if (!holdings.length || assetKey) return;
    const c = q.get('chain');
    const t = (q.get('t') ?? '').toLowerCase();
    const hit = c && t ? holdings.find((h) => keyOf(h) === `${c}:${t}`) : undefined;
    setAssetKey(keyOf(hit ?? holdings[0]!));
  }, [holdings, assetKey, q]);

  const chain = asset ? chainById(asset.chain) : undefined;
  const native = chain?.tokens[0];
  const unitUsd = asset && asset.usd !== null && Number(asset.amount) > 0 ? asset.usd / Number(asset.amount) : null;
  const typed = Number(amount);
  // The amount in the coin, whichever way it was typed.
  const coinAmount = !asset || !amount ? '' : inUsd ? (unitUsd ? clip(typed / unitUsd, asset.decimals) : '') : amount;
  const amt = Number(coinAmount);
  const toError = recipientError(to, w.address);
  const amountError = !amount
    ? null
    : !/^\d*\.?\d*$/.test(amount) || !(typed > 0)
      ? 'Enter an amount above zero.'
      : asset && amt > Number(asset.amount)
        ? Number(asset.amount) > 0
          ? `More than the ${amountFmt(asset.amount)} ${asset.symbol} here.`
          : `No ${asset.symbol} on ${chainById(asset.chain)?.name ?? asset.chain} yet.`
        : asset && !inUsd && (amount.split('.')[1]?.length ?? 0) > asset.decimals
          ? `${asset.symbol} has ${asset.decimals} decimals.`
          : null;
  const ready = !!asset && !!to && !toError && !!coinAmount && !amountError;

  // Live network fee once the form is complete (debounced).
  useEffect(() => {
    setQuote(null);
    setError(null);
    if (!ready || !asset || !chain || step !== 'form') return;
    let live = true;
    setQuoting(true);
    const t = setTimeout(async () => {
      try {
        const lib = await sendLib();
        const qd = await lib.quote(chain, asset, w.address!, to.trim(), coinAmount);
        if (live) setQuote(qd);
      } catch (e) {
        if (live) setError((await sendLib()).sendError(e));
      } finally {
        if (live) setQuoting(false);
      }
    }, 450);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [ready, asset, chain, to, coinAmount, step, w.address]);

  const nativeHolding = bal?.holdings.find((h) => h.chain === asset?.chain && !h.contract);
  const feeShort =
    !!quoteData && !!nativeHolding && Number(quoteData.fee) + (asset && !asset.contract ? amt : 0) > Number(nativeHolding.amount);

  const ownAccounts = w.wallets.flatMap((x) => x.accounts.map((a) => ({ name: a.name, address: a.address }))).filter((a) => a.address.toLowerCase() !== w.address?.toLowerCase());
  const recents = w.address ? recentRecipients(w.address) : [];
  const nameFor = (addr: string) => ownAccounts.find((a) => a.address.toLowerCase() === addr.toLowerCase())?.name ?? null;

  if (!w.ready) return <div className="skel" style={{ height: 300 }} />;
  if (!w.address) {
    return (
      <div className="stack sendpage">
        <h1 className="page-title">Send</h1>
        <p className="note">Connect a wallet to send.</p>
        <Link href="/wallet" className="btn">Connect</Link>
      </div>
    );
  }

  const setFraction = async (f: number) => {
    if (!asset || !chain) return;
    setInUsd(false);
    let max = asset.amount;
    if (!asset.contract) max = await (await sendLib()).maxNative(chain, w.address!, asset.amount).catch(() => asset.amount);
    setAmount(f === 1 ? max : clip(Number(max) * f, asset.decimals));
  };

  const confirm = async () => {
    if (!asset || !chain || !quoteData) return;
    setBusy(true);
    setError(null);
    try {
      const lib = await sendLib();
      let h: string;
      if (w.source === 'local') {
        const secret = await w.reveal(pw);
        setPw('');
        if (secret === null) {
          setError('Wrong password.');
          return;
        }
        h = await lib.sendWithSecret(chain, asset, to.trim(), quoteData, w.current!.wallet.kind, secret, w.current!.account.index);
      } else {
        const p = w.provider();
        if (!p) throw new Error('The wallet is not connected.');
        h = await lib.sendWithProvider(chain, asset, to.trim(), quoteData, p, w.address!);
      }
      record({ hash: h, chain: asset.chain, symbol: asset.symbol, contract: asset.contract, amount: coinAmount, from: w.address!, to: to.trim(), at: Date.now() });
      setHash(h);
      setStep('sent');
      setTimeout(refresh, 6000);
    } catch (e) {
      setError((await sendLib()).sendError(e));
    } finally {
      setBusy(false);
    }
  };

  // ── Sent ────────────────────────────────────────────────────────────────
  if (step === 'sent' && asset && chain && hash) {
    return (
      <div className="sendpage center" style={{ paddingTop: 40, gap: 14 }}>
        <span className="sent-mark"><Check size={34} /></span>
        <h1 className="page-title" style={{ margin: 0 }}>Sent</h1>
        <div className="mono" style={{ fontSize: 22 }}>{coinAmount} {asset.symbol}</div>
        <p className="note" style={{ margin: 0 }}>To {nameFor(to) ?? short(to.trim())} on {chain.name}. Balances update once the network confirms it.</p>
        <div className="actions" style={{ width: '100%' }}>
          <a className="btn secondary" href={`${chain.explorer}/tx/${hash}`} target="_blank" rel="noreferrer"><External size={18} /> Explorer</a>
          <Link className="btn" href="/wallet">Done</Link>
        </div>
      </div>
    );
  }

  // ── Review ──────────────────────────────────────────────────────────────
  if (step === 'review' && asset && chain && quoteData) {
    const feeUsd = native?.priceTicker && unitUsd !== null && !asset.contract ? Number(quoteData.fee) * unitUsd : null;
    return (
      <div className="stack sendpage">
        <button className="back" onClick={() => setStep('form')}><Back size={18} /> Edit</button>
        <h1 className="page-title">Review</h1>
        <div className="review-hero">
          <TokenMark h={asset} size={52} />
          <div className="mono review-amt">{coinAmount} <span className="unit">{asset.symbol}</span></div>
          {unitUsd !== null && <div className="sub" style={{ margin: 0 }}>{usd(amt * unitUsd)}</div>}
        </div>
        <div className="detail-card">
          <div className="kv"><span>From</span><span className="kv-who"><Identicon address={w.address} size={18} /> {w.current?.account.name ?? short(w.address)}</span></div>
          <div className="kv kv-top">
            <span>To</span>
            <span className="kv-to">
              {nameFor(to) && <b>{nameFor(to)}</b>}
              <span className="paper">{to.trim()}</span>
            </span>
          </div>
          <div className="kv"><span>Network</span><span>{chain.name}</span></div>
          <div className="kv"><span>Network fee (at most)</span><span>{amountFmt(quoteData.fee)} {native?.symbol}{feeUsd !== null ? ` · ${usd(feeUsd)}` : ''}</span></div>
          {!asset.contract && <div className="kv"><span>Total</span><span>{amountFmt(String(amt + Number(quoteData.fee)))} {asset.symbol}</span></div>}
        </div>
        {!nameFor(to) && !recents.some((r) => r.toLowerCase() === to.trim().toLowerCase()) && (
          <div className="warnbox">First time sending to this address. Check it character by character; a send cannot be undone.</div>
        )}
        {feeShort && <p className="error" style={{ margin: 0 }}>Not enough {native?.symbol} for the amount and the network fee.</p>}
        {w.source === 'local' ? (
          <input className={`input ${error === 'Wrong password.' ? 'bad' : ''}`} type="password" autoFocus placeholder="Password to confirm" autoComplete="current-password" value={pw} onChange={(e) => (setPw(e.target.value), setError(null))} />
        ) : null}
        {error && <p className="error" role="alert" style={{ margin: 0 }}>{error}</p>}
        <button className="btn" disabled={busy || feeShort || (w.source === 'local' && !pw)} onClick={confirm}>
          {busy ? <span className="spinner" /> : `Send ${coinAmount} ${asset.symbol}`}
        </button>
      </div>
    );
  }

  // ── Form ────────────────────────────────────────────────────────────────
  const suggestions = [
    ...ownAccounts.map((a) => ({ label: a.name, address: a.address, own: true })),
    ...recents.filter((r) => !nameFor(r)).map((r) => ({ label: 'Recent', address: r, own: false })),
  ].filter((s) => !to || s.address.toLowerCase().startsWith(to.trim().toLowerCase()));

  return (
    <div className="stack sendpage">
      <Link href="/wallet" className="back"><Back size={18} /> Wallet</Link>
      <h1 className="page-title">Send</h1>

      {!bal && <div className="skel" style={{ height: 72 }} />}
      {bal && holdings.length === 0 && <p className="note">Could not read any network right now. Try again in a moment.</p>}
      {asset && chain && (
        <button className="assetpick" onClick={() => setPicking(true)}>
          <TokenMark h={asset} size={42} />
          <div className="grow">
            <div className="aname">{asset.symbol} <span className="sub" style={{ margin: 0 }}>on {chain.name}</span></div>
            <div className="asub">{amountFmt(asset.amount)} available{asset.usd !== null ? ` · ${usd(asset.usd)}` : ''}</div>
          </div>
          <span className="sub" style={{ margin: 0 }}>Change</span>
          <Chevron size={16} />
        </button>
      )}

      {asset && (
        <>
          <div className="field">
            <label>To</label>
            <div className="tobox">
              <input
                className={`input paper ${to ? (toError ? 'bad' : 'ok') : ''}`}
                placeholder="0x… address"
                autoComplete="off"
                spellCheck={false}
                value={to}
                onFocus={() => setToFocus(true)}
                onBlur={() => setTimeout(() => setToFocus(false), 150)}
                onChange={(e) => setTo(e.target.value.trim())}
              />
              {to ? (
                <button className="inbtn" onClick={() => setTo('')} aria-label="Clear"><Close size={16} /></button>
              ) : (
                <button className="inbtn" onClick={async () => setTo((await navigator.clipboard.readText().catch(() => '')).trim())} aria-label="Paste"><Paste size={16} /> Paste</button>
              )}
            </div>
            {toError && <span className="error">{toError}</span>}
            {to && !toError && nameFor(to) && <span className="up" style={{ fontSize: 13 }}>Your account · {nameFor(to)}</span>}
            {toFocus && suggestions.length > 0 && !(to && !toError) && (
              <div className="suggest">
                {suggestions.slice(0, 6).map((s) => (
                  <button key={s.address} className="suggest-row" onMouseDown={(e) => e.preventDefault()} onClick={() => setTo(s.address)}>
                    <Identicon address={s.address} size={28} />
                    <div className="grow"><div className="aname">{s.label}</div><div className="asub paper">{short(s.address)}</div></div>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="field">
            <label style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>Amount</span>
              {unitUsd !== null && (
                <button className="unitswap" onClick={() => {
                  // Keep the same value when switching units.
                  if (amount && unitUsd) setAmount(inUsd ? clip(typed / unitUsd, asset.decimals) : (typed * unitUsd).toFixed(2));
                  setInUsd(!inUsd);
                }}>
                  in {inUsd ? 'USD' : asset.symbol} ⇄
                </button>
              )}
            </label>
            <div className="amountbox">
              {inUsd && <span className="prefix">$</span>}
              <input
                className={`input mono ${amountError ? 'bad' : ''}`}
                style={inUsd ? { paddingLeft: 30 } : undefined}
                inputMode="decimal"
                placeholder="0"
                value={amount}
                onChange={(e) => setAmount(e.target.value.replace(',', '.').trim())}
              />
              <span className="unit">{inUsd ? 'USD' : asset.symbol}</span>
            </div>
            <div className="fracs">
              {[0.25, 0.5, 0.75, 1].map((f) => (
                <button key={f} onClick={() => setFraction(f)}>{f === 1 ? 'Max' : `${f * 100}%`}</button>
              ))}
            </div>
            {amountError ? (
              <span className="error">{amountError}</span>
            ) : amount && unitUsd !== null ? (
              <span className="sub" style={{ margin: 0 }}>{inUsd ? `${amountFmt(coinAmount)} ${asset.symbol}` : `≈ ${usd(amt * unitUsd)}`}</span>
            ) : null}
          </div>

          <div className="feeline">
            <span>Network fee</span>
            <span>
              {quoting ? <span className="spinner" style={{ width: 12, height: 12 }} /> : quoteData ? `≤ ${amountFmt(quoteData.fee)} ${native?.symbol}` : '—'}
            </span>
          </div>
          {feeShort && <span className="error">Not enough {native?.symbol} on {chain?.name} for the network fee.</span>}
          {error && <p className="error" role="alert" style={{ margin: 0 }}>{error}</p>}
          <button className="btn" disabled={!ready || !quoteData || quoting || feeShort} onClick={() => setStep('review')}>Review</button>
        </>
      )}

      {picking &&
        createPortal(
        <div className="scrim" onClick={() => setPicking(false)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Choose an asset">
            <div className="sheet-head">
              <h2 className="page-title" style={{ fontSize: 22, margin: 0 }}>Send what</h2>
              <button className="iconbtn" onClick={() => setPicking(false)} aria-label="Close"><Close size={20} /></button>
            </div>
            {holdings.map((h) => (
              <button
                key={keyOf(h)}
                className={`arow ${keyOf(h) === assetKey ? 'on' : ''}`}
                onClick={() => {
                  setAssetKey(keyOf(h));
                  setAmount('');
                  setInUsd(false);
                  setPicking(false);
                }}
              >
                <TokenMark h={h} size={38} />
                <div className="grow"><div className="aname">{h.symbol}</div><div className="asub">{chainById(h.chain)?.name}</div></div>
                <div className="aright"><b>{amountFmt(h.amount)}</b><span>{h.usd === null ? '' : usd(h.usd)}</span></div>
              </button>
            ))}
          </div>
        </div>,
          document.body,
        )}
    </div>
  );
}

export default function SendPage() {
  return (
    <Suspense fallback={<div className="skel" style={{ height: 300, marginTop: 16 }} />}>
      <Send />
    </Suspense>
  );
}
