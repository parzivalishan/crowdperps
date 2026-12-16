// Hyperliquid exchange actions, signed in the browser and posted straight
// to api.hyperliquid.xyz. Mirrors the official SDK (hyperliquid-python-sdk).
//
// L1 actions (orders, cancels, leverage) are signed by an AGENT key: a
// trading-only key the user approves once. An agent can place and cancel
// orders; it cannot withdraw or transfer. The user's own key signs only the
// approval (a user-signed EIP-712 message).

import { concat, keccak256, toHex, type Hex } from 'viem';
import type { LocalAccount } from 'viem/accounts';
import { pack, type Packable } from './msgpack';

const API = 'https://api.hyperliquid.xyz';
const ZERO = '0x0000000000000000000000000000000000000000' as const;

// ── Numbers on the wire ────────────────────────────────────────────────────

/** Plain decimal, no exponent, no trailing zeros (the SDK's float_to_wire). */
export function wire(x: number): string {
  if (!Number.isFinite(x)) throw new Error('Not a number');
  let s = x.toFixed(8);
  if (Math.abs(Number(s) - x) >= 1e-12) throw new Error(`Too many decimals: ${x}`);
  if (s.includes('.')) s = s.replace(/0+$/, '').replace(/\.$/, '');
  return s === '-0' ? '0' : s;
}

/**
 * A price the exchange accepts: at most 5 significant figures and at most
 * (6 perps / 8 spot) − szDecimals decimals. Integers are always allowed.
 */
export function roundPx(px: number, szDecimals: number, spot: boolean): number {
  if (Number.isInteger(px)) return px;
  const decimals = Math.max(0, (spot ? 8 : 6) - szDecimals);
  return Number(Number(px.toPrecision(5)).toFixed(decimals));
}

/** A size rounded down to the asset's lot (szDecimals). */
export function roundSz(sz: number, szDecimals: number): number {
  const f = 10 ** szDecimals;
  return Math.floor(sz * f + 1e-9) / f;
}

// ── Signing ────────────────────────────────────────────────────────────────

let lastNonce = 0;
/** Milliseconds, strictly increasing within the tab. */
export function nonce(): number {
  lastNonce = Math.max(Date.now(), lastNonce + 1);
  return lastNonce;
}

/** keccak(msgpack(action) ‖ nonce (8 bytes BE) ‖ 0x00) — no vault, no expiry. */
export function actionHash(action: Packable, n: number): Hex {
  const nb = new Uint8Array(8);
  new DataView(nb.buffer).setBigUint64(0, BigInt(n));
  return keccak256(concat([toHex(pack(action)), toHex(nb), '0x00']));
}

const split = (sig: Hex) => ({ r: `0x${sig.slice(2, 66)}`, s: `0x${sig.slice(66, 130)}`, v: parseInt(sig.slice(130, 132), 16) });

export async function signL1(agent: LocalAccount, action: Packable, n: number) {
  const sig = await agent.signTypedData({
    domain: { name: 'Exchange', version: '1', chainId: 1337, verifyingContract: ZERO },
    types: { Agent: [{ name: 'source', type: 'string' }, { name: 'connectionId', type: 'bytes32' }] },
    primaryType: 'Agent',
    // "a" is mainnet's phantom-agent source.
    message: { source: 'a', connectionId: actionHash(action, n) },
  });
  return split(sig);
}

/** What the user's wallet signs to approve an agent. */
export function approveAgentTypedData(agentAddress: string, n: number, signatureChainId: number) {
  return {
    domain: { name: 'HyperliquidSignTransaction', version: '1', chainId: signatureChainId, verifyingContract: ZERO },
    types: {
      'HyperliquidTransaction:ApproveAgent': [
        { name: 'hyperliquidChain', type: 'string' },
        { name: 'agentAddress', type: 'address' },
        { name: 'agentName', type: 'string' },
        { name: 'nonce', type: 'uint64' },
      ],
    },
    primaryType: 'HyperliquidTransaction:ApproveAgent' as const,
    message: { hyperliquidChain: 'Mainnet', agentAddress: agentAddress.toLowerCase() as `0x${string}`, agentName: AGENT_NAME, nonce: BigInt(n) },
  };
}

// ── Funds in and out (Arbitrum) ────────────────────────────────────────────

/** Hyperliquid's Bridge2 on Arbitrum One. Native USDC sent here is credited to the sender. */
export const BRIDGE = '0x2Df1c51E09aECF9cacB7bc98cB1742757f163dF7' as const;
/** USDC below this sent to the bridge is not credited and is lost (Hyperliquid docs). */
export const MIN_DEPOSIT = 5;
/** withdraw3: a flat fee taken from the amount, and the smallest amount accepted. */
export const WITHDRAW_FEE = 1;
export const MIN_WITHDRAW = 2;

/** What the user's own key signs to withdraw perps USDC to [destination] on Arbitrum. */
export function withdrawTypedData(destination: string, amount: string, time: number, signatureChainId: number) {
  return {
    domain: { name: 'HyperliquidSignTransaction', version: '1', chainId: signatureChainId, verifyingContract: ZERO },
    types: {
      'HyperliquidTransaction:Withdraw': [
        { name: 'hyperliquidChain', type: 'string' },
        { name: 'destination', type: 'string' },
        { name: 'amount', type: 'string' },
        { name: 'time', type: 'uint64' },
      ],
    },
    primaryType: 'HyperliquidTransaction:Withdraw' as const,
    message: { hyperliquidChain: 'Mainnet', destination, amount, time: BigInt(time) },
  };
}

