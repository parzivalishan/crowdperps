// The EVM networks the wallet page shows, with their native coin and USDC.
// Shared by the Worker (balances) and the browser (names, icons, explorers).

export interface ChainToken {
  symbol: string;
  name: string;
  decimals: number;
  /** Null for the native coin. */
  contract: `0x${string}` | null;
  /** Hyperliquid ticker used to price it (USDC is priced at 1). */
  priceTicker: string | null;
  icon: string;
}

export interface Chain {
  id: string;
  chainId: number;
  name: string;
  /** The first RPC that answers is used; the others take over when it fails. */
  rpcs: string[];
  /** rpcs[0], for code that needs one URL (e.g. a wallet's "add network"). */
  rpc: string;
  explorer: string;
  icon: string;
  tokens: ChainToken[];
}

// Network and coin artwork, bundled in public/chains.
const logo = (f: string) => `/chains/${f}.png`;
const usdc = (contract: `0x${string}`, decimals = 6): ChainToken => ({
  symbol: 'USDC',
  name: 'USD Coin',
  decimals,
  contract,
  priceTicker: null,
  icon: logo('usdc'),
});
const native = (symbol: string, name: string, priceTicker: string, art: string): ChainToken => ({
  symbol,
  name,
  decimals: 18,
  contract: null,
  priceTicker,
  icon: logo(art),
});

export const CHAINS: Chain[] = [
  {
    id: 'ethereum', chainId: 1, name: 'Ethereum', rpc: 'https://ethereum-rpc.publicnode.com', rpcs: ['https://ethereum-rpc.publicnode.com', 'https://eth.drpc.org', 'https://rpc.mevblocker.io'],
    explorer: 'https://etherscan.io', icon: logo('ethereum'),
    tokens: [native('ETH', 'Ether', 'ETH', 'ethereum'), usdc('0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48')],
  },
  {
    id: 'arbitrum', chainId: 42161, name: 'Arbitrum', rpc: 'https://arbitrum-one-rpc.publicnode.com', rpcs: ['https://arbitrum-one-rpc.publicnode.com', 'https://arb1.arbitrum.io/rpc', 'https://arbitrum.drpc.org'],
    explorer: 'https://arbiscan.io', icon: logo('arbitrum'),
    tokens: [native('ETH', 'Ether', 'ETH', 'ethereum'), usdc('0xaf88d065e77c8cC2239327C5EDb3A432268e5831')],
  },
  {
    id: 'base', chainId: 8453, name: 'Base', rpc: 'https://base-rpc.publicnode.com', rpcs: ['https://base-rpc.publicnode.com', 'https://base.drpc.org', 'https://mainnet.base.org'],
    explorer: 'https://basescan.org', icon: logo('base'),
    tokens: [native('ETH', 'Ether', 'ETH', 'ethereum'), usdc('0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913')],
  },
  {
    id: 'optimism', chainId: 10, name: 'Optimism', rpc: 'https://optimism-rpc.publicnode.com', rpcs: ['https://optimism-rpc.publicnode.com', 'https://optimism.drpc.org', 'https://mainnet.optimism.io'],
    explorer: 'https://optimistic.etherscan.io', icon: logo('optimism'),
    tokens: [native('ETH', 'Ether', 'ETH', 'ethereum'), usdc('0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85')],
  },
  {
    id: 'polygon', chainId: 137, name: 'Polygon', rpc: 'https://polygon-bor-rpc.publicnode.com', rpcs: ['https://polygon-bor-rpc.publicnode.com', 'https://polygon.drpc.org', 'https://1rpc.io/matic'],
    explorer: 'https://polygonscan.com', icon: logo('polygon'),
    tokens: [native('POL', 'Polygon', 'POL', 'polygon'), usdc('0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359')],
  },
  {
    id: 'bnb', chainId: 56, name: 'BNB Chain', rpc: 'https://bsc-rpc.publicnode.com', rpcs: ['https://bsc-rpc.publicnode.com', 'https://bsc.drpc.org', 'https://bsc-dataseed.bnbchain.org'],
    explorer: 'https://bscscan.com', icon: logo('smartchain'),
    // BNB Chain's USDC has 18 decimals.
    tokens: [native('BNB', 'BNB', 'BNB', 'smartchain'), usdc('0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d', 18)],
  },
  {
    id: 'avalanche', chainId: 43114, name: 'Avalanche', rpc: 'https://avalanche-c-chain-rpc.publicnode.com', rpcs: ['https://avalanche-c-chain-rpc.publicnode.com', 'https://api.avax.network/ext/bc/C/rpc', 'https://avalanche.drpc.org'],
    explorer: 'https://snowtrace.io', icon: logo('avalanchec'),
    tokens: [native('AVAX', 'Avalanche', 'AVAX', 'avalanchec'), usdc('0xB97EF9Ef8734C71904D8002F8b6Bc66Dd9c48a6E')],
  },
  {
    id: 'hyperevm', chainId: 999, name: 'HyperEVM', rpc: 'https://rpc.hyperliquid.xyz/evm', rpcs: ['https://rpc.hyperliquid.xyz/evm', 'https://hyperliquid.drpc.org', 'https://rpc.hypurrscan.io'],
    explorer: 'https://hyperevmscan.io', icon: logo('hyperevm'),
    tokens: [native('HYPE', 'Hype', 'HYPE', 'hyperevm')],
  },
  {
    id: 'linea', chainId: 59144, name: 'Linea', rpc: 'https://linea-rpc.publicnode.com', rpcs: ['https://linea-rpc.publicnode.com', 'https://rpc.linea.build', 'https://linea.drpc.org'],
    explorer: 'https://lineascan.build', icon: logo('linea'),
    tokens: [native('ETH', 'Ether', 'ETH', 'ethereum'), usdc('0x176211869cA2b568f2A7D4EE941E073a821EE1ff')],
  },
  {
    id: 'scroll', chainId: 534352, name: 'Scroll', rpc: 'https://scroll-rpc.publicnode.com', rpcs: ['https://scroll-rpc.publicnode.com', 'https://rpc.scroll.io', 'https://scroll.drpc.org'],
    explorer: 'https://scrollscan.com', icon: logo('scroll'),
    tokens: [native('ETH', 'Ether', 'ETH', 'ethereum'), usdc('0x06eFdBFf2a14a7c8E15944D1F4A48F9F95F663A4')],
  },
  {
    id: 'zksync', chainId: 324, name: 'zkSync Era', rpc: 'https://mainnet.era.zksync.io', rpcs: ['https://mainnet.era.zksync.io', 'https://zksync.drpc.org', 'https://1rpc.io/zksync2-era'],
    explorer: 'https://era.zksync.network', icon: logo('zksync'),
    tokens: [native('ETH', 'Ether', 'ETH', 'ethereum'), usdc('0x1d17CBcF0D6D143135aE902365D2E5e2A16538D4')],
  },
  {
    id: 'unichain', chainId: 130, name: 'Unichain', rpc: 'https://unichain-rpc.publicnode.com', rpcs: ['https://unichain-rpc.publicnode.com', 'https://mainnet.unichain.org', 'https://unichain.drpc.org'],
    explorer: 'https://uniscan.xyz', icon: logo('unichain'),
    tokens: [native('ETH', 'Ether', 'ETH', 'ethereum'), usdc('0x078D782b760474a361dDA0AF3839290b0EF57AD6')],
  },
  {
    id: 'mantle', chainId: 5000, name: 'Mantle', rpc: 'https://mantle-rpc.publicnode.com', rpcs: ['https://mantle-rpc.publicnode.com', 'https://rpc.mantle.xyz', 'https://mantle.drpc.org'],
    explorer: 'https://mantlescan.xyz', icon: logo('mantle'),
    tokens: [native('MNT', 'Mantle', 'MNT', 'mantle'), usdc('0x09Bc4E0D864854c6aFB6eB9A9cdF58aC190D0dF9')],
  },
  {
    id: 'sonic', chainId: 146, name: 'Sonic', rpc: 'https://sonic-rpc.publicnode.com', rpcs: ['https://sonic-rpc.publicnode.com', 'https://rpc.soniclabs.com', 'https://sonic.drpc.org'],
    explorer: 'https://sonicscan.org', icon: logo('sonic'),
    tokens: [native('S', 'Sonic', 'S', 'sonic'), usdc('0x29219dd400f2Bf60E5a23d13Be72B486D4038894')],
  },
];

