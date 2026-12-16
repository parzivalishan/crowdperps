'use client';

// The browser wallets installed here, as they announce themselves
// (EIP-6963: MetaMask, Rabby, Coinbase Wallet, Phantom, OKX, Brave…), each
// with its own name and icon. Wallets that predate it only set
// window.ethereum; that one is listed too when nothing announces.

import type { Eip1193 } from '@/components/WalletProvider';

export interface InjectedWallet {
  /** Reverse-DNS id, stable across sessions (e.g. "io.metamask"). */
  rdns: string;
  name: string;
  /** A data: URI image, shown as an <img> (never as markup). */
  icon: string | null;
  provider: Eip1193;
}

interface Announce {
  info: { uuid: string; name: string; icon: string; rdns: string };
  provider: Eip1193;
}

const found = new Map<string, InjectedWallet>();
const listeners = new Set<() => void>();
let started = false;

const safeIcon = (s: string | undefined) => (s && /^data:image\/(svg\+xml|png|webp|jpeg|gif);/.test(s) ? s : null);
const cleanName = (s: string | undefined) => (s ?? '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 40) || 'Browser wallet';

function start() {
  if (started || typeof window === 'undefined') return;
  started = true;
  window.addEventListener('eip6963:announceProvider', (e) => {
    const d = (e as CustomEvent<Announce>).detail;
    if (!d?.info?.rdns || !d.provider?.request) return;
    found.set(d.info.rdns, { rdns: d.info.rdns, name: cleanName(d.info.name), icon: safeIcon(d.info.icon), provider: d.provider });
    listeners.forEach((f) => f());
  });
  window.dispatchEvent(new Event('eip6963:requestProvider'));
}

/** Every browser wallet found so far; announcements keep arriving for a moment after load. */
export function injectedWallets(): InjectedWallet[] {
  start();
  const list = [...found.values()];
  if (list.length === 0 && window.ethereum) {
    return [{ rdns: 'injected', name: legacyName(window.ethereum), icon: null, provider: window.ethereum }];
  }
  return list;
}

export function onInjectedWallets(f: () => void): () => void {
  start();
  listeners.add(f);
  return () => listeners.delete(f);
}

/** The wallet with [rdns], waiting up to [ms] for it to announce itself. */
export async function findInjected(rdns: string, ms = 600): Promise<InjectedWallet | null> {
  start();
  const now = () => injectedWallets().find((w) => w.rdns === rdns) ?? null;
  if (now()) return now();
  await new Promise((r) => setTimeout(r, ms));
  return now();
}

function legacyName(p: Eip1193): string {
  const f = p as unknown as Record<string, unknown>;
  if (f.isRabby) return 'Rabby';
  if (f.isCoinbaseWallet) return 'Coinbase Wallet';
  if (f.isBraveWallet) return 'Brave Wallet';
  if (f.isMetaMask) return 'MetaMask';
  return 'Browser wallet';
}

// ── Remembered until the browser closes ────────────────────────────────────
// A session cookie (no expiry): shared by every tab of this site, removed by
// the browser when it closes. It holds only which wallet was chosen, e.g.
// "injected:io.metamask"; the wallet itself decides whether the site is
// still allowed to see the account.

const COOKIE = 'cp_wallet';

export function rememberChoice(value: string | null) {
  const secure = location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = value
    ? `${COOKIE}=${encodeURIComponent(value)}; Path=/; SameSite=Lax${secure}`
    : `${COOKIE}=; Path=/; Max-Age=0; SameSite=Lax${secure}`;
}

export function rememberedChoice(): string | null {
  const m = document.cookie.match(new RegExp(`(?:^|; )${COOKIE}=([^;]*)`));
  return m ? decodeURIComponent(m[1]!) : null;
}
