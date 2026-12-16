'use client';

import { useEffect, useState } from 'react';
import { load, peek, subscribe } from '@/lib/cache';
import type { AccountResponse } from '@/lib/types';
import { useWallet } from './WalletProvider';

const fetchAccount = (address: string, fresh: boolean) =>
  load<AccountResponse>(
    `hl:${address.toLowerCase()}`,
    async () => {
      // A fresh read skips the edge cache (it keeps the account for 10 s).
      const r = await fetch(`/api/account/${address}${fresh ? `?r=${Date.now()}` : ''}`);
      return r.ok ? ((await r.json()) as AccountResponse) : null;
    },
    15_000,
    fresh,
  );

/** Read the account now, e.g. right after an order fills or a position closes. */
export const refreshAccount = (address: string | null) => (address ? fetchAccount(address, true) : Promise.resolve());

/** The connected address's Hyperliquid account, shared across the tab, every 20 s. */
export function useAccount() {
  const { address } = useWallet();
  const key = address ? `hl:${address.toLowerCase()}` : '';
  const [account, setAccount] = useState<AccountResponse | null>(() => (address ? peek<AccountResponse>(key) : null));
  useEffect(() => {
    if (!address) {
      setAccount(null);
      return;
    }
    setAccount(peek<AccountResponse>(key));
    const off = subscribe(key, () => setAccount(peek<AccountResponse>(key)));
    const read = () => fetchAccount(address, false);
    read();
    const t = setInterval(() => document.visibilityState === 'visible' && read(), 20_000);
    return () => {
      off();
      clearInterval(t);
    };
  }, [address, key]);
  return account;
}
