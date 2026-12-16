'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Check, Copy, Eye, Lock, Shield, Trash } from '@/components/icons';
import { useWallet } from '@/components/WalletProvider';
import * as vault from '@/lib/wallet/vault';

/**
 * Security: everything that touches a secret lives here, not in the wallet
 * view. Revealing a phrase or key, the password, auto-lock, and removing a
 * wallet from this browser.
 */
export default function SecurityPage() {
  const w = useWallet();
  if (!w.ready) return <div className="skel" style={{ height: 300, marginTop: 16 }} />;
  if (!w.wallets.length) {
    return (
      <div className="stack">
        <h1 className="page-title">Security</h1>
        <p className="note">No wallet is stored in this browser. A browser wallet or WalletConnect wallet keeps its own keys.</p>
        <Link href="/wallet" className="btn">Go to Wallet</Link>
      </div>
    );
  }
  return (
    <div className="stack security">
      <h1 className="page-title">Security</h1>
      <section className="card" style={{ marginTop: 0 }}>
        <h2>Recovery phrases and keys</h2>
        {w.wallets.map((x) => <Secret key={x.id} wallet={x} />)}
      </section>
      <ChangePassword />
      <AutoLock />
      <section className="card" style={{ marginTop: 0 }}>
        <h2>Remove a wallet</h2>
        {w.wallets.map((x) => <Remove key={x.id} wallet={x} />)}
      </section>
    </div>
  );
}

function Secret({ wallet }: { wallet: vault.WalletMeta }) {
  const w = useWallet();
  const [open, setOpen] = useState(false);
  const [pw, setPw] = useState('');
  const [secret, setSecret] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const label = wallet.kind === 'phrase' ? 'recovery phrase' : 'private key';

  // Hidden again after two minutes, and when the tab is hidden.
  useEffect(() => {
    if (!secret) return;
    const t = setTimeout(() => setSecret(null), 120_000);
    const onHide = () => document.visibilityState === 'hidden' && setSecret(null);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      clearTimeout(t);
      document.removeEventListener('visibilitychange', onHide);
    };
  }, [secret]);

  return (
    <div className="sec-row">
      <div className="sec-head">
        <div className="grow">
          <div className="name">{wallet.name}</div>
          <div className="sub">{wallet.accounts.length} account{wallet.accounts.length > 1 ? 's' : ''} · {wallet.kind === 'phrase' ? 'Recovery phrase' : 'Private key'}</div>
        </div>
        {!open && !secret && <button className="btn secondary small" onClick={() => setOpen(true)}><Eye size={16} /> Show {label}</button>}
      </div>
      {open && !secret && (
        <form
          className="stack"
          style={{ gap: 8 }}
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            const s = await w.reveal(pw, wallet.id);
            setBusy(false);
            setPw('');
            if (s === null) setError('Wrong password.');
            else {
              setSecret(s);
              setOpen(false);
              setError(null);
            }
          }}
        >
          <p className="note" style={{ margin: 0 }}>Anyone who sees this can take the funds. Make sure no one can see your screen.</p>
          <input className={`input ${error ? 'bad' : ''}`} type="password" autoFocus placeholder="Password" autoComplete="current-password" value={pw} onChange={(e) => (setPw(e.target.value), setError(null))} />
          {error && <span className="error">{error}</span>}
          <div className="actions" style={{ marginTop: 0 }}>
            <button type="button" className="btn secondary small" style={{ width: '100%' }} onClick={() => setOpen(false)}>Cancel</button>
            <button className="btn small" style={{ width: '100%' }} disabled={!pw || busy}>{busy ? <span className="spinner" /> : 'Show'}</button>
          </div>
        </form>
      )}
      {secret && (
        <div className="stack" style={{ gap: 8 }}>
          {wallet.kind === 'phrase' ? (
            <div className="words">{secret.split(' ').map((wd, i) => <span key={i}><i>{i + 1}</i>{wd}</span>)}</div>
          ) : (
            <div className="addrbox"><span className="addr paper">{secret}</span></div>
          )}
          <div className="actions" style={{ marginTop: 0 }}>
            <button
              className="btn secondary small"
              style={{ width: '100%' }}
              onClick={async () => {
                await navigator.clipboard.writeText(secret);
                setCopied(true);
                setTimeout(() => setCopied(false), 1800);
                setTimeout(() => {
                  if (document.hasFocus()) navigator.clipboard.writeText('').catch(() => {});
                }, 60_000);
              }}
            >
              {copied ? <><Check size={16} /> Copied · clears in 1 min</> : <><Copy size={16} /> Copy</>}
            </button>
            <button className="btn secondary small" style={{ width: '100%' }} onClick={() => setSecret(null)}>Hide</button>
          </div>
          <span className="sub" style={{ margin: 0 }}>Hides itself in 2 minutes, or when you leave the tab.</span>
        </div>
      )}
    </div>
  );
}

