'use client';

import { Avatar } from './Avatar';
import { chainById } from '@/lib/chains';

// Small pieces shared by the portfolio, the asset view and Send.

export const usd = (v: number) => `$${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const amountFmt = (s: string) => {
  const n = Number(s);
  if (!Number.isFinite(n) || n === 0) return '0';
  if (n >= 1) return n.toLocaleString('en-US', { maximumFractionDigits: 4 });
  return n.toPrecision(4).replace(/0+$/, '');
};

/** One asset's identity: `chain:native` or `chain:0xcontract` (lowercase). */
export const assetKey = (h: { chain: string; contract: string | null }) => `${h.chain}:${(h.contract ?? 'native').toLowerCase()}`;

export const assetHref = (h: { chain: string; contract: string | null }) =>
  `/asset?chain=${h.chain}&t=${h.contract ?? 'native'}`;

export const tokenIcon = (h: { chain: string; contract: string | null }) => {
  const t = chainById(h.chain)?.tokens.find((x) =>
    h.contract ? x.contract?.toLowerCase() === h.contract.toLowerCase() : !x.contract,
  );
  return t?.icon ?? null;
};

/** A token's mark with its network's in the corner, as in the wallet. */
export function TokenMark({ h, size = 40 }: { h: { chain: string; symbol: string; contract: string | null }; size?: number }) {
  const chain = chainById(h.chain);
  return (
    <span className="tokenmark" style={{ width: size, height: size }}>
      <Avatar srcs={[tokenIcon(h)]} name={h.symbol} size={size} />
      {chain && h.contract && (
        <span className="chainbadge"><Avatar srcs={[chain.icon]} name={chain.name} size={Math.round(size * 0.42)} /></span>
      )}
    </span>
  );
}
