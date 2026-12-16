'use client';

// The built-in wallets: each one a secret (recovery phrase or private key)
// encrypted with the user's password and kept in this browser only. Nothing
// about them is ever sent to a server.
//
// PBKDF2-SHA256 (600,000 rounds, OWASP 2023) derives an AES-256-GCM key per
// wallet (own salt and IV). One password unlocks them all. The decrypted
// secret lives only in memory, for the one operation that needs it.
//
// What is NOT encrypted: wallet and account names and their public
// addresses, so the app can list and switch accounts while locked secrets
// stay sealed. An address is public by nature; the secret is not.

import { english, generateMnemonic, mnemonicToAccount, privateKeyToAccount } from 'viem/accounts';
import { validateMnemonic } from '@scure/bip39';
import { wordlist } from '@scure/bip39/wordlists/english';

const STORE = 'crowdperps.vault.v2';
const LEGACY = 'crowdperps.vault.v1';
const ROUNDS = 600_000;
/** Accounts per recovery phrase. */
export const MAX_ACCOUNTS = 50;

export type SecretKind = 'phrase' | 'key';

export interface Account {
  index: number;
  name: string;
  address: `0x${string}`;
}

export interface WalletMeta {
  id: string;
  kind: SecretKind;
  name: string;
  accounts: Account[];
}

interface StoredWallet extends WalletMeta {
  salt: string;
  iv: string;
  ct: string;
}

interface Store {
  v: 2;
  wallets: StoredWallet[];
  active: { wallet: string; index: number } | null;
}

const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const newId = () => b64(crypto.getRandomValues(new Uint8Array(9))).replace(/[+/=]/g, '');

async function keyFrom(password: string, salt: Uint8Array) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations: ROUNDS },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

async function seal(secret: string, password: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await keyFrom(password, salt);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, key, new TextEncoder().encode(secret)));
  return { salt: b64(salt), iv: b64(iv), ct: b64(ct) };
}

async function unseal(w: StoredWallet, password: string): Promise<string | null> {
  try {
    const key = await keyFrom(password, unb64(w.salt));
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(w.iv) as BufferSource }, key, unb64(w.ct) as BufferSource);
    return new TextDecoder().decode(pt);
  } catch {
    return null;
  }
}

// ── Store ──────────────────────────────────────────────────────────────────

function read(): Store {
  try {
    const raw = localStorage.getItem(STORE);
    if (raw) {
      const s = JSON.parse(raw) as Store;
      if (s.v === 2 && Array.isArray(s.wallets)) return s;
    }
    // Migrate the single-wallet format: same ciphertext, one account.
    const old = localStorage.getItem(LEGACY);
    if (old) {
      const o = JSON.parse(old) as { v: 1; kind: SecretKind; address: `0x${string}`; salt: string; iv: string; ct: string };
      const id = newId();
      const s: Store = {
        v: 2,
        wallets: [{ id, kind: o.kind, name: 'Wallet 1', salt: o.salt, iv: o.iv, ct: o.ct, accounts: [{ index: 0, name: 'Account 1', address: o.address }] }],
        active: { wallet: id, index: 0 },
      };
      write(s);
      localStorage.removeItem(LEGACY);
      return s;
    }
  } catch {
    // Unreadable: treat as empty rather than overwrite it.
  }
  return { v: 2, wallets: [], active: null };
}

function write(s: Store) {
  localStorage.setItem(STORE, JSON.stringify(s));
}

const meta = (w: StoredWallet): WalletMeta => ({ id: w.id, kind: w.kind, name: w.name, accounts: w.accounts });

export function wallets(): WalletMeta[] {
  return read().wallets.map(meta);
}

