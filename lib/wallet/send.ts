'use client';

// Sending a coin or token on an EVM network, from any of the three wallet
// kinds. The built-in wallet's secret is decrypted only for the one send (the
// password is asked at confirm) and dropped straight after; a browser wallet
// or WalletConnect wallet signs on its own side.

import {
  createPublicClient,
  createWalletClient,
  custom,
  defineChain,
  encodeFunctionData,
  erc20Abi,
  fallback,
  formatUnits,
  http,
  isAddress,
  getAddress,
  parseUnits,
  type Chain as ViemChain,
} from 'viem';
import { mnemonicToAccount, privateKeyToAccount } from 'viem/accounts';
import type { Chain } from '@/lib/chains';
import type { SecretKind } from './vault';

export interface Asset {
  symbol: string;
  decimals: number;
  /** Null for the network's own coin. */
  contract: string | null;
}

export interface Eip1193 {
  request(args: { method: string; params?: unknown[] }): Promise<unknown>;
}

const viemChain = (c: Chain): ViemChain =>
  defineChain({
    id: c.chainId,
    name: c.name,
    nativeCurrency: { name: c.tokens[0]!.name, symbol: c.tokens[0]!.symbol, decimals: 18 },
    rpcUrls: { default: { http: c.rpcs } },
    blockExplorers: { default: { name: 'Explorer', url: c.explorer } },
  });

/** Each of the network's RPCs in turn: when one fails or times out, the next takes over. */
const transport = (c: Chain) => fallback(c.rpcs.map((u) => http(u, { timeout: 8_000, retryCount: 0 })), { retryCount: 1 });

const publicClient = (c: Chain) => createPublicClient({ chain: viemChain(c), transport: transport(c) });

export { recipientError } from './recipient';

function txFor(asset: Asset, to: `0x${string}`, amount: bigint) {
  return asset.contract
    ? {
        to: asset.contract as `0x${string}`,
        value: 0n,
        data: encodeFunctionData({ abi: erc20Abi, functionName: 'transfer', args: [to, amount] }),
      }
    : { to, value: amount, data: undefined };
}

export interface Quote {
  amount: bigint;
  gas: bigint;
  maxFeePerGas: bigint;
  /** Worst-case network fee in the network's own coin, as a decimal string. */
  fee: string;
  feeWei: bigint;
}

/** Gas and the most this send can cost in network fee. */
export async function quote(chain: Chain, asset: Asset, from: `0x${string}`, to: string, amount: string): Promise<Quote> {
  const client = publicClient(chain);
  const value = parseUnits(amount, asset.decimals);
  const tx = txFor(asset, getAddress(to), value);
  const [gasRaw, fees] = await Promise.all([
    client.estimateGas({ account: from, ...tx }),
    client.estimateFeesPerGas().catch(async () => ({ maxFeePerGas: await client.getGasPrice() })),
  ]);
  // 20% headroom on gas, as wallets do, so a busy block does not fail it.
  const gas = (gasRaw * 12n) / 10n;
  const maxFeePerGas = fees.maxFeePerGas ?? (await client.getGasPrice());
  const feeWei = gas * maxFeePerGas;
  return { amount: value, gas, maxFeePerGas, feeWei, fee: formatUnits(feeWei, 18) };
}

/** The most of the native coin that can be sent once the fee is set aside. */
export async function maxNative(chain: Chain, from: `0x${string}`, balance: string): Promise<string> {
  const client = publicClient(chain);
  const price = await client.estimateFeesPerGas().then((f) => f.maxFeePerGas).catch(() => client.getGasPrice());
  // A plain transfer is 21,000 gas; keep 50% over that for safety.
  const reserve = 31_500n * (price ?? 0n);
  const bal = parseUnits(balance, 18);
  return bal > reserve ? formatUnits(bal - reserve, 18) : '0';
}

export async function sendWithSecret(chain: Chain, asset: Asset, to: string, q: Quote, kind: SecretKind, secret: string, index = 0) {
  const account = kind === 'phrase' ? mnemonicToAccount(secret, { addressIndex: index }) : privateKeyToAccount(secret as `0x${string}`);
  const wallet = createWalletClient({ account, chain: viemChain(chain), transport: transport(chain) });
  return wallet.sendTransaction({ ...txFor(asset, getAddress(to), q.amount), gas: q.gas });
}

/** Ask the external wallet to switch to [chain], adding it if it does not know it. */
async function switchTo(provider: Eip1193, chain: Chain) {
  const hex = `0x${chain.chainId.toString(16)}`;
  const current = (await provider.request({ method: 'eth_chainId' })) as string;
  if (parseInt(current, 16) === chain.chainId) return;
  try {
    await provider.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: hex }] });
  } catch (e) {
    if ((e as { code?: number }).code !== 4902) throw e;
    await provider.request({
      method: 'wallet_addEthereumChain',
      params: [
        {
          chainId: hex,
          chainName: chain.name,
          nativeCurrency: { name: chain.tokens[0]!.name, symbol: chain.tokens[0]!.symbol, decimals: 18 },
          rpcUrls: [chain.rpc],
          blockExplorerUrls: [chain.explorer],
        },
      ],
    });
  }
}

export async function sendWithProvider(chain: Chain, asset: Asset, to: string, q: Quote, provider: Eip1193, from: `0x${string}`) {
  await switchTo(provider, chain);
  const wallet = createWalletClient({ account: from, chain: viemChain(chain), transport: custom(provider) });
  return wallet.sendTransaction({ ...txFor(asset, getAddress(to), q.amount), gas: q.gas });
}

/** A short, plain reason for a failed send. */
export function sendError(e: unknown): string {
  const m = String((e as { shortMessage?: string })?.shortMessage ?? (e as Error)?.message ?? e);
  if (/is invalid|checksum/i.test(m) && /address/i.test(m)) return 'The address checksum does not match. Check every character.';
  if (/user rejected|denied|rejected the request/i.test(m)) return 'You declined the request in your wallet.';
  if (/insufficient funds/i.test(m)) return 'Not enough to cover the amount and the network fee.';
  if (/transfer amount exceeds balance|exceeds balance/i.test(m)) return 'The amount is more than this wallet holds.';
  if (/nonce/i.test(m)) return 'The network rejected the transaction order. Try again in a moment.';
  return m.length > 140 ? `${m.slice(0, 140)}…` : m || 'The send failed.';
}
