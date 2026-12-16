'use client';

import { createPortal } from 'react-dom';
import { useEffect, useState } from 'react';
import { Avatar } from './Avatar';
import { Close } from './icons';
import { CHAINS, chainById, type TokenInfoResponse } from '@/lib/chains';
import { addToken, customTokens } from '@/lib/wallet/tokens';

/**
 * Add an ERC-20 by its contract address. The name, symbol and decimals are
 * read from the contract itself, never typed, so a token cannot be added
 * under a false symbol or with decimals that misstate the balance.
 */
export function ImportTokenSheet({ onClose, chain: initial = 'ethereum' }: { onClose(): void; chain?: string }) {
  const [chain, setChain] = useState(initial);
  const [contract, setContract] = useState('');
  const [info, setInfo] = useState<TokenInfoResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const valid = /^0x[0-9a-fA-F]{40}$/.test(contract.trim());
  const already = valid && customTokens().some((t) => t.chain === chain && t.contract.toLowerCase() === contract.trim().toLowerCase());
  const builtIn = valid && chainById(chain)?.tokens.some((t) => t.contract?.toLowerCase() === contract.trim().toLowerCase());

  useEffect(() => {
    setInfo(null);
    setError(null);
    if (!valid) return;
    let live = true;
    setBusy(true);
    fetch(`/api/token/${chain}/${contract.trim()}`)
      .then(async (r) => {
        const body = await r.json();
        if (!live) return;
        if (r.ok) setInfo(body as TokenInfoResponse);
        else setError((body as { error?: string }).error ?? 'Could not read that contract.');
      })
      .catch(() => live && setError('Could not read that contract.'))
      .finally(() => live && setBusy(false));
    return () => {
      live = false;
    };
  }, [chain, contract, valid]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // At the top of the page, so the sheet centres on the window rather than
  // inside whichever animated panel opened it.
  return createPortal(
    <div className="scrim" onClick={onClose}>
      <div className="sheet" role="dialog" aria-label="Import a token" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2 className="page-title" style={{ fontSize: 24, margin: 0 }}>Import a token</h2>
          <button className="iconbtn" onClick={onClose} aria-label="Close"><Close size={20} /></button>
        </div>
        <div className="field">
          <label>Network</label>
          <div className="netgrid">
            {CHAINS.map((c) => (
              <button key={c.id} className={`netopt ${chain === c.id ? 'on' : ''}`} onClick={() => setChain(c.id)}>
                <Avatar srcs={[c.icon]} name={c.name} size={20} />
                {c.name}
              </button>
            ))}
          </div>
        </div>
        <div className="field">
          <label>Token contract address</label>
          <input
            className={`input mono ${contract && !valid ? 'bad' : info ? 'ok' : ''}`}
            placeholder="0x…"
            autoComplete="off"
            spellCheck={false}
            value={contract}
            onChange={(e) => setContract(e.target.value)}
          />
        </div>
        {busy && <div className="skel" style={{ height: 58 }} />}
        {error && <p className="error" style={{ margin: 0 }}>{error}</p>}
        {info && (
          <div className="found">
            <Avatar srcs={[]} name={info.symbol} size={34} />
            <span>
              <b>{info.symbol} · {info.name}</b>
              <small>{info.decimals} decimals on {chainById(info.chain)?.name}</small>
            </span>
          </div>
        )}
        <p className="hint" style={{ margin: 0 }}>
          Anyone can create a token with any name. Only add a contract you got from the project itself.
        </p>
        <button
          className="btn"
          disabled={!info || !!already || !!builtIn}
          onClick={() => {
            if (!info) return;
            addToken({ chain: info.chain, contract: info.contract as `0x${string}`, symbol: info.symbol, name: info.name, decimals: info.decimals });
            onClose();
          }}
        >
          {builtIn ? 'Already shown' : already ? 'Already added' : 'Add token'}
        </button>
      </div>
    </div>,
    document.body,
  );
}
