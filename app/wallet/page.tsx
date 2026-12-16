'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { Identicon } from '@/components/Identicon';
import { Portfolio } from '@/components/Portfolio';
import { Back, Browser, Check, Chevron, Copy, Download, Eye, Link2, Lock, Plus, Power, Shield } from '@/components/icons';
import { useAccount } from '@/components/useAccount';
import { short, useWallet } from '@/components/WalletProvider';
import { pct, price } from '@/lib/format';
import * as vault from '@/lib/wallet/vault';

type Flow = 'menu' | 'pick' | 'create' | 'import';

export default function WalletPage() {
  return (
    <Suspense fallback={<div className="skel" style={{ height: 260, marginTop: 16 }} />}>
      <Wallet />
    </Suspense>
  );
}

// /wallet: the portfolio when an account is open, the unlock screen when the
// built-in wallets are locked, else the ways in. /wallet?add=create|import|pick
// adds another wallet from the account switcher.
function Wallet() {
  const w = useWallet();
  const q = useSearchParams();
  const router = useRouter();
  const asked = q.get('add') as Flow | null;
  const [flow, setFlow] = useState<Flow>(asked && ['create', 'import', 'pick'].includes(asked) ? asked : 'menu');
  useEffect(() => {
    if (asked && ['create', 'import', 'pick'].includes(asked)) setFlow(asked);
  }, [asked]);
  const done = () => {
    setFlow('menu');
    if (asked) router.replace('/wallet');
  };

  if (!w.ready) return <div className="skel" style={{ height: 260, marginTop: 16 }} />;
  if (flow === 'create') return <Create onBack={done} />;
  if (flow === 'import') return <Import onBack={done} />;
  if (flow === 'pick') return <Menu onCreate={() => setFlow('create')} onImport={() => setFlow('import')} onBack={done} />;
  if (w.address) return <Portfolio />;
  if (w.locked) return <Unlock onOther={() => setFlow('pick')} />;
  return <Menu onCreate={() => setFlow('create')} onImport={() => setFlow('import')} onBack={null} />;
}

/**
 * Copy a secret, then clear the clipboard after a minute so it does not sit
 * there for the next paste. Best effort: the browser only lets the page
 * write while it is focused.
 */
async function copySecret(text: string) {
  await navigator.clipboard.writeText(text);
  // Not readText(): it would pop a permission prompt a minute later.
  setTimeout(() => {
    if (document.hasFocus()) navigator.clipboard.writeText('').catch(() => {});
  }, 60_000);
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="btn secondary small"
      style={{ width: '100%' }}
      onClick={async () => {
        await copySecret(text);
        setDone(true);
        setTimeout(() => setDone(false), 1800);
      }}
    >
      {done ? <><Check size={16} /> Copied · clears in 1 min</> : <><Copy size={16} /> {label}</>}
    </button>
  );
}

function Spin({ on, children }: { on: boolean; children: React.ReactNode }) {
  return on ? <span className="spinner" aria-label="Working" /> : <>{children}</>;
}

// ── Choose ──────────────────────────────────────────────────────────────────

