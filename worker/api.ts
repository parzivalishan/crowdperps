// The three API endpoints, as plain functions returning [status, body].
// No Next.js and no Node APIs: they run in a Cloudflare Worker.

import {
  cryptoAssetsFor,
  events,
  openPositions,
  positioning,
  posts,
  profileUrl,
  records,
  traders,
  type Centaur,
} from '../lib/centaur';
import {
  COIN_RE,
  RANGES,
  candles,
  iconUrls,
  isScaledTicker,
  markets,
  l2Book,
  spotMarkets,
  spotUnderlying,
} from '../lib/hyperliquid';
import { CHAINS, formatUnits, type BalancesResponse, type Holding } from '../lib/chains';
import type { AccountResponse, Kind, MarketResponse, MarketRow, MarketsResponse, TraderView } from '../lib/types';

export type Result = [status: number, body: unknown];

const HL_DOWN: Result = [502, { error: 'Hyperliquid is not answering' }];
const UNKNOWN: Result = [404, { error: 'Unknown market' }];

/** Markets in the list that get Centaur crowd figures (one request each). */
const CROWD_LIMIT = 25;


const crowdOf = (p: { openLongPositionsCount: number; openShortPositionsCount: number; distinctHoldersCount: number; longPercentage: number | null; totalOpenPositionsCount: number } | undefined) =>
  p && p.totalOpenPositionsCount > 0
    ? { long: p.openLongPositionsCount, short: p.openShortPositionsCount, holders: p.distinctHoldersCount, longPct: p.longPercentage }
    : null;

// ── GET /api/markets?kind=perp|spot ─────────────────────────────────────────

export async function listMarkets(c: Centaur, kind: Kind): Promise<Result> {
  let rows: MarketRow[];
  try {
    rows =
      kind === 'perp'
        ? (await markets()).slice(0, 150).map((m) => ({
            kind,
            id: m.coin,
            label: m.coin,
            base: m.coin,
            maxLeverage: m.maxLeverage,
            price: m.markPx,
            change24h: m.change24h,
            volume: m.dayNtlVlm,
            asset: m.asset,
            wire: m.coin,
            szDecimals: m.szDecimals,
            openInterestUsd: m.openInterest !== null && m.markPx !== null ? m.openInterest * m.markPx : null,
            funding: m.funding,
            logos: iconUrls('perp', m.coin),
            crowd: null,
          }))
        : (await spotMarkets()).slice(0, 150).map((s) => ({
            kind,
            id: String(s.index),
            label: `${s.base}/${s.quote}`,
            base: s.base,
            maxLeverage: null,
            price: s.markPx,
            change24h: s.change24h,
            volume: s.dayNtlVlm,
            asset: s.asset,
            wire: s.wire,
            szDecimals: s.szDecimals,
            logos: iconUrls('spot', s.base),
            crowd: null,
          }));
  } catch {
    return HL_DOWN;
  }

  let status: MarketsResponse['centaur'] = 'ok';
  if (!c.hasKey) {
    status = 'no_key';
  } else {
    try {
      const ticker = (r: MarketRow) => (kind === 'spot' ? spotUnderlying(r.base) : r.base).toUpperCase();
      const tracked = rows.filter((r) => !isScaledTicker(r.base));
      const assets = await cryptoAssetsFor(c, tracked.map(ticker));
      // One Centaur request per asset, and a Worker may make 50 outbound
      // requests on the free plan, and the Centaur key has a small quota: crowd
      // figures for the busiest markets only (each cached for ten minutes).
      const busiest = [...tracked]
        .sort((a, b) => (b.volume ?? 0) - (a.volume ?? 0))
        .map((r) => assets.get(ticker(r))?.id)
        .filter((id): id is number => id !== undefined)
        .slice(0, CROWD_LIMIT);
      const crowd = new Map((await positioning(c, busiest)).map((p) => [p.assetId, p]));
      for (const r of tracked) {
        const a = assets.get(ticker(r));
        if (!a) continue;
        if (a.logoUrl) r.logos.push(a.logoUrl);
        r.crowd = crowdOf(crowd.get(a.id));
      }
    } catch {
      status = 'error';
    }
  }
  const body: MarketsResponse = { markets: rows, centaur: status };
  return [200, body];
}

