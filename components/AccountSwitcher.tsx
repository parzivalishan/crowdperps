'use client';

import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Identicon } from './Identicon';
import { Browser, Check, Close, Download, Edit, Link2, Plus, Shield } from './icons';
import { short, useWallet } from './WalletProvider';
import { MAX_ACCOUNTS, type WalletMeta } from '@/lib/wallet/vault';

/**
 * Accounts and wallets, in one sheet: every built-in
 * wallet with its accounts (tap to switch), "Add account" under a recovery
 * phrase (the next address of the same phrase), rename and remove, and the
 * ways to add another wallet or connect an outside one.
 */
export function AccountSwitcher({ onClose }: { onClose(): void }) {
  const w = useWallet();
  const [adding, setAdding] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [onClose]);

  const activeKey = w.current ? `${w.current.wallet.id}:${w.current.account.index}` : null;
  const externalOn = w.source === 'injected' || w.source === 'walletconnect';

  // At the top of the page, so the sheet centres on the window rather than
  // inside whichever animated panel opened it.
  return createPortal(
    <div className="scrim" onClick={onClose}>
      <div className="sheet" role="dialog" aria-label="Accounts" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2 className="page-title" style={{ fontSize: 24, margin: 0 }}>Accounts</h2>
          <button className="iconbtn" onClick={onClose} aria-label="Close"><Close size={20} /></button>
        </div>

        {externalOn && w.address && (
          <div className="acct-group">
            <div className="acct-group-head"><span>{w.source === 'injected' ? 'Browser wallet' : 'WalletConnect'}</span></div>
            <div className="acct on">
              <Identicon address={w.address} size={36} />
              <div className="grow">
                <div className="name">Connected</div>
                <div className="sub mono">{short(w.address)}</div>
              </div>
              <span className="acct-check"><Check size={18} /></span>
            </div>
            <button className="linkbtn" onClick={() => w.disconnect()}>Disconnect</button>
          </div>
        )}

        {w.wallets.map((wallet) => (
          <WalletGroup
            key={wallet.id}
            wallet={wallet}
            activeKey={w.source === 'local' ? activeKey : null}
            editing={editing}
            setEditing={setEditing}
            onPick={(index) => {
              w.switchAccount(wallet.id, index);
              onClose();
            }}
            adding={adding === wallet.id}
            setAdding={(v) => setAdding(v ? wallet.id : null)}
          />
        ))}

        <Link className="linkbtn" href="/security" onClick={onClose}><Shield size={16} /> Recovery phrases, password and removing a wallet are in Security</Link>

        <div className="divider">add</div>
        <div className="stack" style={{ gap: 8 }}>
          <Link className="option" href="/wallet?add=create" onClick={onClose}>
            <span className="icon"><Plus /></span>
            <span><b>Create a new wallet</b><small>A new 24-word recovery phrase</small></span>
          </Link>
          <Link className="option" href="/wallet?add=import" onClick={onClose}>
            <span className="icon"><Download /></span>
            <span><b>Import a wallet</b><small>Recovery phrase or private key</small></span>
          </Link>
          <Link className="option" href="/wallet?add=pick" onClick={onClose}>
            <span className="icon">{w.hasWalletConnect ? <Link2 /> : <Browser />}</span>
            <span><b>Connect a wallet</b><small>Browser wallet or WalletConnect</small></span>
          </Link>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function WalletGroup({
  wallet,
  activeKey,
  editing,
  setEditing,
  onPick,
  adding,
  setAdding,
}: {
  wallet: WalletMeta;
  activeKey: string | null;
  editing: string | null;
  setEditing(k: string | null): void;
  onPick(index: number): void;
  adding: boolean;
  setAdding(v: boolean): void;
}) {
  const w = useWallet();
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canAdd = wallet.kind === 'phrase' && wallet.accounts.length < MAX_ACCOUNTS;

  return (
    <div className="acct-group">
      <div className="acct-group-head">
        {editing === wallet.id ? (
          <NameEdit initial={wallet.name} onDone={(n) => (n && w.renameWallet(wallet.id, n), setEditing(null))} />
        ) : (
          <>
            <span>{wallet.name}</span>
            <span className="sub" style={{ margin: 0 }}>{wallet.kind === 'phrase' ? 'Recovery phrase' : 'Private key'}</span>
            <button className="mini" onClick={() => setEditing(wallet.id)} aria-label={`Rename ${wallet.name}`}><Edit size={14} /></button>
          </>
        )}
      </div>

      {wallet.accounts.map((a) => {
        const key = `${wallet.id}:${a.index}`;
        const on = key === activeKey;
        return (
          <div key={key} className={`acct ${on ? 'on' : ''}`}>
            <button className="acct-main" onClick={() => onPick(a.index)}>
              <Identicon address={a.address} size={36} />
              <div className="grow">
                {editing === key ? (
                  <NameEdit initial={a.name} onDone={(n) => (n && w.renameAccount(wallet.id, a.index, n), setEditing(null))} />
                ) : (
                  <div className="name">{a.name}</div>
                )}
                <div className="sub mono">{short(a.address)}</div>
              </div>
            </button>
            {on && <span className="acct-check"><Check size={18} /></span>}
            {editing !== key && (
              <button className="mini" onClick={() => setEditing(key)} aria-label={`Rename ${a.name}`}><Edit size={14} /></button>
            )}
            {wallet.accounts.length > 1 && (
              <button className="mini" onClick={() => w.removeAccount(wallet.id, a.index)} aria-label={`Hide ${a.name}`} title="Hide (Add account brings it back)">
                <Close size={14} />
              </button>
            )}
          </div>
        );
      })}

      {canAdd &&
        (adding ? (
          <form
            className="stack"
            style={{ gap: 8, marginTop: 6 }}
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError(null);
              const r = await w.addAccount(wallet.id, pw);
              setBusy(false);
              setPw('');
              if (r.ok) setAdding(false);
              else setError(r.error);
            }}
          >
            <input className={`input ${error ? 'bad' : ''}`} type="password" autoFocus placeholder="Password" autoComplete="current-password" value={pw} onChange={(e) => (setPw(e.target.value), setError(null))} />
            {error && <span className="error">{error}</span>}
            <div className="actions" style={{ marginTop: 0 }}>
              <button type="button" className="btn secondary small" style={{ width: '100%' }} onClick={() => setAdding(false)}>Cancel</button>
              <button className="btn small" style={{ width: '100%' }} disabled={!pw || busy}>{busy ? <span className="spinner" /> : 'Add account'}</button>
            </div>
          </form>
        ) : (
          <button className="linkbtn" onClick={() => setAdding(true)}><Plus size={16} /> Add account from this phrase</button>
        ))}
    </div>
  );
}

function NameEdit({ initial, onDone }: { initial: string; onDone(name: string | null): void }) {
  const [v, setV] = useState(initial);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => ref.current?.select(), []);
  return (
    <input
      ref={ref}
      className="input nameedit"
      value={v}
      maxLength={32}
      onClick={(e) => e.stopPropagation()}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => onDone(v.trim() || null)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') onDone(v.trim() || null);
        if (e.key === 'Escape') onDone(null);
      }}
    />
  );
}
