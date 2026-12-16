'use client';

import type { CustomToken } from '@/lib/chains';

// Imported ERC-20s, kept in this browser. Only the contract and what the
// chain said about it (symbol, decimals) are stored.

const KEY = 'crowdperps.tokens.v1';
const EVENT = 'crowdperps:tokens';

export function customTokens(): CustomToken[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '[]') as CustomToken[];
    return Array.isArray(raw) ? raw.filter((t) => /^0x[0-9a-fA-F]{40}$/.test(t.contract)) : [];
  } catch {
    return [];
  }
}

const same = (a: CustomToken, b: { chain: string; contract: string }) =>
  a.chain === b.chain && a.contract.toLowerCase() === b.contract.toLowerCase();

export function addToken(t: CustomToken) {
  const list = customTokens().filter((x) => !same(x, t));
  localStorage.setItem(KEY, JSON.stringify([...list, t]));
  window.dispatchEvent(new Event(EVENT));
}

export function removeToken(t: { chain: string; contract: string }) {
  localStorage.setItem(KEY, JSON.stringify(customTokens().filter((x) => !same(x, t))));
  window.dispatchEvent(new Event(EVENT));
}

export function onTokensChange(cb: () => void) {
  window.addEventListener(EVENT, cb);
  return () => window.removeEventListener(EVENT, cb);
}

/** The ?tokens= value for /api/balances. */
export const tokensParam = (list: CustomToken[]) =>
  list.map((t) => `${t.chain}:${t.contract}:${t.decimals}:${encodeURIComponent(t.symbol)}`).join(',');
