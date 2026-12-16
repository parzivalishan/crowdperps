'use client';

// A small shared cache for public reads (balances, the Hyperliquid account,
// markets). One copy per key for the whole tab, so every component that asks
// for the same thing sees the same value, and moving between pages shows the
// last value at once instead of a blank list. Mirrored into sessionStorage
// so a reload paints from it too. Never holds a secret.

type Entry<T> = { value: T | null; at: number; subs: Set<() => void>; inflight: Promise<void> | null };

const store = new Map<string, Entry<unknown>>();
const PREFIX = 'crowdperps.cache.v1:';

function entry<T>(key: string): Entry<T> {
  let e = store.get(key) as Entry<T> | undefined;
  if (!e) {
    let value: T | null = null;
    let at = 0;
    try {
      const raw = sessionStorage.getItem(PREFIX + key);
      if (raw) ({ value, at } = JSON.parse(raw) as { value: T; at: number });
    } catch {
      // Unreadable: start empty.
    }
    e = { value, at, subs: new Set(), inflight: null };
    store.set(key, e as Entry<unknown>);
  }
  return e;
}

export function peek<T>(key: string): T | null {
  return typeof window === 'undefined' ? null : entry<T>(key).value;
}

export function subscribe(key: string, cb: () => void) {
  const e = entry(key);
  e.subs.add(cb);
  return () => e.subs.delete(cb);
}

/** Fetch [key] unless it is fresher than [maxAgeMs]; concurrent calls share one request. */
export function load<T>(key: string, fetcher: () => Promise<T | null>, maxAgeMs: number, force = false): Promise<void> {
  const e = entry<T>(key);
  if (!force && e.value !== null && Date.now() - e.at < maxAgeMs) return Promise.resolve();
  if (e.inflight) return e.inflight;
  e.inflight = fetcher()
    .then((v) => {
      // A failed read keeps what is on screen rather than blanking it.
      if (v === null) return;
      e.value = v;
      e.at = Date.now();
      try {
        sessionStorage.setItem(PREFIX + key, JSON.stringify({ value: v, at: e.at }));
      } catch {
        // Storage full or disabled: memory still works.
      }
      e.subs.forEach((s) => s());
    })
    .catch(() => {})
    .finally(() => {
      e.inflight = null;
    });
  return e.inflight;
}

/** Remember a small UI choice for this tab (selected asset, tab, range). */
export function remember(key: string, value: string) {
  try {
    sessionStorage.setItem(`crowdperps.ui:${key}`, value);
  } catch {}
}

export function recall(key: string): string | null {
  try {
    return sessionStorage.getItem(`crowdperps.ui:${key}`);
  } catch {
    return null;
  }
}