// ── GET /api/market/:id?kind=perp|spot&range=1D|1W|1M|3M ────────────────────

interface Resolved {
  wire: string;
  label: string;
  coin: string;
  ticker: string;
  markPx: number | null;
  change24h: number | null;
  maxLeverage: number | null;
  stats: MarketResponse['stats'];
  trade: MarketResponse['trade'];
}

/** The Hyperliquid wire name for a market id, or null when it is not listed. */
async function wireFor(id: string, kind: Kind): Promise<string | null> {
  if (kind === 'spot') {
    if (!/^\d{1,6}$/.test(id)) return null;
    return (await spotMarkets()).find((m) => String(m.index) === id)?.wire ?? null;
  }
  if (!COIN_RE.test(id)) return null;
  return (await markets()).some((m) => m.coin === id) ? id : null;
}

// ── GET /api/book/:id?kind=perp|spot ────────────────────────────────────────

export async function book(id: string, kind: Kind): Promise<Result> {
  try {
    const wire = await wireFor(id, kind);
    if (!wire) return UNKNOWN;
    return [200, await l2Book(wire)];
  } catch {
    return HL_DOWN;
  }
}

export async function marketDetail(c: Centaur, id: string, kind: Kind, rangeKey: string): Promise<Result> {
  const range = RANGES[rangeKey];
  if (!range || !COIN_RE.test(id)) return [400, { error: 'Unknown market' }];

  // Only markets Hyperliquid lists, matched exactly. Spot is by universe index.
  let market: Resolved | undefined;
  try {
    if (kind === 'spot') {
      const s = /^\d{1,6}$/.test(id) ? (await spotMarkets()).find((m) => String(m.index) === id) : undefined;
      if (s) market = { wire: s.wire, label: `${s.base}/${s.quote}`, coin: s.base, ticker: spotUnderlying(s.base), markPx: s.markPx, change24h: s.change24h, maxLeverage: null, stats: { volume: s.dayNtlVlm, oraclePx: null, funding: null, openInterest: null }, trade: { asset: s.asset, szDecimals: s.szDecimals, wire: s.wire } };
    } else {
      const m = (await markets()).find((x) => x.coin === id);
      if (m) market = { wire: m.coin, label: m.coin, coin: m.coin, ticker: m.coin, markPx: m.markPx, change24h: m.change24h, maxLeverage: m.maxLeverage, stats: { volume: m.dayNtlVlm, oraclePx: m.oraclePx, funding: m.funding, openInterest: m.openInterest }, trade: { asset: m.asset, szDecimals: m.szDecimals, wire: m.coin } };
    }
  } catch {
    return HL_DOWN;
  }
  if (!market) return UNKNOWN;

  const end = new Date();
  const start = new Date(end.getTime() - range.days * 86_400_000);
  let series;
  try {
    series = await candles(market.wire, range.interval, start, end);
  } catch {
    return HL_DOWN;
  }

  const body: MarketResponse = {
    kind,
    id,
    label: market.label,
    coin: market.coin,
    range: rangeKey,
    barSeconds: range.seconds,
    candles: series.map((s) => ({ time: s.time, value: s.close })),
    price: market.markPx,
    change24h: market.change24h,
    maxLeverage: market.maxLeverage,
    logos: iconUrls(kind, market.coin),
    stats: market.stats,
    trade: market.trade,
    centaur: 'ok',
    coverage: null,
    calls: [],
    open: [],
    traders: {},
    posts: {},
    crowd: null,
  };

  if (!c.hasKey) return [200, { ...body, centaur: 'no_key' }];
  if (isScaledTicker(market.ticker)) return [200, { ...body, centaur: 'not_tracked' }];

  try {
    const asset = (await cryptoAssetsFor(c, [market.ticker])).get(market.ticker.toUpperCase());
    if (!asset) return [200, { ...body, centaur: 'not_tracked' }];
    if (asset.logoUrl) body.logos.push(asset.logoUrl);

    const first = series[0]?.time;
    const evStart = first ? new Date(first * 1000) : start;
    const [evs, open, crowd] = await Promise.all([
      events(c, asset.id, evStart, end),
      openPositions(c, asset.id),
      positioning(c, [asset.id]),
    ]);
    body.coverage = { start: evStart.toISOString(), end: end.toISOString() };
    body.calls = evs.map((e) => ({
      id: e.id,
      time: Math.floor(Date.parse(e.timeOfEvent) / 1000),
      type: e.type,
      direction: e.direction,
      price: e.price,
      inferred: e.assumed,
      retrospective: e.retrospective,
      traderId: e.traderId,
      messageId: e.messageId,
    }));
    body.open = open
      .map((p) => ({ id: p.id, direction: p.direction, openAt: p.openAt, openPrice: p.openPrice, returnPct: p.currentReturnPercentage, traderId: p.traderId }))
      .sort((a, b) => Date.parse(b.openAt) - Date.parse(a.openAt));
    body.crowd = crowdOf(crowd[0]);

    const ids = [...body.calls.map((x) => x.traderId), ...body.open.map((o) => o.traderId)];
    const newest = [...body.calls].sort((a, b) => b.time - a.time).map((x) => x.messageId).filter((m): m is string => !!m);
    if (ids.length > 0) {
      const [who, rec, src] = await Promise.all([traders(c, ids), records(c, ids), posts(c, newest).catch(() => [])]);
      for (const m of src) {
        const pv = m.source?.preview;
        if (!pv || !m.source) continue;
        const img = pv.attachments?.find((a) => a.type === 'image' && /^https:\/\//.test(a.url))?.url ?? null;
        body.posts[m.id] = {
          platform: m.source.platform,
          text: pv.text ? plainText(pv.text).slice(0, 600) : null,
          url: pv.url && /^https:\/\/(x\.com|twitter\.com|t\.me)\//.test(pv.url) ? pv.url : null,
          writtenAt: pv.writtenAt,
          image: img,
        };
      }
      for (const tid of new Set(ids)) {
        const t = who.get(tid);
        const r = rec.get(tid);
        const view: TraderView = {
          id: tid,
          name: t?.source?.displayName || t?.name || `Trader ${tid}`,
          handle: t?.source?.handle ?? null,
          platform: t?.source?.platform ?? null,
          avatarUrl: t?.avatarUrl ?? t?.source?.avatarUrl ?? null,
          profileUrl: profileUrl(t),
          winRate30d: r?.winRate30d ?? null,
          avgReturn30d: r?.avgReturn30d ?? null,
          positions30d: r?.positions30d ?? 0,
        };
        body.traders[tid] = view;
      }
    }
  } catch {
    body.centaur = 'error';
  }
  return [200, body];
}

// ── GET /api/account/:address ───────────────────────────────────────────────

export async function account(address: string): Promise<Result> {
  if (!/^0x[0-9a-fA-F]{40}$/.test(address)) return [400, { error: 'Not an address' }];
  try {
    const res = await fetch('https://api.hyperliquid.xyz/info', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ type: 'clearinghouseState', user: address }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return HL_DOWN;
    const s = (await res.json()) as {
      marginSummary?: { accountValue?: string };
      withdrawable?: string;
      assetPositions?: { position: { coin: string; szi: string; entryPx?: string | null; liquidationPx?: string | null; unrealizedPnl?: string; returnOnEquity?: string; leverage?: { value?: number } } }[];
    };
    const n = (v: string | null | undefined) => (v == null || !Number.isFinite(Number(v)) ? null : Number(v));
    const body: AccountResponse = {
      address,
      accountValue: n(s.marginSummary?.accountValue) ?? 0,
      withdrawable: n(s.withdrawable) ?? 0,
      positions: (s.assetPositions ?? []).map(({ position: p }) => ({
        coin: p.coin,
        size: n(p.szi) ?? 0,
        entryPx: n(p.entryPx),
        liqPx: n(p.liquidationPx),
        pnl: n(p.unrealizedPnl) ?? 0,
        roe: (n(p.returnOnEquity) ?? 0) * 100,
        leverage: p.leverage?.value ?? 0,
      })),
    };
    return [200, body];
  } catch {
    return HL_DOWN;
  }
}

// ── GET /api/balances/:address ──────────────────────────────────────────────
// Native coin and USDC on each EVM network, valued at Hyperliquid mid prices.
// A network that does not answer is reported as failed, never as zero, and
// the total says it is partial.


async function rpcOnce(url: string, method: string, params: unknown[]): Promise<string> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    signal: AbortSignal.timeout(6000),
  });
  const body = (await res.json()) as { result?: string; error?: unknown };
  if (!res.ok || typeof body.result !== 'string') throw new Error('rpc');
  return body.result;
}