function Menu({ onCreate, onImport, onBack }: { onCreate(): void; onImport(): void; onBack: (() => void) | null }) {
  const w = useWallet();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const run = async (id: string, fn: () => Promise<string | null>) => {
    setBusy(id);
    setError(null);
    setError(await fn());
    setBusy(null);
  };
  return (
    <>
      {onBack && <button className="back" onClick={onBack}><Back size={18} /> Back</button>}
      <h1 className="page-title">Connect a wallet</h1>

      <div className="stack" style={{ marginTop: 18 }}>
        <button className="option featured" onClick={onCreate}>
          <span className="icon"><Plus /></span>
          <span><b>Create a new wallet</b><small>24-word recovery phrase, in this browser</small></span>
          <span className="chev"><Chevron size={18} /></span>
        </button>
        <button className="option" onClick={onImport}>
          <span className="icon"><Download /></span>
          <span><b>Import a wallet</b><small>Recovery phrase or private key</small></span>
          <span className="chev"><Chevron size={18} /></span>
        </button>

        <div className="divider">or connect</div>

        {w.injected.length === 0 ? (
          <button className="option" disabled>
            <span className="icon"><Browser /></span>
            <span><b>Browser wallet</b><small>No browser wallet found in this browser</small></span>
          </button>
        ) : (
          // Every wallet installed here, by its own name and icon (EIP-6963).
          w.injected.map((iw) => (
            <button key={iw.rdns} className="option" disabled={!!busy} onClick={() => run(`inj:${iw.rdns}`, () => w.connectInjected(iw.rdns))}>
              <span className="icon wallet-icon">
                {busy === `inj:${iw.rdns}` ? <span className="spinner" /> : iw.icon ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={iw.icon} alt="" width={26} height={26} />
                ) : <Browser />}
              </span>
              <span>
                <b>{busy === `inj:${iw.rdns}` ? 'Check your wallet…' : iw.name}</b>
                <small>Browser wallet · stays connected until you close the browser</small>
              </span>
              <span className="chev"><Chevron size={18} /></span>
            </button>
          ))
        )}
        <button className="option" disabled={!w.hasWalletConnect || !!busy} onClick={() => run('wc', w.connectWalletConnect)}>
          <span className="icon">{busy === 'wc' ? <span className="spinner" /> : <Link2 />}</span>
          <span>
            <b>{busy === 'wc' ? 'Opening WalletConnect…' : 'WalletConnect'}</b>
            <small>{w.hasWalletConnect ? 'Scan with any phone wallet' : 'Not set up on this site'}</small>
          </span>
          <span className="chev"><Chevron size={18} /></span>
        </button>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
    </>
  );
}

// ── Create ──────────────────────────────────────────────────────────────────

function Create({ onBack }: { onBack(): void }) {
  const w = useWallet();
  const [step, setStep] = useState(0);
  const [phrase] = useState(() => vault.newPhrase(24));
  const words = phrase.split(' ');
  const [shown, setShown] = useState(false);
  const [saved, setSaved] = useState(false);
  const quiz = useMemo(() => {
    const picks = new Set<number>();
    for (const n of crypto.getRandomValues(new Uint32Array(16))) {
      picks.add(n % words.length);
      if (picks.size === 3) break;
    }
    return [...picks].sort((a, b) => a - b);
  }, [words.length]);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const right = (i: number) => (answers[i] ?? '').trim().toLowerCase() === words[i];
  const quizOk = quiz.every(right);

  return (
    <>
      <button className="back" onClick={step === 0 ? onBack : () => setStep(step - 1)}><Back size={18} /> Back</button>
      <div className="steps">{[0, 1, 2].map((i) => <i key={i} className={i <= step ? 'on' : ''} />)}</div>

      {step === 0 && (
        <div className="stack">
          <h1 className="page-title">Your recovery phrase</h1>
          <p className="note" style={{ margin: 0 }}>
            These 24 words are the only way back into this wallet. Write them on paper, in order. Anyone who sees them
            can take your funds. If you copy them, paste them somewhere safe right away.
          </p>
          <div className={`words ${shown ? '' : 'blur'}`}>
            {words.map((wd, i) => (
              <span key={i}><i>{i + 1}</i>{wd}</span>
            ))}
            {!shown && (
              <button className="reveal" onClick={() => setShown(true)}>
                <Eye size={22} />
                Tap to reveal
                <small>Make sure no one can see your screen</small>
              </button>
            )}
          </div>
          {shown && <CopyButton text={phrase} label="Copy phrase" />}
          <label className="check">
            <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} disabled={!shown} />
            I wrote down all 24 words, in order, and kept them offline.
          </label>
          <button className="btn" disabled={!saved} onClick={() => setStep(1)}>Continue</button>
        </div>
      )}

      {step === 1 && (
        <div className="stack">
          <h1 className="page-title">Check your paper</h1>
          <p className="note" style={{ margin: 0 }}>Type these three words from what you wrote down.</p>
          {quiz.map((i) => {
            const v = answers[i] ?? '';
            return (
              <div className="field" key={i}>
                <label>Word #{i + 1}</label>
                <input
                  className={`input mono ${v ? (right(i) ? 'ok' : 'bad') : ''}`}
                  autoCapitalize="none"
                  autoComplete="off"
                  spellCheck={false}
                  value={v}
                  onChange={(e) => setAnswers({ ...answers, [i]: e.target.value })}
                />
              </div>
            );
          })}
          <button className="btn" disabled={!quizOk} onClick={() => setStep(2)}>Continue</button>
        </div>
      )}

      {step === 2 && (
        <SetPassword action="Create wallet" onSubmit={(pw) => w.addWallet('phrase', phrase, pw)} onDone={onBack} />
      )}
    </>
  );
}

