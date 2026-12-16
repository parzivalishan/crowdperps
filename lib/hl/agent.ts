'use client';

// The trading key ("agent"): a random key the user approves once on
// Hyperliquid. It can place and cancel orders and change leverage; it
// cannot withdraw or transfer funds, so holding it in the browser risks
// orders, never the balance. Kept per account in this browser, as
// Hyperliquid's own app does. Removing it here (or approving a new one)
// retires it.

import { generatePrivateKey, mnemonicToAccount, privateKeyToAccount, type LocalAccount } from 'viem/accounts';
import { createWalletClient, custom } from 'viem';
import { approveAgentTypedData, nonce, postApproveAgent, postWithdraw, withdrawTypedData } from './exchange';
import type { Eip1193 } from '@/components/WalletProvider';
import type { SecretKind } from '@/lib/wallet/vault';

const KEY = (user: string) => `crowdperps.hlagent.v1:${user.toLowerCase()}`;

export function agentFor(user: string): LocalAccount | null {
  try {
    const k = localStorage.getItem(KEY(user));
    return k && /^0x[0-9a-f]{64}$/i.test(k) ? privateKeyToAccount(k as `0x${string}`) : null;
  } catch {
    return null;
  }
}

export function forgetAgent(user: string) {
  localStorage.removeItem(KEY(user));
}

/** Approve a fresh agent with the built-in wallet's own key. */
export async function approveWithSecret(user: string, kind: SecretKind, secret: string, index: number) {
  const owner = kind === 'phrase' ? mnemonicToAccount(secret, { addressIndex: index }) : privateKeyToAccount(secret as `0x${string}`);
  if (owner.address.toLowerCase() !== user.toLowerCase()) throw new Error('That key is not this account.');
  const pk = generatePrivateKey();
  const agent = privateKeyToAccount(pk);
  const n = nonce();
  // Arbitrum One as the signature chain; any is accepted for a local signer.
  const chainId = 42161;
  const sig = await owner.signTypedData(approveAgentTypedData(agent.address, n, chainId));
  await postApproveAgent(agent.address, n, chainId, sig);
  localStorage.setItem(KEY(user), pk);
  return agent;
}

/**
 * Withdraw perps USDC to the account's own address on Arbitrum. Signed by
 * the account's own key (a trading key cannot withdraw), so the built-in
 * wallet's secret is used for this one signature and dropped.
 */
export async function withdrawWithSecret(user: string, kind: SecretKind, secret: string, index: number, amount: string) {
  const owner = kind === 'phrase' ? mnemonicToAccount(secret, { addressIndex: index }) : privateKeyToAccount(secret as `0x${string}`);
  if (owner.address.toLowerCase() !== user.toLowerCase()) throw new Error('That key is not this account.');
  const time = nonce();
  const chainId = 42161;
  const sig = await owner.signTypedData(withdrawTypedData(owner.address, amount, time, chainId));
  return postWithdraw(owner.address, amount, time, chainId, sig);
}

export async function withdrawWithProvider(user: `0x${string}`, provider: Eip1193, amount: string) {
  const chainId = parseInt((await provider.request({ method: 'eth_chainId' })) as string, 16);
  const time = nonce();
  const wallet = createWalletClient({ account: user, transport: custom(provider) });
  const sig = await wallet.signTypedData(withdrawTypedData(user, amount, time, chainId));
  return postWithdraw(user, amount, time, chainId, sig);
}

/**
 * Approve with a browser wallet or WalletConnect. The signature is made on
 * the wallet's current network (wallets refuse typed data for another
 * chain), which Hyperliquid accepts.
 */
export async function approveWithProvider(user: `0x${string}`, provider: Eip1193) {
  const chainId = parseInt((await provider.request({ method: 'eth_chainId' })) as string, 16);
  const pk = generatePrivateKey();
  const agent = privateKeyToAccount(pk);
  const n = nonce();
  const wallet = createWalletClient({ account: user, transport: custom(provider) });
  const sig = await wallet.signTypedData(approveAgentTypedData(agent.address, n, chainId));
  await postApproveAgent(agent.address, n, chainId, sig);
  localStorage.setItem(KEY(user), pk);
  return agent;
}
