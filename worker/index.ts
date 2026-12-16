// Cloudflare Worker: serves the static frontend (Workers Static Assets, the
// Next.js export in ./out) and answers /api/*.
//
// The Centaur key is a Worker secret (`wrangler secret put CENTAUR_API_KEY`)
// and is only ever read here. Answers are cached at the edge with the Cache
// API, so a busy page costs Centaur and Hyperliquid one request per window,
// not one per visitor.

import { centaur } from '../lib/centaur';
import { account, balances, book, listMarkets, marketDetail, parseCustom, priceLine, tokenInfo, type Result } from './api';

export interface Env {
  ASSETS: Fetcher;
  CENTAUR_API_KEY?: string;
}

/** Seconds each answer stays in the edge cache. */
const TTL = { markets: 15, market: 30, account: 10, book: 2, balances: 15 } as const;

const SECURITY_HEADERS: Record<string, string> = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'x-frame-options': 'DENY',
};

function json([status, body]: Result, ttl: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      // Only successful answers are cached.
      'cache-control': status === 200 ? `public, max-age=${ttl}` : 'no-store',
      ...SECURITY_HEADERS,
    },
  });
}

async function cached(req: Request, ctx: ExecutionContext, ttl: number, make: () => Promise<Result>): Promise<Response> {
  const cache = caches.default;
  const key = new Request(new URL(req.url).toString(), { method: 'GET' });
  const hit = await cache.match(key);
  if (hit) return hit;
  const res = json(await make(), ttl);
  if (res.status === 200) ctx.waitUntil(cache.put(key, res.clone()));
  return res;
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);
    const path = url.pathname;

    if (!path.startsWith('/api/')) return env.ASSETS.fetch(req);
    if (req.method !== 'GET') return json([405, { error: 'Method not allowed' }], 0);

    const c = centaur(env.CENTAUR_API_KEY ?? '');
    const kind = url.searchParams.get('kind') === 'spot' ? 'spot' : 'perp';

    if (path === '/api/markets') {
      return cached(req, ctx, TTL.markets, () => listMarkets(c, kind));
    }
    let m = path.match(/^\/api\/market\/([^/]{1,32})$/);
    if (m) {
      const id = decodeURIComponent(m[1]!);
      const range = url.searchParams.get('range') ?? '1W';
      return cached(req, ctx, TTL.market, () => marketDetail(c, id, kind, range));
    }
    m = path.match(/^\/api\/book\/([^/]{1,32})$/);
    if (m) {
      const id = decodeURIComponent(m[1]!);
      return cached(req, ctx, TTL.book, () => book(id, kind));
    }
    m = path.match(/^\/api\/account\/(0x[0-9a-fA-F]{40})$/);
    if (m) {
      return cached(req, ctx, TTL.account, () => account(m![1]!));
    }
    m = path.match(/^\/api\/balances\/(0x[0-9a-fA-F]{40})$/);
    if (m) {
      const custom = parseCustom(url.searchParams.get('tokens'));
      return cached(req, ctx, TTL.balances, () => balances(m![1]!, custom));
    }
    m = path.match(/^\/api\/token\/([a-z]{2,16})\/(0x[0-9a-fA-F]{40})$/);
    if (m) {
      return cached(req, ctx, 3600, () => tokenInfo(m![1]!, m![2]!));
    }
    m = path.match(/^\/api\/candles\/([A-Za-z0-9]{1,20})$/);
    if (m) {
      return cached(req, ctx, 60, () => priceLine(m![1]!, url.searchParams.get('range') ?? '1D'));
    }
    if (path === '/api/health') return json([200, { ok: true, centaur: c.hasKey }], 0);
    return json([404, { error: 'Not found' }], 0);
  },
} satisfies ExportedHandler<Env>;
