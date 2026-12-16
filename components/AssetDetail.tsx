'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { amountFmt, TokenMark, tokenIcon, usd } from './assetBits';
import { Avatar } from './Avatar';
import { CallsChart } from './CallsChart';
import { Chart, Copy, Check, External, QrIcon, SendIcon } from './icons';
import { ReceiveSheet } from './Receive';
import type { Ticker } from './useTickers';
import { chainById, type Holding } from '@/lib/chains';
import { ago, pct, price as fmtPrice } from '@/lib/format';
import type { AccountResponse, MarketResponse } from '@/lib/types';
import { history, onHistoryChange, type SentTx } from '@/lib/wallet/history';
import { removeToken } from '@/lib/wallet/tokens';

/** Holdings of one coin across networks: ETH on Ethereum, Arbitrum, Base… */
export interface AssetGroup {
  key: string;
  symbol: string;
  name: string;
  /** Hyperliquid ticker for its chart and perp, when it has one. */
  ticker: string | null;
  holdings: Holding[];
  amount: number;
  usd: number | null;
  custom: boolean;
}

const TICKER: Record<string, string> = { ETH: 'ETH', BNB: 'BNB', POL: 'POL', AVAX: 'AVAX', HYPE: 'HYPE' };

/** Group by symbol; an imported token stays on its own (two contracts, one symbol, two coins). */
export function groupHoldings(list: Holding[]): AssetGroup[] {
  const by = new Map<string, AssetGroup>();
  for (const h of list) {
    const key = h.custom ? `${h.chain}:${h.contract}` : h.symbol;
    let g = by.get(key);
    if (!g) {
      g = { key, symbol: h.symbol, name: h.name, ticker: h.custom ? null : (TICKER[h.symbol] ?? null), holdings: [], amount: 0, usd: null, custom: !!h.custom };
      by.set(key, g);
    }
    g.holdings.push(h);
    if (!h.error) {
      g.amount += Number(h.amount);
      if (h.usd !== null) g.usd = (g.usd ?? 0) + h.usd;
    }
  }
  for (const g of by.values()) g.holdings.sort((x, y) => Number(y.amount) - Number(x.amount));
  return [...by.values()].sort((a, b) => (b.usd ?? -1) - (a.usd ?? -1) || b.amount - a.amount);
}

const RANGES = ['1D', '1W', '1M', '3M'] as const;

