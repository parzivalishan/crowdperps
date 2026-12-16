'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Close, External } from './icons';
import { useBalances } from './useBalances';
import { useWallet } from './WalletProvider';
import { chainById } from '@/lib/chains';

const ARB_USDC = '0xaf88d065e77c8cC2239327C5EDb3A432268e5831';
const hl = () => import('@/lib/hl/exchange');

/**
 * Money in and out of Hyperliquid, the only way Hyperliquid supports it:
 * native USDC on Arbitrum sent to its bridge (credited to the sender in
 * about a minute; under 5 USDC is lost), and withdraw3 back to the same
 * address on Arbitrum (1 USDC fee, a few minutes). Withdrawing is signed by
 * the account's own key, never the trading key.
 */
export function HlFunds({
  user,
  mode: initial,
  withdrawable,
  onClose,
  onDone,
}: {
  user: string;
  mode: 'deposit' | 'withdraw';
  withdrawable: number | null;
  onClose(): void;
  onDone(): void;
}) {
  const w = useWallet();
  const { data: bal, refresh } = useBalances(user);
  const [mode, setMode] = useState(initial);
  const [amount, setAmount] = useState('');
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ text: string; link?: string } | null>(null);
  const [limits, setLimits] = useState<{ min: number; fee: number } | null>(null);
  const local = w.source === 'local';
  const arb = chainById('arbitrum')!;
  const arbUsdc = Number(bal?.holdings.find((h) => h.chain === 'arbitrum' && h.contract?.toLowerCase() === ARB_USDC.toLowerCase())?.amount ?? 0);
  const arbEth = Number(bal?.holdings.find((h) => h.chain === 'arbitrum' && !h.contract)?.amount ?? 0);
  const max = mode === 'deposit' ? arbUsdc : (withdrawable ?? 0);
  const v = Number(amount) > 0 ? Number(amount) : 0;

  useEffect(() => {
    hl().then((x) => setLimits(mode === 'deposit' ? { min: x.MIN_DEPOSIT, fee: 0 } : { min: x.MIN_WITHDRAW, fee: x.WITHDRAW_FEE }));
  }, [mode]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [onClose]);

  const problem = (() => {
    if (!(v > 0) || !limits) return null;
    if (v < limits.min) return mode === 'deposit' ? `At least ${limits.min} USDC. Less than that is not credited and is lost.` : `At least ${limits.min} USDC.`;
    if (v > max + 1e-9) return mode === 'deposit' ? 'More than the USDC on Arbitrum.' : 'More than you can withdraw.';
    if (mode === 'deposit' && arbEth <= 0) return 'You need a little ETH on Arbitrum for the network fee.';
    return null;
  })();

  const go = async () => {
    setBusy(true);
    setError(null);
    try {
      const x = await hl();
      if (mode === 'deposit') {
        const lib = await import('@/lib/wallet/send');
        const asset = { symbol: 'USDC', decimals: 6, contract: ARB_USDC };
        const amt = (Math.floor(v * 1e6) / 1e6).toString();
        const q = await lib.quote(arb, asset, user as `0x${string}`, x.BRIDGE, amt);
        let hash: string;
        if (local) {
          const secret = await w.reveal(pw);
          setPw('');
          if (secret === null) throw new Error('Wrong password.');
          hash = await lib.sendWithSecret(arb, asset, x.BRIDGE, q, w.current!.wallet.kind, secret, w.current!.account.index);
        } else {
          const p = w.provider();
          if (!p) throw new Error('The wallet is not connected.');
          hash = await lib.sendWithProvider(arb, asset, x.BRIDGE, q, p, user as `0x${string}`);
        }
        setDone({ text: `${amt} USDC sent to Hyperliquid. It is usually credited within a minute.`, link: `${arb.explorer}/tx/${hash}` });
      } else {
        const a = await import('@/lib/hl/agent');
        // Two decimals: what Hyperliquid's own app sends.
        const amt = x.wire(Math.floor(v * 100) / 100);
        if (local) {
          const secret = await w.reveal(pw);
          setPw('');
          if (secret === null) throw new Error('Wrong password.');
          await a.withdrawWithSecret(user, w.current!.wallet.kind, secret, w.current!.account.index, amt);
        } else {
          const p = w.provider();
          if (!p) throw new Error('The wallet is not connected.');
          await a.withdrawWithProvider(user as `0x${string}`, p, amt);
        }
        setDone({ text: `Withdrawal of ${amt} USDC accepted. ${(Number(amt) - (limits?.fee ?? 1)).toFixed(2)} USDC arrives on Arbitrum in a few minutes.` });
      }
      setAmount('');
      refresh();
      onDone();
      setTimeout(onDone, 4000);
    } catch (e) {
      const m = String((e as { shortMessage?: string }).shortMessage ?? (e as Error).message ?? e);
      setError(/rejected|denied/i.test(m) ? 'You declined in your wallet.' : /insufficient funds/i.test(m) ? 'Not enough ETH on Arbitrum for the network fee.' : m.length > 160 ? `${m.slice(0, 160)}…` : m);
    } finally {
      setBusy(false);
    }
  };

  return createPortal(
    <div className="scrim" onClick={onClose}>
      <div className="sheet" role="dialog" aria-label={mode === 'deposit' ? 'Deposit' : 'Withdraw'} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2 className="page-title" style={{ fontSize: 24, margin: 0 }}>{mode === 'deposit' ? 'Deposit to Hyperliquid' : 'Withdraw from Hyperliquid'}</h2>
          <button className="iconbtn" onClick={onClose} aria-label="Close"><Close size={20} /></button>
        </div>
        <div className="rangetabs ticket-type">
          <button className={mode === 'deposit' ? 'on' : ''} onClick={() => (setMode('deposit'), setDone(null), setError(null))}>Deposit</button>
          <button className={mode === 'withdraw' ? 'on' : ''} onClick={() => (setMode('withdraw'), setDone(null), setError(null))}>Withdraw</button>
        </div>

        {done ? (
          <div className="ticket">
            <p className="up" style={{ margin: 0 }}>{done.text}</p>
            {done.link && <a className="btn secondary" href={done.link} target="_blank" rel="noreferrer"><External size={18} /> View on Arbiscan</a>}
            <button className="btn" onClick={onClose}>Done</button>
          </div>
        ) : (
          <div className="ticket">
            <div className="ticket-sum">
              <div className="kv"><span>{mode === 'deposit' ? 'From' : 'To'}</span><span>USDC on Arbitrum (this account)</span></div>
              <div className="kv"><span>{mode === 'deposit' ? 'USDC on Arbitrum' : 'Withdrawable'}</span><span>{bal || mode === 'withdraw' ? `${max.toFixed(2)} USDC` : '—'}</span></div>
              {mode === 'deposit' && <div className="kv"><span>ETH for fees</span><span>{bal ? arbEth.toFixed(5) : '—'}</span></div>}
              {limits && <div className="kv"><span>{mode === 'deposit' ? 'Minimum' : 'Fee / minimum'}</span><span>{mode === 'deposit' ? `${limits.min} USDC` : `${limits.fee} USDC / ${limits.min} USDC`}</span></div>}
            </div>
            <label className="tfield">
              <span>Amount</span>
              <input className={`input mono ${problem ? 'bad' : ''}`} inputMode="decimal" placeholder="0.00" value={amount} onChange={(e) => (setAmount(e.target.value.replace(',', '.')), setError(null))} />
              <button className="tunit" onClick={() => setAmount((Math.floor(max * 100) / 100).toFixed(2))}>Max</button>
            </label>
            {mode === 'withdraw' && v > 0 && limits && <p className="sub" style={{ margin: 0 }}>You receive {Math.max(0, v - limits.fee).toFixed(2)} USDC on Arbitrum.</p>}
            {mode === 'deposit' && (
              <p className="note" style={{ margin: 0, fontSize: 13 }}>
                Have USDC on another network? Swap or bridge it to Arbitrum first. Only native USDC on Arbitrum is credited.
              </p>
            )}
            {local && <input className="input" type="password" placeholder="Password" value={pw} onChange={(e) => (setPw(e.target.value), setError(null))} />}
            {(problem || error) && <p className="error" style={{ margin: 0 }}>{problem ?? error}</p>}
            <button className="btn" disabled={busy || !(v > 0) || !!problem || (local && !pw)} onClick={go}>
              {busy ? <span className="spinner" /> : mode === 'deposit' ? `Deposit ${v > 0 ? `${v} ` : ''}USDC` : `Withdraw ${v > 0 ? `${v} ` : ''}USDC`}
            </button>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