// ── Import ──────────────────────────────────────────────────────────────────

function Import({ onBack }: { onBack(): void }) {
  const w = useWallet();
  const [kind, setKind] = useState<vault.SecretKind>('phrase');
  const [secret, setSecret] = useState('');
  const [step, setStep] = useState(0);
  const [touched, setTouched] = useState(false);
  const error = secret.trim() === '' ? null : kind === 'phrase' ? vault.phraseError(secret) : vault.keyError(secret);
  const preview = !error && secret.trim() ? vault.addressOf(kind, secret) : null;
  const pick = (k: vault.SecretKind) => {
    setKind(k);
    setSecret('');
    setTouched(false);
  };

  return (
    <>
      <button className="back" onClick={step === 0 ? onBack : () => setStep(0)}><Back size={18} /> Back</button>
      <div className="steps">{[0, 1].map((i) => <i key={i} className={i <= step ? 'on' : ''} />)}</div>
      {step === 0 ? (
        <div className="stack">
          <h1 className="page-title">Import a wallet</h1>
          <div className="seg" role="tablist">
            <button role="tab" aria-selected={kind === 'phrase'} className={kind === 'phrase' ? 'on' : ''} onClick={() => pick('phrase')}>Recovery phrase</button>
            <button role="tab" aria-selected={kind === 'key'} className={kind === 'key' ? 'on' : ''} onClick={() => pick('key')}>Private key</button>
          </div>
          <div className="field">
            <label>{kind === 'phrase' ? '12 or 24 words, separated by spaces' : 'Private key, 64 hex characters'}</label>
            {kind === 'phrase' ? (
              <textarea
                className={`input ${preview ? 'ok' : error && touched ? 'bad' : ''}`}
                placeholder="word1 word2 word3 …"
                autoCapitalize="none"
                autoComplete="off"
                spellCheck={false}
                value={secret}
                onChange={(e) => setSecret(e.target.value)}
                onBlur={() => setTouched(true)}
              />
            ) : (
              <input
                className={`input mono ${preview ? 'ok' : error && touched ? 'bad' : ''}`}
                type="password"
                placeholder="0x…"
                autoComplete="off"
                spellCheck={false}
                value={secret}
                onChange={(e) => setSecret(e.target.value)}
                onBlur={() => setTouched(true)}
              />
            )}
          </div>
          {error && touched && <p className="error" role="alert" style={{ margin: 0 }}>{error}</p>}
          {preview && (
            <div className="found">
              <Identicon address={preview} size={34} />
              <span><b>Account found</b><small>{preview}</small></span>
            </div>
          )}
          <button className="btn" disabled={!preview} onClick={() => setStep(1)}>Continue</button>
        </div>
      ) : (
        <SetPassword action="Import wallet" onSubmit={(pw) => w.addWallet(kind, secret, pw)} onDone={onBack} />
      )}
    </>
  );
}

// ── Password ────────────────────────────────────────────────────────────────

function strength(p: string): 0 | 1 | 2 | 3 | 4 {
  if (!p) return 0;
  let s = 0;
  if (p.length >= 8) s++;
  if (p.length >= 12) s++;
  if (/[A-Z]/.test(p) && /[a-z]/.test(p)) s++;
  if (/\d/.test(p) && /[^A-Za-z0-9]/.test(p)) s++;
  return Math.max(1, s) as 1 | 2 | 3 | 4;
}
const STRENGTH = ['', 'Weak', 'Fair', 'Good', 'Strong'];