export const chainById = (id: string) => CHAINS.find((c) => c.id === id);

/** One holding as the API returns it. */
export interface Holding {
  chain: string;
  symbol: string;
  name: string;
  decimals: number;
  /** Null for the native coin. */
  contract: string | null;
  /** True for a token the user imported. */
  custom?: boolean;
  /** Exact amount as a decimal string. */
  amount: string;
  usd: number | null;
  /** Price in USD (USDC at 1), or null when unknown. */
  price: number | null;
  change24h: number | null;
  /** The Hyperliquid perp that prices it, for its chart. */
  priceTicker: string | null;
  /** Null when this network could not be read; never shown as zero. */
  error?: boolean;
}

export interface BalancesResponse {
  address: string;
  holdings: Holding[];
  totalUsd: number;
  /** Weighted 24 h change of the priced holdings. */
  change24h: number | null;
  /** Networks that did not answer; the total leaves them out. */
  failed: string[];
}

/** Format a raw integer amount with [decimals] into a trimmed decimal string. */
export function formatUnits(raw: bigint, decimals: number): string {
  const neg = raw < 0n;
  const v = neg ? -raw : raw;
  const base = 10n ** BigInt(decimals);
  const whole = v / base;
  const frac = (v % base).toString().padStart(decimals, '0').replace(/0+$/, '');
  return `${neg ? '-' : ''}${whole}${frac ? `.${frac}` : ''}`;
}

/** An ERC-20 the user added by contract address. */
export interface CustomToken {
  chain: string;
  contract: `0x${string}`;
  symbol: string;
  name: string;
  decimals: number;
}

export interface TokenInfoResponse {
  chain: string;
  contract: string;
  symbol: string;
  name: string;
  decimals: number;
}