/** The RPC that answered last, per network, tried first next time (per isolate). */
const lastGood = new Map<string, string>();

/** Ask the network's RPCs in turn until one answers. */
async function rpc(urls: string | string[], method: string, params: unknown[]): Promise<string> {
  const list = typeof urls === 'string' ? [urls] : urls;
  const key = list[0] ?? '';
  const first = lastGood.get(key);
  const order = first ? [first, ...list.filter((u) => u !== first)] : list;
  let err: unknown = null;
  for (const url of order) {
    try {
      const r = await rpcOnce(url, method, params);
      lastGood.set(key, url);
      return r;
    } catch (e) {
      err = e;
    }
  }
  throw err ?? new Error('rpc');
}


// ── Token metadata (ERC-20) ─────────────────────────────────────────────────

/** Decode an ABI `string` return, or a legacy `bytes32` one (MKR-style). */
function abiString(hex: string): string {
  const h = hex.replace(/^0x/, '');
  const bytes = (x: string) => new Uint8Array((x.match(/../g) ?? []).map((b) => parseInt(b, 16)));
  try {
    if (h.length === 64) return new TextDecoder().decode(bytes(h)).replace(/\0+$/, '');
    const len = parseInt(h.slice(64, 128), 16);
    if (!Number.isFinite(len) || len > 256) return '';
    return new TextDecoder().decode(bytes(h.slice(128, 128 + len * 2)));
  } catch {
    return '';
  }
}

