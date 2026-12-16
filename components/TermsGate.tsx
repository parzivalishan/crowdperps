'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { LogoMark } from './Logo';

/** Bump when the terms change: everyone is asked again. */
const VERSION = '2026-12-16';
const KEY = 'crowdperps.terms.v1';

export const TERMS_VERSION = VERSION;

/**
 * Shown on first open, over everything, until the terms are accepted. Nothing
 * behind it can be used meanwhile (the page is inert and does not scroll).
 * Acceptance is kept in this browser with the version and the time.
 */
export function TermsGate() {
  const [need, setNeed] = useState(false);
  const [agree, setAgree] = useState(false);

  useEffect(() => {
    try {
      const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { version?: string } | null;
      setNeed(v?.version !== VERSION);
    } catch {
      setNeed(true);
    }
  }, []);

  useEffect(() => {
    if (!need) return;
    const app = document.querySelector('.app');
    app?.setAttribute('inert', '');
    document.body.style.overflow = 'hidden';
    return () => {
      app?.removeAttribute('inert');
      document.body.style.overflow = '';
    };
  }, [need]);

  if (!need) return null;

  const accept = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify({ version: VERSION, at: new Date().toISOString() }));
    } catch {}
    setNeed(false);
  };

  // On <body>, outside the app it makes inert, so the gate itself stays usable.
  return createPortal(
    <div className="terms-scrim" role="dialog" aria-modal="true" aria-labelledby="terms-title">
      <div className="terms">
        <div className="terms-head">
          <LogoMark size={36} />
          <div>
            <h2 id="terms-title">Before you start</h2>
            <p>Terms of use · version {VERSION}</p>
          </div>
        </div>
        <div className="terms-body">
          <TermsText />
        </div>
        <div className="terms-foot">
          <label className="check">
            <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
            I have read and accept these terms, and I understand the risks of trading with leverage.
          </label>
          <button className="btn" disabled={!agree} onClick={accept}>Accept and continue</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** The terms themselves, shared by the gate and the /terms page. */
export function TermsText() {
  return (
    <>
      <p>
        Crowd Perps (&ldquo;the app&rdquo;) is a free, open-source interface. It shows Hyperliquid markets next to trader calls
        published by Centaur, and lets you sign orders and transfers with your own wallet. By using it you agree to the
        following.
      </p>

      <h3>1. Not financial advice</h3>
      <ul>
        <li>Nothing in the app is investment, financial, legal or tax advice, or a recommendation to buy or sell anything.</li>
        <li>Trader calls are what third parties posted on X or Telegram, collected by Centaur. Their price is the price they posted, not a fill. Win rates and returns describe the past and say nothing reliable about the future.</li>
        <li>Copying a call is your own decision. You choose the size, margin, leverage, take-profit and stop-loss.</li>
      </ul>

      <h3>2. Risk</h3>
      <ul>
        <li>Perpetual futures with leverage can lose your whole margin quickly. Positions can be liquidated, and prices can gap past a stop-loss.</li>
        <li>Crypto assets are volatile. Only trade what you can afford to lose.</li>
        <li>Orders and transfers on a blockchain are final. A mistyped address or amount cannot be reversed by anyone.</li>
      </ul>

      <h3>3. Your keys, your responsibility</h3>
      <ul>
        <li>The built-in wallet is created and kept only in this browser, encrypted with your password. We never receive your recovery phrase, private key or password, and cannot recover them.</li>
        <li>If you lose your recovery phrase and your password, your funds are lost. Write the phrase on paper and keep it offline. Anyone who sees it can take your funds.</li>
        <li>Clearing this browser&apos;s site data removes the wallet from this browser. Your funds stay on-chain and come back when you import the phrase again.</li>
        <li>Enabling trading creates a trading-only key in this browser, approved by your wallet. It can place and cancel orders on Hyperliquid; it cannot withdraw or transfer funds.</li>
      </ul>

      <h3>4. Third parties</h3>
      <ul>
        <li>Trading happens on Hyperliquid. Prices, balances and order results come from Hyperliquid and public blockchain nodes; trader calls come from Centaur. We do not control them, and they can be delayed, wrong or unavailable.</li>
        <li>Deposits go to Hyperliquid&apos;s bridge on Arbitrum. Hyperliquid does not credit deposits under 5 USDC, and they are lost. Withdrawals carry Hyperliquid&apos;s fee.</li>
        <li>Browser wallets and WalletConnect are separate products with their own terms.</li>
      </ul>

      <h3>5. Eligibility</h3>
      <ul>
        <li>You must be of legal age where you live, and allowed by your local law to use derivatives and crypto assets. Do not use the app where that is not permitted, or if you are subject to sanctions.</li>
        <li>Hyperliquid&apos;s own terms and restrictions apply to anything you do on Hyperliquid.</li>
      </ul>

      <h3>6. No warranty, limited liability</h3>
      <ul>
        <li>The app is provided &ldquo;as is&rdquo;, without warranties of any kind. It may contain bugs, and features can change or stop working.</li>
        <li>To the extent the law allows, the authors are not liable for any loss, including trading losses, liquidations, lost funds, lost keys, or losses from third-party services or data.</li>
      </ul>

      <h3>7. Privacy</h3>
      <ul>
        <li>No account, no sign-up, no tracking cookies. The app reads public data for your address (balances, positions) through its own server and public nodes.</li>
        <li>This browser keeps your encrypted wallet, settings, the trading key and your acceptance of these terms. Remove them any time from Security or by clearing site data.</li>
      </ul>

      <h3>8. Changes</h3>
      <p>These terms can change. When they do, you will be asked to accept the new version before continuing.</p>
    </>
  );
}
