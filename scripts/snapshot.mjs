// Runs before `next build` (npm "prebuild"). Saves the perp and spot market
// lists and every market's icon into public/, so the first paint needs no API
// call and no third-party image host: the lists come from the same CDN as the
// page, then refresh live from /api/markets.
//
// Never fails the build: if Hyperliquid cannot be reached, the files from the
// last successful run are kept (or the app simply starts empty and loads live).

import { mkdir, readdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const SNAP = path.join(ROOT, 'public', 'snapshot');
const LOGOS = path.join(ROOT, 'public', 'logos');
const INFO = 'https://api.hyperliquid.xyz/info';
const ICON = (name) => `https://app.hyperliquid.xyz/coins/${encodeURIComponent(name)}.svg`;
const MAX_ICON_BYTES = 300_000;

const num = (s) => (s === undefined || s === null || !Number.isFinite(Number(s)) ? null : Number(s));
const change = (mark, prev) => (mark !== null && prev ? ((mark - prev) / prev) * 100 : null);
const safe = (name) => name.replace(/[^A-Za-z0-9_-]/g, '_');

async function info(body) {
  const res = await fetch(INFO, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`Hyperliquid ${res.status}`);
  return res.json();
}

/** Save an SVG icon if the host has one (it answers HTML for unknown coins). */
async function saveIcon(file, url) {
  const out = path.join(LOGOS, `${file}.svg`);
  if (existsSync(out)) return true;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
    const type = res.headers.get('content-type') ?? '';
    if (!res.ok || !type.includes('svg')) return false;
    const text = await res.text();
    // Plain SVG only: no scripts or event handlers in a file we serve ourselves.
    if (text.length > MAX_ICON_BYTES || /<script|\son\w+\s*=|javascript:/i.test(text)) return false;
    await writeFile(out, text);
    return true;
  } catch {
    return false;
  }
}

async function pool(items, n, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: n }, async () => {
      while (i < items.length) {
        const k = i++;
        out[k] = await fn(items[k]);
      }
    }),
  );
  return out;
}

async function main() {
  await mkdir(SNAP, { recursive: true });
  await mkdir(LOGOS, { recursive: true });

  const [[meta, ctxs], [smeta, sctxs]] = await Promise.all([
    info({ type: 'metaAndAssetCtxs' }),
    info({ type: 'spotMetaAndAssetCtxs' }),
  ]);

  // Perps.
  const perps = [];
  meta.universe.forEach((u, i) => {
    if (u.isDelisted) return;
    const c = ctxs[i] ?? {};
    const mark = num(c.markPx);
    perps.push({
      kind: 'perp',
      id: u.name,
      label: u.name,
      base: u.name,
      maxLeverage: u.maxLeverage,
      price: mark,
      change24h: change(mark, num(c.prevDayPx)),
      volume: num(c.dayNtlVlm) ?? 0,
      asset: i,
      wire: u.name,
      szDecimals: u.szDecimals,
      openInterestUsd: num(c.openInterest) !== null && mark !== null ? num(c.openInterest) * mark : null,
      funding: num(c.funding),
      logos: [],
      crowd: null,
    });
  });
  perps.sort((a, b) => b.volume - a.volume);

  // Spot, traded pairs only.
  const tokenName = new Map(smeta.tokens.map((t) => [t.index, t.name]));
  const sctx = new Map(sctxs.map((c) => [c.coin, c]));
  const spots = [];
  for (const u of smeta.universe) {
    const c = sctx.get(u.name);
    const vol = num(c?.dayNtlVlm) ?? 0;
    if (!c || vol <= 0) continue;
    const base = tokenName.get(u.tokens[0]) ?? u.name;
    const quote = tokenName.get(u.tokens[1]) ?? 'USDC';
    const mark = num(c.markPx);
    spots.push({
      kind: 'spot',
      id: String(u.index),
      label: `${base}/${quote}`,
      base,
      maxLeverage: null,
      price: mark,
      change24h: change(mark, num(c.prevDayPx)),
      volume: vol,
      asset: 10000 + u.index,
      wire: u.name,
      szDecimals: smeta.tokens.find((t) => t.index === u.tokens[0])?.szDecimals ?? 0,
      logos: [],
      crowd: null,
    });
  }
  spots.sort((a, b) => b.volume - a.volume);

  // Icons: perps as <coin>.svg, spot as <base>_spot.svg (then <base>.svg).
  const perpOk = await pool(perps, 8, (m) => saveIcon(safe(m.base), ICON(m.base)));
  // Coins the wallet has its own art for use it, so ETH looks the same everywhere.
  const WALLET_ART = { ETH: 'ethereum', BNB: 'smartchain', POL: 'polygon', AVAX: 'avalanchec', HYPE: 'hyperevm', USDC: 'usdc' };
  perps.forEach((m, i) => (m.logos = WALLET_ART[m.base] ? [`/chains/${WALLET_ART[m.base]}.png`] : perpOk[i] ? [`/logos/${safe(m.base)}.svg`] : [ICON(m.base)]));
  const spotOk = await pool(spots, 8, async (m) =>
    (await saveIcon(`${safe(m.base)}_spot`, ICON(`${m.base}_spot`)))
      ? `/logos/${safe(m.base)}_spot.svg`
      : (await saveIcon(safe(m.base), ICON(m.base)))
        ? `/logos/${safe(m.base)}.svg`
        : null,
  );
  spots.forEach((m, i) => (m.logos = spotOk[i] ? [spotOk[i]] : [ICON(`${m.base}_spot`)]));

  // Coins and USDC used on the wallet page.
  await pool(['ETH', 'BNB', 'POL', 'AVAX', 'HYPE', 'USDC'], 6, (c) => saveIcon(c, ICON(c)));

  const at = new Date().toISOString();
  await writeFile(path.join(SNAP, 'perp.json'), JSON.stringify({ at, centaur: 'snapshot', markets: perps }));
  await writeFile(path.join(SNAP, 'spot.json'), JSON.stringify({ at, centaur: 'snapshot', markets: spots }));
  const icons = (await readdir(LOGOS)).filter((f) => f.endsWith('.svg')).length;
  console.log(`snapshot: ${perps.length} perps, ${spots.length} spot pairs, ${icons} icons`);
}

main().catch((e) => {
  console.warn(`snapshot skipped (${e.message}); keeping the previous files`);
});