type AddResult = { ok: true } | { ok: false; error: string };

function SetPassword({ action, onSubmit, onDone }: { action: string; onSubmit(pw: string): Promise<AddResult>; onDone(): void }) {
  const w = useWallet();
  const existing = w.wallets.length > 0;
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const err = !existing && pw ? vault.passwordError(pw) : null;
  const mismatch = !existing && pw2.length > 0 && pw !== pw2;
  const s = strength(pw);
  const ready = existing ? !!pw : !!pw && !err && pw === pw2;
  return (
    <form
      className="stack"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!ready) return;
        setBusy(true);
        setError(null);
        const r = await onSubmit(pw);
        setBusy(false);
        if (r.ok) onDone();
        else setError(r.error);
      }}
    >
      <h1 className="page-title">{existing ? 'Enter your password' : 'Set a password'}</h1>
      <p className="note" style={{ margin: 0 }}>
        {existing
          ? 'The same password unlocks every wallet in this browser.'
          : "It unlocks this wallet on this device. It can't be reset, but your recovery phrase or key always restores the wallet."}
      </p>
      <div className="field">
        <label>Password</label>
        <input
          className={`input ${error ? 'bad' : ''}`}
          type="password"
          autoComplete={existing ? 'current-password' : 'new-password'}
          autoFocus
          value={pw}
          onChange={(e) => (setPw(e.target.value), setError(null))}
        />
        {!existing && pw && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div className={`strength s${s}`} style={{ flex: 1 }}><i /><i /><i /><i /></div>
            <span className="sub" style={{ margin: 0, minWidth: 44, textAlign: 'right' }}>{STRENGTH[s]}</span>
          </div>
        )}
        {err && <span className="error">{err}</span>}
      </div>
      {!existing && (
        <div className="field">
          <label>Confirm password</label>
          <input
            className={`input ${pw2 ? (mismatch ? 'bad' : 'ok') : ''}`}
            type="password"
            autoComplete="new-password"
            value={pw2}
            onChange={(e) => setPw2(e.target.value)}
          />
          {mismatch && <span className="error">The passwords don&apos;t match.</span>}
        </div>
      )}
      {error && <span className="error" role="alert">{error}</span>}
      <button className="btn" disabled={busy || !ready}>
        <Spin on={busy}>{action}</Spin>
      </button>
    </form>
  );
}

// ── Unlock ──────────────────────────────────────────────────────────────────

function Unlock({ onOther }: { onOther(): void }) {
  const w = useWallet();
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const a = w.locked!.address;
  const count = w.wallets.reduce((n, x) => n + x.accounts.length, 0);
  return (
    <form
      className="stack"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const ok = await w.unlock(pw);
        setBusy(false);
        if (!ok) setError('Wrong password.');
      }}
    >
      <div className="center" style={{ margin: '26px 0 8px' }}>
        <Identicon address={a} size={68} />
        <h1 className="page-title" style={{ margin: '8px 0 0' }}>Welcome back</h1>
        <span className="note">{w.locked!.name} · <span className="mono">{short(a)}</span></span>
        {count > 1 && <span className="sub" style={{ margin: 0 }}>{count} accounts in {w.wallets.length} wallet{w.wallets.length > 1 ? 's' : ''}</span>}
      </div>
      <input
        className={`input ${error ? 'bad' : ''}`}
        type="password"
        autoFocus
        placeholder="Password"
        autoComplete="current-password"
        value={pw}
        onChange={(e) => (setPw(e.target.value), setError(null))}
      />
      {error && <span className="error" role="alert">{error}</span>}
      <button className="btn" disabled={!pw || busy}><Spin on={busy}><Lock size={18} /> Unlock</Spin></button>
      <button type="button" className="btn secondary small" style={{ width: '100%' }} onClick={onOther}>
        Use a browser wallet or WalletConnect
      </button>
    </form>
  );
}
