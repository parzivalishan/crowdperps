'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { AccountSwitcher } from './AccountSwitcher';
import { Identicon } from './Identicon';
import { LogoMark } from './Logo';
import { TermsGate } from './TermsGate';
import { Chart, Shield, WalletIcon } from './icons';
import { short, useWallet } from './WalletProvider';

const NAV = [
  { href: '/wallet', label: 'Wallet', icon: WalletIcon, match: (p: string) => p.startsWith('/wallet') || p.startsWith('/asset') || p.startsWith('/send') },
  { href: '/', label: 'Markets', icon: Chart, match: (p: string) => p === '/' || p.startsWith('/m') },
  { href: '/security', label: 'Security', icon: Shield, match: (p: string) => p.startsWith('/security') },
];

/**
 * The app's frame: a side rail with the account at its foot on a wide
 * window (a wide window), a top bar and a bottom tab bar on a narrow one
 * (phones).
 */
export function AppShell({ children }: { children: React.ReactNode }) {
  const path = usePathname() ?? '/';
  const w = useWallet();
  const { address, locked, ready } = w;
  const account = address ?? locked?.address ?? null;
  const name = w.current?.account.name ?? (address ? 'Connected' : locked ? locked.name : '');
  const [switching, setSwitching] = useState(false);
  // Workspaces (wallet, asset, send, a market) take the width; the rail
  // shrinks to icons there. Decided by the route so it never flips on load.
  const compact = /^\/(wallet|asset|send|m)(\/|$|\?)/.test(path) || path === '/m';
  // With an account to show, the account control opens the switcher;
  // otherwise it leads to the ways in.
  const canSwitch = ready && (!!address || w.wallets.length > 0);

  return (
    <div className={`app ${compact ? 'compact' : ''}`}>
      <nav className="rail" aria-label="Main">
        <Link href="/" className="brand"><LogoMark size={26} /><span className="rail-label">Crowd Perps</span></Link>
        <div className="rail-items">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className={`rail-item ${n.match(path) ? 'on' : ''}`} aria-current={n.match(path) ? 'page' : undefined}>
              <n.icon size={20} />
              <span className="rail-label">{n.label}</span>
            </Link>
          ))}
        </div>
        {canSwitch && account ? (
          <button className="rail-account" onClick={() => setSwitching(true)} aria-label="Accounts">
            <Identicon address={account} size={30} />
            <span className="rail-label" style={{ textAlign: 'left' }}>
              <b>{name}{!address && ' · locked'}</b>
              <small className="mono">{short(account)}</small>
            </span>
          </button>
        ) : (
          <Link href="/wallet" className="rail-account">
            <span className="btn small" style={{ width: '100%' }}>Connect</span>
          </Link>
        )}
      </nav>

      <header className="topbar">
        <Link href="/" className="brand"><LogoMark size={26} />Crowd Perps</Link>
        {canSwitch && account ? (
          <button className="walletbtn" onClick={() => setSwitching(true)} aria-label="Accounts">
            <Identicon address={account} size={24} />
            <span>{name || short(account)}</span>
          </button>
        ) : (
          <Link href="/wallet" className="walletbtn primary">Connect</Link>
        )}
      </header>

      <div className="app-main">
        <main className="shell">{children}</main>
      </div>

      {switching && <AccountSwitcher onClose={() => setSwitching(false)} />}
      <TermsGate />

      <nav className="tabbar" aria-label="Main">
        {NAV.map((n) => (
          <Link key={n.href} href={n.href} className={`tab ${n.match(path) ? 'on' : ''}`} aria-current={n.match(path) ? 'page' : undefined}>
            <n.icon size={22} />
            <span>{n.label}</span>
          </Link>
        ))}
      </nav>
    </div>
  );
}
