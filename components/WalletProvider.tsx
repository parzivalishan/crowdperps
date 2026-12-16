'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import * as vault from '@/lib/wallet/vault';
import { findInjected, injectedWallets, onInjectedWallets, rememberChoice, rememberedChoice, type InjectedWallet } from '@/lib/wallet/eip6963';

/** Drop the Hyperliquid trading keys this browser holds for [addresses]. */
const forgetTradingKeys = (addresses: string[]) => {
  for (const a of addresses) {
    try {
      localStorage.removeItem(`crowdperps.hlagent.v1:${a.toLowerCase()}`);
    } catch {}
  }
};

/**
 * Who the user is, from one of three places:
 *  - local:          the built-in wallets (several, each with accounts),
 *                    created or imported here and kept encrypted;
 *  - injected:       a browser wallet (MetaMask, Rabby, Coinbase…);
 *  - walletconnect:  a phone wallet over WalletConnect.
 *
 * For the built-in wallets, "unlocked" means the password was checked this
 * session. No secret is kept: sending or adding an account asks for the
 * password again and decrypts for that one operation.
 */
export type Source = 'local' | 'injected' | 'walletconnect';

export interface Eip1193 {
  request(args: { method: string; params?: unknown[] }): Promise<unknown>;
  on?(event: string, cb: (...a: unknown[]) => void): void;
  removeListener?(event: string, cb: (...a: unknown[]) => void): void;
  disconnect?(): Promise<void>;
}

declare global {
  interface Window {
    ethereum?: Eip1193;
  }
}

type Fail = { ok: false; error: string };

interface WalletState {
  ready: boolean;
  address: `0x${string}` | null;
  source: Source | null;
  /** Built-in wallets exist here but the session is locked: the account it will open. */
  locked: { address: `0x${string}`; name: string } | null;
  /** Every built-in wallet and its accounts (names and addresses only). */
  wallets: vault.WalletMeta[];
  /** The built-in account in use, when one is. */
  current: { wallet: vault.WalletMeta; account: vault.Account } | null;
  hasInjected: boolean;
  /** The browser wallets installed here (MetaMask, Rabby, Phantom…), with names and icons. */
  injected: InjectedWallet[];
  /** The browser wallet in use, when one is. */
  injectedName: string | null;
  hasWalletConnect: boolean;

  addWallet(kind: vault.SecretKind, secret: string, password: string): Promise<{ ok: true } | Fail>;
  addAccount(walletId: string, password: string): Promise<{ ok: true } | Fail>;
  switchAccount(walletId: string, index: number): void;
  renameAccount(walletId: string, index: number, name: string): void;
  renameWallet(walletId: string, name: string): void;
  removeAccount(walletId: string, index: number): void;
  removeWallet(walletId: string): void;
  unlock(password: string): Promise<boolean>;
  lock(): void;
  /** The secret of [walletId] (default: the current one), or null on a wrong password. */
  reveal(password: string, walletId?: string): Promise<string | null>;

  /** Connect the browser wallet [rdns] (default: the only or first one). */
  connectInjected(rdns?: string): Promise<string | null>;
  connectWalletConnect(): Promise<string | null>;
  disconnect(): Promise<void>;
  /** The connected browser or WalletConnect wallet, to ask it to sign. */
  provider(): Eip1193 | null;
}

const Ctx = createContext<WalletState | null>(null);
const LAST = 'crowdperps.source.v1';
/**
 * The built-in wallets stay open across reloads in this tab until the
 * auto-lock time passes. Only an expiry time is kept (sessionStorage, gone
 * when the tab closes); no password, key or phrase. Sending still asks for
 * the password.
 */
const SESSION = 'crowdperps.session.v1';
const sessionUntil = () => {
  const m = vault.autoLockMinutes();
  return m === 0 ? Number.MAX_SAFE_INTEGER : Date.now() + m * 60_000;
};
const openSession = () => {
  try {
    sessionStorage.setItem(SESSION, String(sessionUntil()));
  } catch {}
};
const closeSession = () => {
  try {
    sessionStorage.removeItem(SESSION);
  } catch {}
};
const sessionValid = () => {
  try {
    return Number(sessionStorage.getItem(SESSION) ?? 0) > Date.now();
  } catch {
    return false;
  }
};
const WC_ID = process.env.NEXT_PUBLIC_WC_PROJECT_ID ?? '';

