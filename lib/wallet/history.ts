'use client';

// Sends made from this browser, newest first, so the asset page can show its
// recent activity and Send can offer recent recipients. Public data only.

const KEY = 'crowdperps.history.v1';
const EVENT = 'crowdperps:history';
const MAX = 100;

export interface SentTx {
  hash: string;
  chain: string;
  symbol: string;
  contract: string | null;
  amount: string;
  from: string;
  to: string;
  at: number;
}

export function history(): SentTx[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]') as SentTx[];
    return Array.isArray(v) ? v.filter((t) => /^0x[0-9a-fA-F]{64}$/.test(t.hash)) : [];
  } catch {
    return [];
  }
}

export function record(t: SentTx) {
  localStorage.setItem(KEY, JSON.stringify([t, ...history().filter((x) => x.hash !== t.hash)].slice(0, MAX)));
  window.dispatchEvent(new Event(EVENT));
}

export function onHistoryChange(cb: () => void) {
  window.addEventListener(EVENT, cb);
  return () => window.removeEventListener(EVENT, cb);
}

/** Addresses this wallet sent to, most recent first, without repeats. */
export function recentRecipients(from: string, limit = 5): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const t of history()) {
    if (t.from.toLowerCase() !== from.toLowerCase()) continue;
    const k = t.to.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(t.to);
    if (out.length >= limit) break;
  }
  return out;
}