/** Post text as plain text: links and tags dropped to their text, entities decoded. */
const plainText = (s: string) =>
  s
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();

const clean = (s: string, max: number) => s.replace(/[^\p{L}\p{N} ._$+-]/gu, '').trim().slice(0, max);

export async function tokenInfo(chainId: string, contract: string): Promise<Result> {
  const chain = CHAINS.find((c) => c.id === chainId);
  if (!chain || !/^0x[0-9a-fA-F]{40}$/.test(contract)) return [400, { error: 'Unknown network or address' }];
  try {
    const call = (data: string) => rpc(chain.rpcs, 'eth_call', [{ to: contract, data }, 'latest']);
    const code = await rpc(chain.rpcs, 'eth_getCode', [contract, 'latest']);
    if (code === '0x') return [404, { error: `No contract at this address on ${chain.name}.` }];
    const [sym, name, dec] = await Promise.all([
      call('0x95d89b41').catch(() => '0x'),
      call('0x06fdde03').catch(() => '0x'),
      call('0x313ce567').catch(() => '0x'),
    ]);
    const decimals = dec === '0x' ? NaN : Number(BigInt(dec));
    const symbol = clean(abiString(sym), 16);
    if (!symbol || !Number.isInteger(decimals) || decimals < 0 || decimals > 36) {
      return [422, { error: 'That contract does not look like an ERC-20 token.' }];
    }
    return [200, { chain: chain.id, contract, symbol, name: clean(abiString(name), 48) || symbol, decimals }];
  } catch {
    return [502, { error: `${chain.name} is not answering.` }];
  }
}

/** Parse `chain:0xcontract:decimals:SYMBOL` items (max 30) from ?tokens=. */
export function parseCustom(param: string | null): { chain: string; contract: string; decimals: number; symbol: string }[] {
  if (!param) return [];
  const out = [];
  for (const item of param.split(',').slice(0, 30)) {
    const [chain, contract, dec, sym] = item.split(':');
    const decimals = Number(dec);
    if (!chain || !CHAINS.some((c) => c.id === chain)) continue;
    if (!contract || !/^0x[0-9a-fA-F]{40}$/.test(contract)) continue;
    if (!Number.isInteger(decimals) || decimals < 0 || decimals > 36) continue;
    out.push({ chain, contract, decimals, symbol: clean(sym ?? '', 16) || 'TOKEN' });
  }
  return out;
}

