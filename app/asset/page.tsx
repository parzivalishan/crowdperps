'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useMemo } from 'react';
import { AssetDetail, groupHoldings, HyperliquidDetail } from '@/components/AssetDetail';
import { useAccount } from '@/components/useAccount';
import { useTickers } from '@/components/useTickers';
import { Back } from '@/components/icons';
import { useBalances } from '@/components/useBalances';
import { useWallet } from '@/components/WalletProvider';

// /asset?g=ETH (a coin across networks) or /asset?g=base:0x… (an imported
// token). The phone layout; a wide window shows this beside the list.
function Asset() {
  const q = useSearchParams();
  const w = useWallet();
  const { data: bal } = useBalances(w.address);
  const account = useAccount();
  const tickers = useTickers();
  const key = q.get('g') ?? '';
  const group = useMemo(() => groupHoldings(bal?.holdings ?? []).find((g) => g.key === key) ?? null, [bal, key]);

  if (!w.address) {
    return (
      <div className="stack">
        <Link href="/wallet" className="back"><Back size={18} /> Wallet</Link>
        <p className="note">Connect a wallet to see this asset.</p>
        <Link href="/wallet" className="btn">Connect</Link>
      </div>
    );
  }
  return (
    <div className="stack">
      <Link href="/wallet" className="back"><Back size={18} /> Wallet</Link>
      {key === 'hyperliquid' ? (
        account ? <HyperliquidDetail account={account} /> : <div className="skel" style={{ height: 360 }} />
      ) : !bal ? (
        <div className="skel" style={{ height: 360 }} />
      ) : group ? (
        <AssetDetail group={group} address={w.address} ticker={(group.ticker ? tickers.get(group.ticker) : group.symbol === 'USDC' ? tickers.get('USDC') : undefined) ?? null} />
      ) : (
        <p className="note">Unknown asset.</p>
      )}
    </div>
  );
}

export default function AssetPage() {
  return (
    <Suspense fallback={<div className="skel" style={{ height: 300, marginTop: 16 }} />}>
      <Asset />
    </Suspense>
  );
}
