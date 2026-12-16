// What the app's own API routes return to the browser.

export type Kind = 'perp' | 'spot';

export interface MarketRow {
  kind: Kind;
  /** URL id: the coin for a perp ("BTC"), the spot index for a pair ("107"). */
  id: string;
  /** "BTC", or "HYPE/USDC" for a spot pair. */
  label: string;
  /** The coin, for search and the icon. */
  base: string;
  maxLeverage: number | null;
  price: number | null;
  change24h: number | null;
  volume: number;
  /** What an order on this market needs. */
  asset?: number;
  wire?: string;
  szDecimals?: number;
  /** Perps only: open interest in USD and the hourly funding rate (fraction). */
  openInterestUsd?: number | null;
  funding?: number | null;
  /** Icon candidates, tried in order. */
  logos: string[];
  /** Null when Centaur tracks no asset for this coin. */
  crowd: {
    long: number;
    short: number;
    holders: number;
    longPct: number | null;
  } | null;
}

export interface MarketsResponse {
  markets: MarketRow[];
  /** 'snapshot' while showing the list saved at build time. */
  centaur: 'ok' | 'no_key' | 'error' | 'snapshot';
}

export interface TraderView {
  id: number;
  name: string;
  handle: string | null;
  platform: 'X' | 'TELEGRAM' | null;
  avatarUrl: string | null;
  profileUrl: string | null;
  winRate30d: number | null;
  avgReturn30d: number | null;
  positions30d: number;
}

export interface CallMarker {
  id: number;
  time: number; // UTC seconds
  type: 'open' | 'close' | 'increase' | 'decrease';
  direction: 'long' | 'short';
  price: number | null;
  inferred: boolean;
  retrospective: boolean;
  traderId: number;
  /** Key into MarketResponse.posts when the source post is public. */
  messageId?: string | null;
}

/** The post (tweet or Telegram message) behind a call. */
export interface Post {
  platform: 'X' | 'TELEGRAM';
  text: string | null;
  url: string | null;
  writtenAt: string;
  image: string | null;
}

export interface OpenCall {
  id: number;
  direction: 'long' | 'short';
  openAt: string;
  openPrice: number | null;
  returnPct: number | null;
  traderId: number;
}

export interface MarketResponse {
  kind: Kind;
  id: string;
  label: string;
  /** The coin on Hyperliquid's account side (perp coin, or spot base). */
  coin: string;
  range: string;
  barSeconds: number;
  candles: { time: number; value: number }[];
  price: number | null;
  change24h: number | null;
  maxLeverage: number | null;
  logos: string[];
  /** What an order needs: asset id, lot size, and the name candles/books use. */
  trade: { asset: number; szDecimals: number; wire: string };
  /** Perp-only figures; null on spot. */
  stats: {
    volume: number;
    oraclePx: number | null;
    funding: number | null;
    openInterest: number | null;
  };
  centaur: 'ok' | 'no_key' | 'not_tracked' | 'error';
  coverage: { start: string; end: string } | null;
  calls: CallMarker[];
  open: OpenCall[];
  traders: Record<number, TraderView>;
  /** Source posts for the newest calls, by message ID. */
  posts: Record<string, Post>;
  crowd: MarketRow['crowd'];
}

export interface AccountPosition {
  coin: string;
  size: number;
  entryPx: number | null;
  liqPx: number | null;
  pnl: number;
  roe: number;
  leverage: number;
}

export interface AccountResponse {
  address: string;
  accountValue: number;
  withdrawable: number;
  positions: AccountPosition[];
}

export interface BookResponse {
  bids: { px: number; sz: number; n: number }[];
  asks: { px: number; sz: number; n: number }[];
  time: number;
}
