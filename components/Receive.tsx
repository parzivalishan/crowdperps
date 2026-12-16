'use client';

import { createPortal } from 'react-dom';
import { useEffect, useState } from 'react';
import { Check, Close, Copy, Share } from './icons';
import { Avatar } from './Avatar';
import { QrCode } from './QrCode';
import { CHAINS, chainById } from '@/lib/chains';

/**
 * Receive, laid out as in the wallet: what and where at the top (the network
 * can be changed here), the QR in its own box with the coin's mark, the full
 * address in its own box (Paper Mono, never shortened, tap to copy), Copy and
 * Share, and what to send. A bottom sheet on a phone, a dialog when wide.
 *
 * The address is the same on every EVM network; the network matters for
 * which coin arrives where, so it is always named.
 */
export function ReceiveSheet({
  address,
  chainId,
  symbol,
  logo,
  onClose,
}: {
  address: string;
  chainId: string;
  symbol?: string;
  logo?: string | null;
  onClose(): void;
}) {
  const [net, setNet] = useState(chainId);
  const [picking, setPicking] = useState(false);
  const [copied, setCopied] = useState(false);
  const [qrSize, setQrSize] = useState(300);
  const chain = chainById(net);
  // A token is tied to its network; changing network shows that network's coin.
  const tokenLocked = !!symbol && net === chainId;
  const shownSymbol = tokenLocked ? symbol : chain?.tokens[0]?.symbol;
  const shownLogo = tokenLocked ? logo : chain?.tokens[0]?.icon;
  const canShare = typeof navigator !== 'undefined' && 'share' in navigator;

  useEffect(() => {
    const w = Math.min(window.innerWidth, 480) - 40 - 32;
    // Fits the width (85%, at most 340) and leaves room for the address below on short windows.
    // 10% under the old size, and short windows give it less, so the whole sheet fits without scrolling.
    setQrSize(Math.max(140, Math.round(0.9 * Math.min(340, w * 0.85, window.innerHeight * 0.36))));
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [onClose]);

  const copy = async () => {
    await navigator.clipboard.writeText(address);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  // At the top of the page, so the sheet centres on the window rather than
  // inside whichever animated panel opened it.
  return createPortal(
    <div className="scrim" onClick={onClose}>
      <div className="sheet receive-sheet" role="dialog" aria-label="Receive" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2 className="page-title" style={{ fontSize: 24, margin: 0 }}>Receive {shownSymbol}</h2>
          <button className="iconbtn" onClick={onClose} aria-label="Close"><Close size={20} /></button>
        </div>

        <button className="netpill" onClick={() => setPicking((v) => !v)} aria-expanded={picking}>
          {chain && <Avatar srcs={[chain.icon]} name={chain.name} size={18} />}
          {chain?.name ?? 'Network'}
          <span className="sub" style={{ margin: 0 }}>· change</span>
        </button>
        {picking && (
          <div className="netgrid">
            {CHAINS.map((c) => (
              <button key={c.id} className={`netopt ${net === c.id ? 'on' : ''}`} onClick={() => (setNet(c.id), setPicking(false))}>
                <Avatar srcs={[c.icon]} name={c.name} size={20} />
                {c.name}
              </button>
            ))}
          </div>
        )}

        <div className="qrbox">
          <QrCode data={address} size={qrSize} logo={shownLogo} />
        </div>
        <button className="addrbox" onClick={copy} aria-label="Copy address">
          <span className="addr paper">{address}</span>
          <span className="copyicon">{copied ? <Check size={18} /> : <Copy size={18} />}</span>
        </button>
        <div className={canShare ? 'actions' : ''} style={{ marginTop: 0 }}>
          <button className="btn" onClick={copy}>{copied ? <><Check size={18} /> Copied</> : <><Copy size={18} /> Copy address</>}</button>
          {canShare && (
            <button className="btn secondary" onClick={() => navigator.share({ text: address }).catch(() => {})}>
              <Share size={18} /> Share
            </button>
          )}
        </div>
        <div className="warnbox">
          Send only <b>{shownSymbol}</b>{tokenLocked && chain && symbol !== chain.tokens[0]?.symbol ? '' : ' or tokens'} on <b>{chain?.name}</b> to this
          address. Coins sent on a network this wallet does not show may be hard to recover.
        </div>
      </div>
    </div>,
    document.body,
  );
}
