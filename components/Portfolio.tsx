'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { AccountSwitcher } from './AccountSwitcher';
import { AssetDetail, groupHoldings, HyperliquidDetail, type AssetGroup } from './AssetDetail';
import { amountFmt, TokenMark, usd } from './assetBits';
import { Avatar } from './Avatar';
import { Identicon } from './Identicon';
import { Chart, Chevron, Close, Lock, Plus, Power, QrIcon, Search, SendIcon, Shield } from './icons';
import { ImportTokenSheet } from './ImportToken';
import { ReceiveSheet } from './Receive';
import { useAccount } from './useAccount';
import { useBalances } from './useBalances';
import { useTickers, type Ticker } from './useTickers';
import { useWide } from './useWide';
import { short, useWallet } from './WalletProvider';
import { CHAINS, chainById } from '@/lib/chains';
import { recall, remember } from '@/lib/cache';
import { price } from '@/lib/format';

export { amountFmt, TokenMark, usd } from './assetBits';

const HL_KEY = '__hyperliquid';

/**
 * Wallet Home, laid out for a wide window: a 440 px column
 * (account bar, total with its 24h change, Send / Receive / Trade, the asset
 * list) and the selected asset's page filling the rest. On a narrow window the
 * column is the page and a row opens the asset page.
 */
export function Portfolio() {
  const w = useWallet();
  const router = useRouter();
  const wide = useWide(1000);
  const a = w.address!;
  const { data: bal } = useBalances(a);
  const account = useAccount();
  const tickers = useTickers();
  const [receive, setReceive] = useState(false);
  const [importing, setImporting] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const [selected, setSelectedRaw] = useState<string | null>(() => recall('asset'));
  const setSelected = (k: string | null) => {
    setSelectedRaw(k);
    if (k) remember('asset', k);
  };

  const groups = useMemo(() => groupHoldings(bal?.holdings ?? []), [bal]);
  const q = query.trim().toLowerCase();
  const match = (g: AssetGroup) => !q || g.symbol.toLowerCase().includes(q) || g.name.toLowerCase().includes(q);
  const held = groups.filter((g) => g.amount > 0 && match(g));
  const empty = groups.filter((g) => g.amount === 0 && match(g));
  const listed = [...held, ...empty];
  const hl = account?.accountValue ?? 0;
  const total = (bal?.totalUsd ?? 0) + hl;

  // 24h change of what is held now, weighted by value.
  const change = useMemo(() => {
    let now = 0;
    let before = 0;
    for (const g of groups) {
      const t = g.ticker ? tickers.get(g.ticker) : g.symbol === 'USDC' ? tickers.get('USDC') : undefined;
      if (!t || g.usd === null || t.change24h === null) continue;
      now += g.usd;
      before += g.usd / (1 + t.change24h / 100);
    }
    return before > 0 ? ((now - before) / before) * 100 : null;
  }, [groups, tickers]);

  useEffect(() => {
    if (!wide || !bal) return;
    const keys = [...groups.map((g) => g.key), HL_KEY];
    if (!selected || !keys.includes(selected)) setSelected(held[0]?.key ?? (hl > 0 ? HL_KEY : groups[0]?.key ?? null));
  }, [wide, bal, groups, held, hl, selected]);

  const open = (key: string) =>
    wide ? setSelected(key) : router.push(key === HL_KEY ? '/asset?g=hyperliquid' : `/asset?g=${encodeURIComponent(key)}`);
  const picked = groups.find((g) => g.key === selected) ?? null;
  const failed = bal?.failed ?? [];

  const column = (
    <div className="home-col">
      {/* Account bar */}
      <div className="acctbar">
        {searching ? (
          <div className="searchbox grow" style={{ margin: 0 }}>
            <Search size={16} />
            <input className="search" autoFocus placeholder="Search assets" value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
        ) : (
          <button className="acctchip" onClick={() => setSwitching(true)} aria-label="Switch account">
            <Identicon address={a} size={34} />
            <span className="acctchip-text">
              <b>{w.current?.account.name ?? (w.source === 'walletconnect' ? 'WalletConnect' : 'Browser wallet')}</b>
              <small>{w.current?.wallet.name ?? short(a)}</small>
            </span>
            <span className="acctchip-chev"><Chevron size={14} /></span>
          </button>
        )}
        <div className="acctbar-actions">
          <button className="glass" onClick={() => (setSearching((v) => !v), setQuery(''))} aria-label={searching ? 'Close search' : 'Search'}>
            {searching ? <Close size={18} /> : <Search size={18} />}
          </button>
          {w.source === 'local' ? (
            <button className="glass" onClick={() => w.lock()} aria-label="Lock" title="Lock now"><Lock size={18} /></button>
          ) : (
            <button className="glass" onClick={() => w.disconnect()} aria-label="Disconnect" title="Disconnect"><Power size={18} /></button>
          )}
          <Link className="glass" href="/security" aria-label="Security" title="Security"><Shield size={18} /></Link>
        </div>
      </div>

      {/* Total */}
      <div className="home-total">
        <div className="home-total-row">
          <span className="total mono">{bal || account ? usd(total) : '—'}</span>
          {change !== null && total > 0 && (
            <span className={`chgchip ${change >= 0 ? 'up' : 'down'}`}>{change >= 0 ? '↑' : '↓'} {Math.abs(change).toFixed(2)}%</span>
          )}
        </div>
      </div>

      {/* Quick actions */}
      <div className="actionchips">
        <Link className="actionchip" href="/send"><SendIcon size={20} /><span>Send</span></Link>
        <button className="actionchip" onClick={() => setReceive(true)}><QrIcon size={20} /><span>Receive</span></button>
        <Link className="actionchip" href="/"><Chart size={20} /><span>Trade</span></Link>
      </div>


      {/* Assets */}
      <div className="home-list">
        {!bal &&
          CHAINS.slice(0, 5).map((c) => (
            <div key={c.id} className="arow">
              <Avatar srcs={[c.tokens[0]!.icon]} name={c.tokens[0]!.symbol} size={42} />
              <div className="grow"><div className="aname">{c.tokens[0]!.name}</div><div className="asub">{c.name}</div></div>
              <div className="aright"><span className="bar" /><span className="bar short" /></div>
            </div>
          ))}
        {listed.map((g) => <Row key={g.key} g={g} t={tick(tickers, g)} on={wide && selected === g.key} onClick={() => open(g.key)} />)}
        {account && hl > 0 && !q && (
          <button className={`arow ${wide && selected === HL_KEY ? 'on' : ''}`} onClick={() => open(HL_KEY)}>
            <Avatar srcs={['/chains/hyperevm.png']} name="Hyperliquid" size={42} />
            <div className="grow">
              <div className="aname">Hyperliquid</div>
              <div className="asub">{account.positions.length ? `${account.positions.length} open position${account.positions.length > 1 ? 's' : ''}` : 'Perps account'}</div>
            </div>
            <div className="aright"><b>{usd(hl)}</b><span>USDC margin</span></div>
          </button>
        )}
        {bal && q && listed.length === 0 && <p className="note" style={{ padding: '0 12px' }}>No asset matches “{query}”.</p>}
        <button className="linkbtn" style={{ padding: '10px 12px 18px' }} onClick={() => setImporting(true)}><Plus size={16} /> Add a token</button>
      </div>
    </div>
  );

  return (
    <div className="home">
      {wide ? (
        <div className="home-split">
          {column}
          <div className="home-detail">
            {selected === HL_KEY && account ? (
              <HyperliquidDetail account={account} />
            ) : picked ? (
              <AssetDetail key={picked.key} group={picked} address={a} ticker={tick(tickers, picked)} />
            ) : (
              <div className="placeholder"><b>Select an asset</b><span>Its details show here</span></div>
            )}
          </div>
        </div>
      ) : (
        column
      )}
      {receive && <ReceiveSheet address={a} chainId="ethereum" onClose={() => setReceive(false)} />}
      {importing && <ImportTokenSheet onClose={() => setImporting(false)} />}
      {switching && <AccountSwitcher onClose={() => setSwitching(false)} />}
    </div>
  );
}

