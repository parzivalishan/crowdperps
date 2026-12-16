// Hyperliquid's public info endpoint. No key, no signing: this app only reads.

const INFO = 'https://api.hyperliquid.xyz/info';

async function info<T>(body: unknown): Promise<T> {
  const res = await fetch(INFO, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Hyperliquid answered ${res.status}`);
  return (await res.json()) as T;
}

export interface Market {
  coin: string;
  maxLeverage: number;
  markPx: number | null;
  prevDayPx: number | null;
  dayNtlVlm: number;
  change24h: number | null;
  oraclePx: number | null;
  /** Hourly funding rate, as a fraction (0.0000125 = 0.00125%/h). */
  funding: number | null;
  /** Open interest in coins. */
  openInterest: number | null;
  /** The order's `a`: index in the perp universe (delisted ones count). */
  asset: number;
  szDecimals: number;
}

type Meta = [
  { universe: { name: string; maxLeverage: number; szDecimals: number; isDelisted?: boolean }[] },
  { markPx?: string; prevDayPx?: string; dayNtlVlm?: string; oraclePx?: string; funding?: string; openInterest?: string }[],
];

const num = (s: string | undefined) => {
  const n = Number(s);
  return s === undefined || !Number.isFinite(n) ? null : n;
};

/** Every live market on Hyperliquid's main dex, busiest first. */
export async function markets(): Promise<Market[]> {
  const [meta, ctxs] = await info<Meta>({ type: 'metaAndAssetCtxs' });
  const out: Market[] = [];
  meta.universe.forEach((u, i) => {
    if (u.isDelisted) return;
    const c = ctxs[i] ?? {};
    const mark = num(c.markPx);
    const prev = num(c.prevDayPx);
    out.push({
      coin: u.name,
      maxLeverage: u.maxLeverage,
      markPx: mark,
      prevDayPx: prev,
      dayNtlVlm: num(c.dayNtlVlm) ?? 0,
      change24h: mark !== null && prev ? ((mark - prev) / prev) * 100 : null,
      oraclePx: num(c.oraclePx),
      funding: num(c.funding),
      openInterest: num(c.openInterest),
      asset: i,
      szDecimals: u.szDecimals,
    });
  });
  return out.sort((a, b) => b.dayNtlVlm - a.dayNtlVlm);
}

export type Interval = '15m' | '1h' | '4h';

export const RANGES: Record<string, { interval: Interval; days: number; seconds: number }> = {
  '1D': { interval: '15m', days: 1, seconds: 900 },
  '1W': { interval: '1h', days: 7, seconds: 3600 },
  '1M': { interval: '4h', days: 30, seconds: 14400 },
  // Centaur serves at most 90 days of events per request.
  '3M': { interval: '4h', days: 90, seconds: 14400 },
};

export interface Candle {
  time: number; // UTC seconds, bar open
  close: number;
}

export async function candles(coin: string, interval: Interval, start: Date, end: Date): Promise<Candle[]> {
  const rows = await info<{ t: number; c: string }[]>(
    {
      type: 'candleSnapshot',
      req: { coin, interval, startTime: start.getTime(), endTime: end.getTime() },
    });
  const out: Candle[] = [];
  for (const r of rows) {
    const c = Number(r.c);
    if (Number.isFinite(c)) out.push({ time: Math.floor(r.t / 1000), close: c });
  }
  return out;
}

/** Hyperliquid tickers that name a 1000x unit (kPEPE) are not the coin itself. */
export const isScaledTicker = (coin: string) => /^k[A-Z]/.test(coin);

export const COIN_RE = /^[A-Za-z0-9]{1,20}$/;

// ── Spot ────────────────────────────────────────────────────────────────────

export interface SpotMarket {
  /** The spot universe index; the app's URL id. */
  index: number;
  /** What the info endpoint calls it for candles: "PURR/USDC" or "@107". */
  wire: string;
  base: string;
  quote: string;
  markPx: number | null;
  dayNtlVlm: number;
  change24h: number | null;
  /** The order's `a`: 10000 + index. */
  asset: number;
  /** The base token's lot size. */
  szDecimals: number;
}

type SpotMeta = [
  {
    tokens: { index: number; name: string; szDecimals: number }[];
    universe: { name: string; index: number; tokens: [number, number] }[];
  },
  { coin: string; markPx?: string; prevDayPx?: string; dayNtlVlm?: string }[],
];

/** Every spot pair with trading in the last day, busiest first. */
export async function spotMarkets(): Promise<SpotMarket[]> {
  const [meta, ctxs] = await info<SpotMeta>({ type: 'spotMetaAndAssetCtxs' });
  const tokenName = new Map(meta.tokens.map((t) => [t.index, t.name]));
  const tokenSz = new Map(meta.tokens.map((t) => [t.index, t.szDecimals]));
  const ctxByCoin = new Map(ctxs.map((c) => [c.coin, c]));
  const out: SpotMarket[] = [];
  for (const u of meta.universe) {
    const c = ctxByCoin.get(u.name);
    const vol = num(c?.dayNtlVlm) ?? 0;
    if (!c || vol <= 0) continue;
    const mark = num(c.markPx);
    const prev = num(c.prevDayPx);
    out.push({
      index: u.index,
      wire: u.name,
      base: tokenName.get(u.tokens[0]) ?? u.name,
      quote: tokenName.get(u.tokens[1]) ?? 'USDC',
      markPx: mark,
      dayNtlVlm: vol,
      change24h: mark !== null && prev ? ((mark - prev) / prev) * 100 : null,
      asset: 10000 + u.index,
      szDecimals: tokenSz.get(u.tokens[0]) ?? 0,
    });
  }
  return out.sort((a, b) => b.dayNtlVlm - a.dayNtlVlm);
}

/**
 * The coin a spot token stands for, for matching trader calls. Only the
 * wrapped majors are mapped; anything else is its own ticker.
 */
const WRAPPED: Record<string, string> = { UBTC: 'BTC', UETH: 'ETH', USOL: 'SOL', UFART: 'FARTCOIN', UPUMP: 'PUMP' };
export const spotUnderlying = (base: string) => WRAPPED[base] ?? base;

/**
 * Icon candidates for a market, tried in order: the copy saved at build time
 * (scripts/snapshot.mjs, served from this site), then Hyperliquid's own.
 */
const WALLET_ART: Record<string, string> = { ETH: 'ethereum', BNB: 'smartchain', POL: 'polygon', AVAX: 'avalanchec', HYPE: 'hyperevm', USDC: 'usdc' };

export function iconUrls(kind: 'perp' | 'spot', coin: string): string[] {
  const own = WALLET_ART[coin.toUpperCase()];
  if (own) return [`/chains/${own}.png`];
  const c = encodeURIComponent(coin);
  const f = coin.replace(/[^A-Za-z0-9_-]/g, '_');
  return kind === 'spot'
    ? [`/logos/${f}_spot.svg`, `/logos/${f}.svg`, `https://app.hyperliquid.xyz/coins/${c}_spot.svg`, `https://app.hyperliquid.xyz/coins/${c}.svg`]
    : [`/logos/${f}.svg`, `https://app.hyperliquid.xyz/coins/${c}.svg`];
}

// ── Order book ──────────────────────────────────────────────────────────────

export interface BookLevel {
  px: number;
  sz: number;
  n: number;
}

/** The top of the L2 book for [wire] (a perp coin, or a spot pair's wire name). */
export async function l2Book(wire: string, depth = 14): Promise<{ bids: BookLevel[]; asks: BookLevel[]; time: number }> {
  const r = await info<{ levels: [{ px: string; sz: string; n: number }[], { px: string; sz: string; n: number }[]]; time: number }>({
    type: 'l2Book',
    coin: wire,
  });
  const side = (l: { px: string; sz: string; n: number }[]) =>
    l.slice(0, depth).map((x) => ({ px: Number(x.px), sz: Number(x.sz), n: x.n }));
  return { bids: side(r.levels[0] ?? []), asks: side(r.levels[1] ?? []), time: r.time };
}