export function WalletProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [externalAddress, setExternalAddress] = useState<`0x${string}` | null>(null);
  const [source, setSource] = useState<Source | null>(null);
  const [wallets, setWallets] = useState<vault.WalletMeta[]>([]);
  const [current, setCurrent] = useState<WalletState['current']>(null);
  const [injected, setInjected] = useState<InjectedWallet[]>([]);
  const [injectedName, setInjectedName] = useState<string | null>(null);
  const hasInjected = injected.length > 0;
  const external = useRef<Eip1193 | null>(null);

  /** Re-read names, accounts and the active one after any change. */
  const reload = useCallback(() => {
    setWallets(vault.wallets());
    setCurrent(vault.active());
  }, []);

  const setExternal = useCallback((p: Eip1193 | null, s: Source | null, a: string | null) => {
    if (s === 'local') openSession();
    else closeSession();
    external.current = p;
    setSource(s);
    setExternalAddress(a ? (a as `0x${string}`) : null);
    if (s) localStorage.setItem(LAST, s);
    else localStorage.removeItem(LAST);
    if (s !== 'injected') {
      rememberChoice(null);
      setInjectedName(null);
    }
  }, []);

  const adoptInjected = useCallback(
    (w: InjectedWallet, account: string) => {
      setExternal(w.provider, 'injected', account);
      setInjectedName(w.name);
      // Remembered until the browser closes, on every page and tab.
      rememberChoice(`injected:${w.rdns}`);
    },
    [setExternal],
  );

  // Restore: a browser wallet that is still authorised reconnects silently.
  // The built-in wallets always start locked.
  useEffect(() => {
    setInjected(injectedWallets());
    const off = onInjectedWallets(() => setInjected(injectedWallets()));
    reload();
    const last = localStorage.getItem(LAST);
    const chosen = rememberedChoice();
    (async () => {
      // The browser wallet chosen in this browser session reconnects on its
      // own (no prompt: eth_accounts only answers if the site is still allowed).
      if (chosen?.startsWith('injected:')) {
        const w = await findInjected(chosen.slice('injected:'.length));
        const accts = w ? ((await w.provider.request({ method: 'eth_accounts' }).catch(() => [])) as string[]) : [];
        if (w && accts[0]) adoptInjected(w, accts[0]);
        else rememberChoice(null);
      }
      if (last === 'local') {
        if (sessionValid() && vault.active()) {
          external.current = null;
          setSource('local');
        } else {
          localStorage.removeItem(LAST);
          closeSession();
        }
      }
      setReady(true);
    })();
    return off;
  }, [setExternal, reload, adoptInjected]);

  // Follow account switches inside the external wallet.
  useEffect(() => {
    const p = external.current;
    if (!p?.on) return;
    const onAccounts = (...a: unknown[]) => {
      const list = a[0] as string[] | undefined;
      if (list && list[0]) setExternalAddress(list[0] as `0x${string}`);
      else setExternal(null, null, null);
    };
    p.on('accountsChanged', onAccounts);
    return () => p.removeListener?.('accountsChanged', onAccounts);
  }, [source, setExternal]);

  // Auto-lock the built-in wallets after the chosen idle time (Security).
  useEffect(() => {
    if (source !== 'local') return;
    const minutes = vault.autoLockMinutes();
    if (minutes === 0) return;
    let timer = setTimeout(() => setExternal(null, null, null), minutes * 60_000);
    const bump = () => {
      openSession();
      clearTimeout(timer);
      timer = setTimeout(() => setExternal(null, null, null), minutes * 60_000);
    };
    const events = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const;
    events.forEach((e) => window.addEventListener(e, bump, { passive: true }));
    return () => {
      clearTimeout(timer);
      events.forEach((e) => window.removeEventListener(e, bump));
    };
  }, [source, setExternal]);

  const value = useMemo<WalletState>(() => {
    const local = source === 'local';
    const address = local ? (current?.account.address ?? null) : externalAddress;
    return {
      ready,
      address,
      source,
      locked: !local && current ? { address: current.account.address, name: current.account.name } : null,
      wallets,
      current: local ? current : null,
      hasInjected,
      injected,
      injectedName: source === 'injected' ? injectedName : null,
      hasWalletConnect: WC_ID.length > 0,

      async addWallet(kind, secret, password) {
        const r = await vault.addWallet(kind, secret, password);
        if (!r.ok) return r;
        reload();
        setExternal(null, 'local', r.account.address);
        return { ok: true };
      },
      async addAccount(walletId, password) {
        const r = await vault.addAccount(walletId, password);
        if (!r.ok) return r;
        reload();
        return { ok: true };
      },
      switchAccount(walletId, index) {
        vault.setActive(walletId, index);
        reload();
        // Choosing a built-in account while a browser wallet is connected moves
        // to the built-in one; it stays locked until the password is entered.
        if (!local) setExternal(null, null, null);
      },
      renameAccount(w, i, n) {
        vault.renameAccount(w, i, n);
        reload();
      },
      renameWallet(w, n) {
        vault.renameWallet(w, n);
        reload();
      },
      removeAccount(w, i) {
        // Its trading key goes too, so no order can be signed for a hidden account.
        const a = vault.wallets().find((x) => x.id === w)?.accounts.find((x) => x.index === i);
        if (a) forgetTradingKeys([a.address]);
        vault.removeAccount(w, i);
        reload();
      },
      removeWallet(w) {
        forgetTradingKeys(vault.wallets().find((x) => x.id === w)?.accounts.map((a) => a.address) ?? []);
        vault.removeWallet(w);
        reload();
        if (local && vault.wallets().length === 0) setExternal(null, null, null);
      },
      async unlock(password) {
        if (!vault.wallets().length || !(await vault.checkPassword(password))) return false;
        reload();
        setExternal(null, 'local', vault.active()?.account.address ?? null);
        return true;
      },
      lock() {
        if (local) setExternal(null, null, null);
      },
      reveal: (password, walletId) => {
        const id = walletId ?? current?.wallet.id;
        return id ? vault.open(id, password) : Promise.resolve(null);
      },
      async connectInjected(rdns) {
        const list = injectedWallets();
        const w = (rdns ? list.find((x) => x.rdns === rdns) : list[0]) ?? null;
        if (!w) return 'No browser wallet found.';
        try {
          const accts = (await w.provider.request({ method: 'eth_requestAccounts' })) as string[];
          if (!accts[0]) return 'The wallet shared no account.';
          adoptInjected(w, accts[0]);
          return null;
        } catch {
          return 'The request was declined.';
        }
      },
      async connectWalletConnect() {
        if (!WC_ID) return 'WalletConnect is not set up on this site.';
        try {
          const { EthereumProvider } = await import('@walletconnect/ethereum-provider');
          const p = await EthereumProvider.init({
            projectId: WC_ID,
            chains: [1],
            optionalChains: [42161, 10, 8453, 137, 56, 43114, 999],
            showQrModal: true,
            metadata: {
              name: 'Crowd Perps',
              description: 'Hyperliquid perps with trader calls from X and Telegram.',
              url: window.location.origin,
              icons: [`${window.location.origin}/icon.svg`],
            },
          });
          const accts = (await p.enable()) as string[];
          if (!accts[0]) return 'The wallet shared no account.';
          setExternal(p as unknown as Eip1193, 'walletconnect', accts[0]);
          return null;
        } catch {
          return 'WalletConnect was closed or declined.';
        }
      },
      provider: () => external.current,
      async disconnect() {
        const p = external.current;
        if (source === 'walletconnect') await p?.disconnect?.().catch(() => {});
        setExternal(null, null, null);
      },
    };
  }, [ready, externalAddress, source, wallets, current, hasInjected, injected, injectedName, setExternal, reload, adoptInjected]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useWallet() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useWallet outside WalletProvider');
  return v;
}

export const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