export async function balances(address: string, custom: ReturnType<typeof parseCustom> = []): Promise<Result> {
  if (!/^0x[0-9a-fA-F]{40}$/.test(address)) return [400, { error: 'Not an address' }];
  // Mark price and the price 24 h ago, from Hyperliquid's perp contexts, for
  // each coin's value and its 24 h change.
  const priceP = markets()
    .then((ms) => new Map(ms.map((m) => [m.coin, { px: m.markPx, prev: m.prevDayPx }])))
    .catch(() => new Map<string, { px: number | null; prev: number | null }>());
  const holder = address.toLowerCase().slice(2).padStart(64, '0');
  const failed: string[] = [];

  const perChain = await Promise.all(
    CHAINS.map(async (chain) => {
      try {
        const extra = custom
          .filter((x) => x.chain === chain.id && !chain.tokens.some((t) => t.contract?.toLowerCase() === x.contract.toLowerCase()))
          .map((x) => ({ symbol: x.symbol, name: x.symbol, decimals: x.decimals, contract: x.contract as `0x${string}`, priceTicker: null, icon: '', custom: true }));
        const list = [...chain.tokens, ...extra];
        const raws = await Promise.all(
          list.map((t) =>
            t.contract
              ? rpc(chain.rpcs, 'eth_call', [{ to: t.contract, data: `0x70a08231${holder}` }, 'latest'])
              : rpc(chain.rpcs, 'eth_getBalance', [address, 'latest']),
          ),
        );
        return list.map((t, i) => ({ chain, t, raw: BigInt(raws[i] === '0x' ? '0x0' : raws[i]!) }));
      } catch {
        failed.push(chain.id);
        return chain.tokens.map((t) => ({ chain, t, raw: null as bigint | null }));
      }
    }),
  );

  const prices = await priceP;
  const holdings: Holding[] = [];
  let total = 0;
  let prevTotal = 0;
  for (const { chain, t, raw } of perChain.flat()) {
    if (raw === null) {
      holdings.push({ chain: chain.id, symbol: t.symbol, name: t.name, decimals: t.decimals, contract: t.contract, amount: '0', usd: null, price: null, change24h: null, priceTicker: t.priceTicker, error: true });
      continue;
    }
    const amount = formatUnits(raw, t.decimals);
    // USDC at 1; an imported token has no price here, so no dollar value.
    const isCustom = 'custom' in t;
    const quote = t.priceTicker ? prices.get(t.priceTicker) : undefined;
    const px = isCustom ? null : t.priceTicker === null ? 1 : (quote?.px ?? null);
    const change = isCustom || t.priceTicker === null ? (isCustom ? null : 0) : quote?.px && quote.prev ? ((quote.px - quote.prev) / quote.prev) * 100 : null;
    const usd = px === null ? null : Number(amount) * px;
    if (usd !== null) {
      total += usd;
      if (change !== null) prevTotal += usd / (1 + change / 100);
      else prevTotal += usd;
    }
    holdings.push({
      chain: chain.id, symbol: t.symbol, name: t.name, decimals: t.decimals, contract: t.contract,
      amount, usd, price: px, change24h: change, priceTicker: isCustom ? null : t.priceTicker,
      ...(isCustom ? { custom: true } : {}),
    });
  }
  const body: BalancesResponse = { address, holdings, totalUsd: total, change24h: prevTotal > 0 ? ((total - prevTotal) / prevTotal) * 100 : null, failed };
  return [200, body];
}

// ── GET /api/candles/:coin?range=1D|1W|1M|3M ────────────────────────────────
// Closes only, for an asset page's price line.

export async function priceLine(coin: string, rangeKey: string): Promise<Result> {
  const range = RANGES[rangeKey];
  if (!range || !COIN_RE.test(coin)) return [400, { error: 'Unknown market' }];
  try {
    if (!(await markets()).some((m) => m.coin === coin)) return UNKNOWN;
    const end = new Date();
    const series = await candles(coin, range.interval, new Date(end.getTime() - range.days * 86_400_000), end);
    return [200, { coin, range: rangeKey, barSeconds: range.seconds, candles: series.map((c) => ({ time: c.time, value: c.close })) }];
  } catch {
    return HL_DOWN;
  }
}