/** One asset's page. */
export function AssetDetail({ group, address, ticker }: { group: AssetGroup; address: string; ticker?: Ticker | null }) {
  const [receive, setReceive] = useState<Holding | null>(null);
  const [range, setRange] = useState<(typeof RANGES)[number]>('1W');
  const [market, setMarket] = useState<MarketResponse | null>(null);
  const [loadingChart, setLoadingChart] = useState(false);
  const [txs, setTxs] = useState<SentTx[]>([]);
  const nets = group.holdings.filter((h) => !h.error && Number(h.amount) > 0);
  const first = nets[0] ?? group.holdings[0]!;
  const unit = ticker?.price ?? (group.usd !== null && group.amount > 0 ? group.usd / group.amount : null);
  const change = ticker?.change24h ?? null;

  useEffect(() => {
    if (!group.ticker) return;
    let live = true;
    setLoadingChart(true);
    fetch(`/api/market/${group.ticker}?range=${range}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((m: MarketResponse | null) => live && setMarket(m))
      .catch(() => {})
      .finally(() => live && setLoadingChart(false));
    return () => {
      live = false;
    };
  }, [group.ticker, range]);

  useEffect(() => {
    const load = () =>
      setTxs(history().filter((t) => t.from.toLowerCase() === address.toLowerCase() && t.symbol === group.symbol && (!group.custom || t.contract?.toLowerCase() === first.contract?.toLowerCase())).slice(0, 8));
    load();
    return onHistoryChange(load);
  }, [address, group.symbol, group.custom, first.contract]);

  const sendHref = `/send?chain=${first.chain}&t=${first.contract ?? 'native'}`;

  return (
    <div className="detail">
      <header className="detail-head">
        <TokenMark h={first} size={44} />
        <div className="grow">
          <div className="detail-name">{group.name}</div>
          <div className="detail-sub">
            {group.symbol}
            {nets.length > 1 ? ` · ${nets.length} networks` : ` · ${chainById(first.chain)?.name ?? ''}`}
          </div>
        </div>
        {unit !== null && (
          <div className="detail-price">
            <b className="mono">{fmtPrice(unit)}</b>
            {change !== null && group.symbol !== 'USDC' && <span className={`mono ${change >= 0 ? 'up' : 'down'}`}>{pct(change)}</span>}
          </div>
        )}
      </header>

      <div className="detail-balance">
        <span className="label">Your balance</span>
        <span className="total mono">{amountFmt(String(group.amount))} <span className="unit">{group.symbol}</span></span>
        <span className="sub" style={{ margin: 0 }}>{group.usd === null ? 'No price for this token' : usd(group.usd)}</span>
      </div>

      <div className="actionchips">
        <Link className="actionchip" href={sendHref}><SendIcon size={20} /><span>Send</span></Link>
        <button className="actionchip" onClick={() => setReceive(first)}><QrIcon size={20} /><span>Receive</span></button>
        {group.ticker ? (
          <Link className="actionchip" href={`/m?c=${group.ticker}`}><Chart size={20} /><span>Trade perp</span></Link>
        ) : (
          <a className="actionchip" href={`${chainById(first.chain)?.explorer}/${first.contract ? `token/${first.contract}?a=` : 'address/'}${address}`} target="_blank" rel="noreferrer">
            <External size={20} /><span>Explorer</span>
          </a>
        )}
      </div>

      {group.ticker && (
        <section className="detail-card chartcard">
          <div className="chart-top">
            <span className="label">{group.symbol} price{market?.calls.length ? ` · ${market.calls.length} trader calls` : ''}</span>
            <div className="rangetabs">
              {RANGES.map((r) => (
                <button key={r} className={range === r ? 'on' : ''} onClick={() => setRange(r)}>{r}</button>
              ))}
            </div>
          </div>
          {market && market.candles.length > 1 ? (
            <div style={{ opacity: loadingChart ? 0.5 : 1, transition: 'opacity .2s' }}>
              <CallsChart candles={market.candles} barSeconds={market.barSeconds} calls={market.calls} traders={market.traders} onPick={() => {}} height={240} />
            </div>
          ) : (
            <div className="skel" style={{ height: 240 }} />
          )}
        </section>
      )}

      <section className="detail-card">
        <h2>Balance by network</h2>
        {group.holdings.map((h) => {
          const chain = chainById(h.chain);
          const share = group.amount > 0 ? (Number(h.amount) / group.amount) * 100 : 0;
          return (
            <div className="netrow" key={`${h.chain}-${h.contract ?? 'n'}`}>
              <Avatar srcs={[chain?.icon]} name={chain?.name ?? h.chain} size={32} />
              <div className="grow">
                <div className="aname">{chain?.name ?? h.chain}</div>
                {h.error ? (
                  <div className="asub">Not answering</div>
                ) : (
                  <div className="sharebar"><i style={{ width: `${share}%` }} /></div>
                )}
              </div>
              <div className="aright">
                <b>{h.error ? '—' : `${amountFmt(h.amount)} ${h.symbol}`}</b>
                <span>{h.usd === null ? '' : usd(h.usd)}</span>
              </div>
              <div className="netrow-actions">
                <Link className="mini wide" href={`/send?chain=${h.chain}&t=${h.contract ?? 'native'}`} aria-label={`Send on ${chain?.name}`} title="Send"><SendIcon size={16} /></Link>
                <button className="mini wide" onClick={() => setReceive(h)} aria-label={`Receive on ${chain?.name}`} title="Receive"><QrIcon size={16} /></button>
              </div>
            </div>
          );
        })}
      </section>

      <section className="detail-card">
        <h2>Recent activity</h2>
        {txs.length === 0 ? (
          <p className="note" style={{ margin: 0 }}>
            Sends from this browser show here. For everything else,{' '}
            <a className="ulink" href={`${chainById(first.chain)?.explorer}/address/${address}`} target="_blank" rel="noreferrer">see the explorer</a>.
          </p>
        ) : (
          txs.map((t) => (
            <a key={t.hash} className="txrow" href={`${chainById(t.chain)?.explorer}/tx/${t.hash}`} target="_blank" rel="noreferrer">
              <span className="txicon"><SendIcon size={16} /></span>
              <div className="grow">
                <div className="aname">Sent to <span className="paper">{t.to.slice(0, 6)}…{t.to.slice(-4)}</span></div>
                <div className="asub">{chainById(t.chain)?.name} · {ago(new Date(t.at).toISOString())}</div>
              </div>
              <div className="aright"><b className="down">−{amountFmt(t.amount)} {t.symbol}</b></div>
            </a>
          ))
        )}
      </section>

      <section className="detail-card">
        <h2>Info</h2>
        <AddressInfo address={address} />
        {first.contract && <div className="kv"><span>Contract</span><a className="paper ulink" href={`${chainById(first.chain)?.explorer}/token/${first.contract}`} target="_blank" rel="noreferrer">{first.contract.slice(0, 8)}…{first.contract.slice(-6)}</a></div>}
        <div className="kv"><span>Decimals</span><span>{first.decimals}</span></div>
        <div className="kv"><span>Network{nets.length > 1 ? 's' : ''}</span><span>{(nets.length ? nets : [first]).map((h) => chainById(h.chain)?.name).join(', ')}</span></div>
        {group.custom && (
          <button className="linkbtn" onClick={() => removeToken({ chain: first.chain, contract: first.contract! })}>Remove this token from the list</button>
        )}
      </section>

      {receive && <ReceiveSheet address={address} chainId={receive.chain} symbol={receive.symbol} logo={tokenIcon(receive)} onClose={() => setReceive(null)} />}
    </div>
  );
}

function AddressInfo({ address }: { address: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="kv">
      <span>Your address</span>
      <button
        className="paper addrcopy"
        onClick={async () => {
          await navigator.clipboard.writeText(address);
          setCopied(true);
          setTimeout(() => setCopied(false), 1400);
        }}
      >
        {address.slice(0, 8)}…{address.slice(-6)} {copied ? <Check size={14} /> : <Copy size={14} />}
      </button>
    </div>
  );
}

/** The Hyperliquid account as an asset page. */
export function HyperliquidDetail({ account }: { account: AccountResponse }) {
  const pnl = account.positions.reduce((s, p) => s + p.pnl, 0);
  return (
    <div className="detail">
      <header className="detail-head">
        <Avatar srcs={['/chains/hyperevm.png']} name="Hyperliquid" size={44} />
        <div className="grow"><div className="detail-name">Hyperliquid</div><div className="detail-sub">Perps account</div></div>
      </header>
      <div className="detail-balance">
        <span className="label">Account value</span>
        <span className="total mono">{usd(account.accountValue)}</span>
        {account.positions.length > 0 && <span className={`mono ${pnl >= 0 ? 'up' : 'down'}`}>{pnl >= 0 ? '+' : '−'}{usd(Math.abs(pnl))} open P&amp;L</span>}
      </div>
      <section className="detail-card">
        <div className="kv"><span>Withdrawable</span><span>{usd(account.withdrawable)}</span></div>
        <div className="kv"><span>Open positions</span><span>{account.positions.length}</span></div>
      </section>
      <section className="detail-card">
        <h2>Positions</h2>
        {account.positions.length === 0 && <p className="note" style={{ margin: 0 }}>No open positions.</p>}
        {account.positions.map((p) => (
          <Link key={p.coin} href={`/m?c=${encodeURIComponent(p.coin)}`} className="txrow">
            <span className={`side ${p.size >= 0 ? 'long' : 'short'}`}>{p.size >= 0 ? 'Long' : 'Short'} {p.leverage}x</span>
            <div className="grow">
              <div className="aname">{p.coin}</div>
              <div className="asub">Entry {fmtPrice(p.entryPx)}{p.liqPx ? ` · Liq. ${fmtPrice(p.liqPx)}` : ''}</div>
            </div>
            <div className="aright"><b className={p.pnl >= 0 ? 'up' : 'down'}>{p.pnl >= 0 ? '+' : '−'}${Math.abs(p.pnl).toFixed(2)}</b><span>{pct(p.roe)}</span></div>
          </Link>
        ))}
      </section>
    </div>
  );
}
