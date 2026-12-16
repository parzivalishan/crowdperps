# Crowd Perps

**Live:** https://crowdperps.crypticishan.workers.dev · **Demo video:** [docs/crowdperps-demo.mp4](docs/crowdperps-demo.mp4) (2:18, 1080p, with sound)

Trade Hyperliquid next to what real traders are calling. Built on the
[Centaur](https://www.centaur.io) API for the Centaur Builder Challenge.

![A market: chart with trader avatars, order book and ticket](docs/market.png)

- **Markets:** every Hyperliquid perp and spot pair with price, volume, open
  interest, funding and the trader crowd (how many tracked traders are long
  or short). Sort or filter by it: Most called, Crowd long, Crowd short.
- **Calls on the chart:** each trader call sits on the chart as the trader's
  avatar (their X or Telegram photo), at the price and time of the post.
  Hover it for the post itself (text, image, link), what they did, and their
  30-day win rate. Crowded charts fold nearby calls into "+n".
- **Copy a call:** one click puts the side into the order ticket and fills
  the take-profit and stop-loss written in the post ("TP 43500 / SL 45700").
  Margin and leverage are yours. Entry, TP and SL go out as one Hyperliquid
  order.
- **Trade:** perps (market or limit, margin in USDC, leverage) and spot. The
  ticket shows order value, margin, size, estimated liquidation and fee
  before you sign. Positions with Close, open orders with Cancel and Cancel
  all, spot balances.
- **Fund:** deposit USDC from Arbitrum to Hyperliquid's bridge, and
  withdraw back, from the ticket.
- **Wallet:** create (24 words), import a phrase or key, connect any
  browser wallet installed (listed by name and icon, EIP-6963) or
  WalletConnect. Several wallets and accounts, every asset on 14 EVM
  networks, send, receive with QR, import custom tokens. Keys live under
  Security.
- **Terms:** shown on first open; nothing can be used until they are
  accepted. Full text at `/terms`.

| Markets | A trader's post on the chart |
|---|---|
| ![Markets list](docs/markets.png) | ![Post card](docs/post.png) |

The demo video is a walkthrough on the live site with live markets and
Centaur data; the order shown in it is a demonstration fill (no funds).

## Run it (about 5 minutes)

Needs Node.js 22.19 or newer (Wrangler needs it; the frontend alone runs on 18+).

```bash
cp .env.example .env.local      # put your Centaur key in it
npm install
npm run dev                     # http://localhost:3000, API included
```

In development `/api/*` is served by `app/api/[...path]/route.dev.ts`, which
calls the same functions the Worker uses, so one command runs everything.

| Variable | Where | What |
|---|---|---|
| `CENTAUR_API_KEY` | server only | From [app.centaur.io › API keys](https://app.centaur.io/settings/api-keys). Without it prices, charts and trading work, and the app says calls are off. |
| `NEXT_PUBLIC_WC_PROJECT_ID` | public | A [Reown](https://dashboard.reown.com) project ID for WalletConnect. Optional. |

## Deploy (Cloudflare Workers)

```bash
npx wrangler login
npx wrangler secret put CENTAUR_API_KEY
npm run deploy                  # snapshot → next build (static) → wrangler deploy
```

One Worker serves the static site (`out/`) and answers `/api/*`
(`worker/index.ts`). Answers are cached at the edge with the Cache API.
`npm run build` first saves the market lists and logos into
`public/snapshot` and `public/logos`, so the first paint needs no API call.

## How it uses Centaur

The key is only read in the Worker; the browser talks to `/api/*`.

| Endpoint | Used for |
|---|---|
| `GET /v2/assets?assetRefs=crypto-btc,…` | Match Hyperliquid tickers to Centaur assets by slug. A bare ticker that also names a stock (LIT, PURR) would make Centaur reject the whole batch. |
| `GET /v2/assets/positioning` | Long/short crowd. One asset per request, so the list shows it for the 25 busiest markets. |
| `GET /v2/events` | Calls in the chart's range (auto-generated events hidden) |
| `GET /v2/messages?ids=…` | The source post behind each call (text, image, link) |
| `GET /v2/positions/open` | Open calls with entry and current return |
| `GET /v2/traders`, `/v2/traders/stats` | Names, avatars, 30-day win rate |

The key has a small quota, so `lib/centaur.ts` keeps every answer in memory
for as long as it stays useful (asset IDs 12 h, posts 1 h, crowd 10 min,
calls 5 min), serves the last good answer when Centaur fails, and pauses for
`Retry-After` after a 429.

Hyperliquid data comes from its public `info` endpoint; orders go to its
`exchange` endpoint, signed in the browser.

## Networks and RPCs

Ethereum, Arbitrum, Base, Optimism, Polygon, BNB Chain, Avalanche, HyperEVM,
Linea, Scroll, zkSync Era, Unichain, Mantle and Sonic, each with its native
coin and USDC (contracts checked on-chain), plus any ERC-20 you import.
Every network has three public RPCs (`lib/chains.ts`). If one fails or times
out the next takes over: in the Worker for balances, and in the browser
(viem `fallback`) for sends.

## Trading and keys

- **Trading key.** The first trade asks you to approve a trading-only key
  ("agent", named `crowdperps`) once. It is kept in this browser and can
  place and cancel orders; Hyperliquid does not let it withdraw or transfer.
- **Your key** signs only the approval and withdrawals. For the built-in
  wallet it is decrypted for that one signature, behind your password.
- **Built-in wallet.** Phrase or key encrypted with your password
  (PBKDF2-SHA256, 600,000 rounds → AES-256-GCM, WebCrypto) in
  `localStorage`. Nothing about it is sent anywhere. Derivation
  `m/44'/60'/0'/0/n`, as MetaMask.
- **Checked against Hyperliquid.** Order signing matches the official SDK's
  test vectors. Live requests (order, order with TP/SL, withdraw) signed
  with throwaway keys are recovered by Hyperliquid to the signing address.
  No order has been placed with real funds from this app yet.

## Pages

| Path | What |
|---|---|
| `/` | Perps and spot markets with the trader crowd |
| `/m?c=BTC`, `/m?spot=107` | A market: chart with posts, order book, ticket, crowd, activity |
| `/wallet` | Portfolio; create, import or connect |
| `/asset?g=ETH` | One coin across networks |
| `/send` | Send a coin or token |
| `/security` | Reveal phrase or key, change password, auto-lock, remove a wallet |
| `/terms` | Terms of use |

## Code map

| Path | What |
|---|---|
| `worker/index.ts`, `worker/api.ts` | The Worker: routing, edge cache, API endpoints |
| `lib/centaur.ts` | Typed Centaur client with caching and back-off |
| `lib/hyperliquid.ts` | Hyperliquid markets, candles, books |
| `lib/hl/exchange.ts`, `msgpack.ts`, `agent.ts` | Order signing (L1 actions, user-signed actions), the trading key |
| `lib/posts.ts` | Reads TP and SL out of a post |
| `components/CallsChart.tsx` | lightweight-charts line, trader avatars, post cards |
| `components/TradePanel.tsx`, `TradeActivity.tsx`, `HlFunds.tsx` | Ticket, positions and orders, deposit and withdraw |
| `components/WalletProvider.tsx`, `lib/wallet/vault.ts` | Wallets and encryption |
| `components/TermsGate.tsx` | Terms shown on first open, blocking the app until accepted |
| `lib/wallet/eip6963.ts` | Lists the browser wallets installed (EIP-6963) and remembers the choice for the browser session |

## Notes

- A call's price is what the trader posted, not a fill on Hyperliquid.
- Scaled tickers like `kPEPE` (1,000 units) are not matched to Centaur
  assets, so they show no calls rather than the wrong ones.
- Mainnet only. Deposits under 5 USDC are not credited by Hyperliquid.
- Not financial advice.