export async function postWithdraw(destination: string, amount: string, time: number, signatureChainId: number, sig: Hex) {
  return post({
    action: {
      type: 'withdraw3',
      hyperliquidChain: 'Mainnet',
      signatureChainId: `0x${signatureChainId.toString(16)}`,
      // Hashed verbatim as a string: must match what was signed.
      destination,
      amount,
      time,
    },
    nonce: time,
    signature: split(sig),
  });
}

/** Named, so approving again replaces this app's key and no other. */
export const AGENT_NAME = 'crowdperps';

// ── Posting ────────────────────────────────────────────────────────────────

export class ExchangeError extends Error {}

async function post(body: unknown) {
  const res = await fetch(`${API}/exchange`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  const j = (await res.json().catch(() => null)) as { status?: string; response?: unknown } | null;
  if (!res.ok || !j) throw new ExchangeError(`Hyperliquid answered ${res.status}`);
  if (j.status !== 'ok') throw new ExchangeError(typeof j.response === 'string' ? j.response : 'Hyperliquid refused the request.');
  return j.response as { type: string; data?: { statuses?: Status[] } };
}

export async function postApproveAgent(agentAddress: string, n: number, signatureChainId: number, sig: Hex) {
  return post({
    action: {
      type: 'approveAgent',
      hyperliquidChain: 'Mainnet',
      signatureChainId: `0x${signatureChainId.toString(16)}`,
      agentAddress: agentAddress.toLowerCase(),
      agentName: AGENT_NAME,
      nonce: n,
    },
    nonce: n,
    signature: split(sig),
  });
}

async function l1(agent: LocalAccount, action: Packable) {
  const n = nonce();
  const signature = await signL1(agent, action, n);
  return post({ action, nonce: n, signature, vaultAddress: null });
}

// ── Actions ────────────────────────────────────────────────────────────────

export type Tif = 'Gtc' | 'Ioc' | 'Alo';
export interface OrderInput {
  asset: number;
  isBuy: boolean;
  px: string;
  sz: string;
  reduceOnly: boolean;
  tif: Tif;
}
export type Status = { resting?: { oid: number }; filled?: { totalSz: string; avgPx: string; oid: number }; error?: string };

export async function placeOrder(agent: LocalAccount, o: OrderInput): Promise<Status> {
  // Key order is the documented one: a, b, p, s, r, t. It is what gets hashed.
  const action = {
    type: 'order',
    orders: [{ a: o.asset, b: o.isBuy, p: o.px, s: o.sz, r: o.reduceOnly, t: { limit: { tif: o.tif } } }],
    grouping: 'na',
  };
  const r = await l1(agent, action);
  const st = r.data?.statuses?.[0];
  if (!st) throw new ExchangeError('No answer for the order.');
  if (st.error) throw new ExchangeError(st.error);
  return st;
}

/**
 * An entry order with a take-profit and/or stop-loss attached
 * (`normalTpsl`): one signature, and the exits only become live once the
 * entry fills. Exits are reduce-only market triggers with 10% slippage, as
 * Hyperliquid's own app sends them.
 */
export async function placeOrderWithTpsl(
  agent: LocalAccount,
  o: OrderInput,
  exits: { tp?: number; sl?: number },
  szDecimals: number,
): Promise<Status> {
  const exit = (triggerPx: number, tpsl: 'tp' | 'sl') => {
    const closeBuy = !o.isBuy;
    const limit = roundPx(triggerPx * (closeBuy ? 1.1 : 0.9), szDecimals, false);
    const trig = roundPx(triggerPx, szDecimals, false);
    // Key order is the SDK's: a, b, p, s, r, t; trigger is isMarket, triggerPx, tpsl.
    return { a: o.asset, b: closeBuy, p: wire(limit), s: o.sz, r: true, t: { trigger: { isMarket: true, triggerPx: wire(trig), tpsl } } };
  };
  const orders: Packable[] = [{ a: o.asset, b: o.isBuy, p: o.px, s: o.sz, r: o.reduceOnly, t: { limit: { tif: o.tif } } }];
  if (exits.tp) orders.push(exit(exits.tp, 'tp'));
  if (exits.sl) orders.push(exit(exits.sl, 'sl'));
  const r = await l1(agent, { type: 'order', orders, grouping: orders.length > 1 ? 'normalTpsl' : 'na' });
  const sts = r.data?.statuses ?? [];
  const st = sts[0];
  if (!st) throw new ExchangeError('No answer for the order.');
  if (st.error) throw new ExchangeError(st.error);
  const bad = sts.slice(1).find((s) => typeof s === 'object' && s && 'error' in s) as { error: string } | undefined;
  if (bad) throw new ExchangeError(`Order placed, but the take-profit/stop-loss was refused: ${bad.error}`);
  return st;
}

export async function cancelOrders(agent: LocalAccount, cancels: { asset: number; oid: number }[]) {
  const r = await l1(agent, { type: 'cancel', cancels: cancels.map((c) => ({ a: c.asset, o: c.oid })) });
  const errs = (r.data?.statuses ?? []).filter((s) => typeof s === 'object' && s && 'error' in s) as { error: string }[];
  if (errs.length) throw new ExchangeError(errs[0]!.error);
}

export async function updateLeverage(agent: LocalAccount, asset: number, leverage: number, isCross: boolean) {
  await l1(agent, { type: 'updateLeverage', asset, isCross, leverage });
}

/** True when the exchange no longer knows this agent (expired or replaced). */
export const agentGone = (e: unknown) => /does not exist|not.*api wallet|agent/i.test(String((e as Error)?.message ?? e));