function ChangePassword() {
  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const err = next ? vault.passwordError(next) : null;
  const mismatch = again.length > 0 && next !== again;
  return (
    <form
      className="card stack"
      style={{ marginTop: 0, gap: 10 }}
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setMsg(null);
        const r = await vault.changePassword(cur, next);
        setBusy(false);
        if (r.ok) {
          setCur('');
          setNext('');
          setAgain('');
          setMsg({ ok: true, text: 'Password changed. Every wallet here now opens with it.' });
        } else setMsg({ ok: false, text: r.error });
      }}
    >
      <h2 style={{ margin: 0 }}>Change password</h2>
      <input className="input" type="password" placeholder="Current password" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} />
      <input className={`input ${err ? 'bad' : ''}`} type="password" placeholder="New password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
      {err && <span className="error">{err}</span>}
      <input className={`input ${again ? (mismatch ? 'bad' : 'ok') : ''}`} type="password" placeholder="New password again" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />
      {mismatch && <span className="error">The passwords don&apos;t match.</span>}
      {msg && <span className={msg.ok ? 'up' : 'error'} style={{ fontSize: 13 }}>{msg.text}</span>}
      <button className="btn small" style={{ width: '100%' }} disabled={busy || !cur || !next || !!err || next !== again}>
        {busy ? <span className="spinner" /> : <><Lock size={16} /> Change password</>}
      </button>
    </form>
  );
}

const LOCK_LABEL: Record<number, string> = { 1: '1 min', 5: '5 min', 15: '15 min', 60: '1 hour', 0: 'Never' };

function AutoLock() {
  const [m, setM] = useState<number | null>(null);
  useEffect(() => setM(vault.autoLockMinutes()), []);
  return (
    <section className="card" style={{ marginTop: 0 }}>
      <h2>Auto-lock</h2>
      <p className="sub" style={{ margin: '0 0 10px' }}>Lock the wallets after this long without activity. They always lock when the tab closes.</p>
      <div className="seg">
        {vault.LOCK_CHOICES.map((n) => (
          <button key={n} className={m === n ? 'on' : ''} onClick={() => (vault.setAutoLockMinutes(n), setM(n))}>{LOCK_LABEL[n]}</button>
        ))}
      </div>
    </section>
  );
}

function Remove({ wallet }: { wallet: vault.WalletMeta }) {
  const w = useWallet();
  const [confirm, setConfirm] = useState(false);
  const [pw, setPw] = useState('');
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="sec-row">
      <div className="sec-head">
        <div className="grow"><div className="name">{wallet.name}</div></div>
        {!confirm && <button className="btn danger small" onClick={() => setConfirm(true)}><Trash size={16} /> Remove</button>}
      </div>
      {confirm && (
        <form
          className="stack"
          style={{ gap: 8 }}
          onSubmit={async (e) => {
            e.preventDefault();
            // The password is asked so a passer-by cannot wipe the wallet.
            if (!(await vault.checkPassword(pw))) return setError('Wrong password.');
            w.removeWallet(wallet.id);
          }}
        >
          <p className="note" style={{ margin: 0 }}>
            This deletes {wallet.name} from this browser. Only its {wallet.kind === 'phrase' ? 'recovery phrase' : 'private key'} can bring it back.
          </p>
          <input className={`input ${error ? 'bad' : ''}`} type="password" placeholder="Password" value={pw} onChange={(e) => (setPw(e.target.value), setError(null))} />
          {error && <span className="error">{error}</span>}
          <div className="actions" style={{ marginTop: 0 }}>
            <button type="button" className="btn secondary small" style={{ width: '100%' }} onClick={() => setConfirm(false)}>Cancel</button>
            <button className="btn danger small" style={{ width: '100%' }} disabled={!pw}>Remove</button>
          </div>
        </form>
      )}
    </div>
  );
}