const tick = (m: Map<string, Ticker>, g: AssetGroup): Ticker | null =>
  (g.ticker ? m.get(g.ticker) : g.symbol === 'USDC' ? m.get('USDC') : undefined) ?? null;

/** One asset row: logo (stacked network badges when on several), name and price, amount and value. */
function Row({ g, t, on, dim = false, onClick }: { g: AssetGroup; t: Ticker | null; on: boolean; dim?: boolean; onClick(): void }) {
  const nets = g.holdings.filter((h) => !h.error && Number(h.amount) > 0);
  const first = nets[0] ?? g.holdings[0]!;
  const unread = g.holdings.some((h) => h.error);
  return (
    <button className={`arow ${dim ? 'dim' : ''} ${on ? 'on' : ''}`} onClick={onClick} aria-current={on || undefined}>
      <span className="stackmark">
        <Avatar srcs={[chainById(first.chain)?.tokens.find((x) => !g.custom && x.symbol === g.symbol)?.icon]} name={g.symbol} size={42} />
        <span className="badges">
          {(g.custom || nets.length !== 1 || first.contract ? (nets.length ? nets : [first]) : [])
            .slice(0, 4)
            .map((h) => (
              <span key={h.chain} className="nb"><Avatar srcs={[chainById(h.chain)?.icon]} name={h.chain} size={14} /></span>
            ))}
        </span>
      </span>
      <div className="grow">
        <div className="aname">{g.name}{g.custom && <span className="badge" style={{ marginLeft: 6 }}>added</span>}</div>
        <div className="asub">
          {t?.price != null ? price(t.price) : nets.length > 1 ? `${nets.length} networks` : (chainById(first.chain)?.name ?? '')}
          {t?.change24h != null && g.symbol !== 'USDC' && (
            <span className={t.change24h >= 0 ? 'up' : 'down'}> {t.change24h >= 0 ? '+' : ''}{t.change24h.toFixed(2)}%</span>
          )}
          {unread && ' · some unread'}
        </div>
      </div>
      <div className="aright">
        <b>{amountFmt(String(g.amount))} {g.symbol}</b>
        <span>{g.usd === null ? '—' : usd(g.usd)}</span>
      </div>
    </button>
  );
}
