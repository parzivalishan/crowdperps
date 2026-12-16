// Development only (see pageExtensions in next.config.ts): answers /api/*
// with the same functions the Cloudflare Worker uses, so `next dev` works
// without wrangler. Never part of the production build.

import { centaur } from '@/lib/centaur';
import { account, balances, book, listMarkets, marketDetail, parseCustom, priceLine, tokenInfo, type Result } from '@/worker/api';

const send = ([status, body]: Result) => Response.json(body, { status });

export async function GET(req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  const url = new URL(req.url);
  const c = centaur(process.env.CENTAUR_API_KEY ?? '');
  const kind = url.searchParams.get('kind') === 'spot' ? 'spot' : 'perp';
  const [head, arg] = path;
  if (head === 'markets' && path.length === 1) return send(await listMarkets(c, kind));
  if (head === 'market' && arg && path.length === 2) {
    return send(await marketDetail(c, arg, kind, url.searchParams.get('range') ?? '1W'));
  }
  if (head === 'account' && arg && path.length === 2) return send(await account(arg));
  if (head === 'balances' && arg && path.length === 2) return send(await balances(arg, parseCustom(url.searchParams.get('tokens'))));
  if (head === 'token' && path.length === 3) return send(await tokenInfo(path[1]!, path[2]!));
  if (head === 'book' && arg && path.length === 2) return send(await book(arg, kind));
  if (head === 'candles' && arg && path.length === 2) return send(await priceLine(arg, url.searchParams.get('range') ?? '1D'));
  if (head === 'health') return send([200, { ok: true, centaur: c.hasKey }]);
  return send([404, { error: 'Not found' }]);
}