/** The account in use, or the first one when the remembered one is gone. */
export function active(): { wallet: WalletMeta; account: Account } | null {
  const s = read();
  const pick = (wid: string, idx: number) => {
    const w = s.wallets.find((x) => x.id === wid);
    const a = w?.accounts.find((x) => x.index === idx);
    return w && a ? { wallet: meta(w), account: a } : null;
  };
  if (s.active) {
    const p = pick(s.active.wallet, s.active.index);
    if (p) return p;
  }
  const w = s.wallets[0];
  return w && w.accounts[0] ? { wallet: meta(w), account: w.accounts[0] } : null;
}

export function setActive(walletId: string, index: number) {
  const s = read();
  if (!s.wallets.some((w) => w.id === walletId && w.accounts.some((a) => a.index === index))) return;
  s.active = { wallet: walletId, index };
  write(s);
}

/** True when [password] opens this browser's wallets (or there are none yet). */
export async function checkPassword(password: string): Promise<boolean> {
  const w = read().wallets[0];
  return w ? (await unseal(w, password)) !== null : true;
}

// ── Secrets ────────────────────────────────────────────────────────────────

/** A new recovery phrase: 24 words (256 bits), or 12. */
export const newPhrase = (words: 12 | 24 = 24) => generateMnemonic(english, words === 24 ? 256 : 128);

export function normalisePhrase(p: string) {
  return p.trim().toLowerCase().split(/\s+/).join(' ');
}

export function phraseError(p: string): string | null {
  const n = normalisePhrase(p).split(' ').filter(Boolean).length;
  if (![12, 15, 18, 21, 24].includes(n)) return 'A recovery phrase has 12 or 24 words.';
  if (!validateMnemonic(normalisePhrase(p), wordlist)) return 'That phrase has a wrong word or is out of order.';
  return null;
}

export function normaliseKey(k: string): `0x${string}` {
  const t = k.trim();
  return (t.startsWith('0x') ? t : `0x${t}`) as `0x${string}`;
}

export function keyError(k: string): string | null {
  const t = normaliseKey(k);
  if (!/^0x[0-9a-fA-F]{64}$/.test(t)) return 'A private key is 64 hex characters, optionally starting with 0x.';
  try {
    privateKeyToAccount(t);
    return null;
  } catch {
    return 'That is not a valid private key.';
  }
}

/** Account [index] of a phrase (m/44'/60'/0'/0/index, as MetaMask), or the key's account. */
export function addressOf(kind: SecretKind, secret: string, index = 0): `0x${string}` {
  return kind === 'phrase'
    ? mnemonicToAccount(normalisePhrase(secret), { addressIndex: index }).address
    : privateKeyToAccount(normaliseKey(secret)).address;
}

export function passwordError(p: string): string | null {
  if (p.length < 8) return 'Use at least 8 characters.';
  return null;
}

/** Which existing wallet already holds [address], if any. */
export function walletHolding(address: string): WalletMeta | null {
  const a = address.toLowerCase();
  return wallets().find((w) => w.accounts.some((x) => x.address.toLowerCase() === a)) ?? null;
}

// ── Changes ────────────────────────────────────────────────────────────────

/**
 * Add a wallet. With wallets already here, [password] must be the one that
 * opens them, so a single password keeps unlocking everything.
 */
export async function addWallet(kind: SecretKind, secret: string, password: string): Promise<{ ok: true; account: Account; wallet: string } | { ok: false; error: string }> {
  if (!(await checkPassword(password))) return { ok: false, error: 'Wrong password.' };
  const clean = kind === 'phrase' ? normalisePhrase(secret) : normaliseKey(secret);
  const address = addressOf(kind, clean, 0);
  const existing = walletHolding(address);
  if (existing) return { ok: false, error: `This is already here as ${existing.name}.` };
  const s = read();
  const id = newId();
  const sealed = await seal(clean, password);
  const account: Account = { index: 0, name: 'Account 1', address };
  const name = `${kind === 'phrase' ? 'Wallet' : 'Key'} ${s.wallets.filter((w) => w.kind === kind).length + 1}`;
  s.wallets.push({ id, kind, name, ...sealed, accounts: [account] });
  s.active = { wallet: id, index: 0 };
  write(s);
  return { ok: true, account, wallet: id };
}

/** The next account of a recovery phrase. Needs the password to derive it. */
export async function addAccount(walletId: string, password: string): Promise<{ ok: true; account: Account } | { ok: false; error: string }> {
  const s = read();
  const w = s.wallets.find((x) => x.id === walletId);
  if (!w) return { ok: false, error: 'That wallet is gone.' };
  if (w.kind !== 'phrase') return { ok: false, error: 'A private key has only one account.' };
  if (w.accounts.length >= MAX_ACCOUNTS) return { ok: false, error: `Up to ${MAX_ACCOUNTS} accounts per phrase.` };
  const secret = await unseal(w, password);
  if (secret === null) return { ok: false, error: 'Wrong password.' };
  const index = Math.max(-1, ...w.accounts.map((a) => a.index)) + 1;
  const account: Account = { index, name: `Account ${index + 1}`, address: addressOf('phrase', secret, index) };
  w.accounts.push(account);
  s.active = { wallet: w.id, index };
  write(s);
  return { ok: true, account };
}

const cleanName = (n: string) => n.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 32);

export function renameAccount(walletId: string, index: number, name: string) {
  const s = read();
  const a = s.wallets.find((w) => w.id === walletId)?.accounts.find((x) => x.index === index);
  const n = cleanName(name);
  if (a && n) {
    a.name = n;
    write(s);
  }
}

export function renameWallet(walletId: string, name: string) {
  const s = read();
  const w = s.wallets.find((x) => x.id === walletId);
  const n = cleanName(name);
  if (w && n) {
    w.name = n;
    write(s);
  }
}

/** Hide an account from the list (not the first: a phrase always shows one). */
export function removeAccount(walletId: string, index: number) {
  const s = read();
  const w = s.wallets.find((x) => x.id === walletId);
  if (!w || w.accounts.length <= 1) return;
  w.accounts = w.accounts.filter((a) => a.index !== index);
  if (s.active?.wallet === walletId && s.active.index === index) s.active = { wallet: walletId, index: w.accounts[0]!.index };
  write(s);
}

export function removeWallet(walletId: string) {
  const s = read();
  s.wallets = s.wallets.filter((w) => w.id !== walletId);
  if (s.active?.wallet === walletId) s.active = s.wallets[0] ? { wallet: s.wallets[0].id, index: s.wallets[0].accounts[0]!.index } : null;
  write(s);
}

/** A wallet's secret, or null when the password is wrong. */
export async function open(walletId: string, password: string): Promise<string | null> {
  const w = read().wallets.find((x) => x.id === walletId);
  return w ? unseal(w, password) : null;
}

/**
 * Re-encrypt every wallet under [next]. All or nothing: each secret is
 * decrypted and resealed in memory first, and the store is written once.
 */
export async function changePassword(current: string, next: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const err = passwordError(next);
  if (err) return { ok: false, error: err };
  const s = read();
  const resealed: StoredWallet[] = [];
  for (const w of s.wallets) {
    const secret = await unseal(w, current);
    if (secret === null) return { ok: false, error: 'Wrong current password.' };
    resealed.push({ ...w, ...(await seal(secret, next)) });
  }
  write({ ...s, wallets: resealed });
  return { ok: true };
}

// ── Auto-lock ──────────────────────────────────────────────────────────────

const LOCK_KEY = 'crowdperps.autolock.v1';
/** Minutes of inactivity before the built-in wallets lock. 0 = only on tab close. */
export const LOCK_CHOICES = [1, 5, 15, 60, 0] as const;

export function autoLockMinutes(): number {
  const n = Number(localStorage.getItem(LOCK_KEY));
  return (LOCK_CHOICES as readonly number[]).includes(n) ? n : 15;
}

export function setAutoLockMinutes(n: number) {
  if ((LOCK_CHOICES as readonly number[]).includes(n)) localStorage.setItem(LOCK_KEY, String(n));
}
