'use client';

import { useMemo } from 'react';
import { encode } from 'uqr';

/**
 * The receive QR: round finder eyes, round
 * data modules, high error correction, and the asset's mark in a paper circle
 * in the middle when the code is big enough to carry one.
 */
export function QrCode({ data, size = 280, logo }: { data: string; size?: number; logo?: string | null }) {
  const qr = useMemo(() => encode(data || 'empty', { ecc: 'H', border: 0 }), [data]);
  const n = qr.size;
  const ink = '#0a0b09';
  const inFinder = (x: number, y: number) =>
    (x < 7 && y < 7) || (x >= n - 7 && y < 7) || (x < 7 && y >= n - 7);
  // Room for the mark: about a fifth of the code, which ECC H recovers.
  const showLogo = !!logo && size >= 180;
  const hole = showLogo ? Math.ceil(n * 0.22) | 1 : 0;
  const h0 = (n - hole) / 2;
  const inHole = (x: number, y: number) => showLogo && x >= h0 && x < h0 + hole && y >= h0 && y < h0 + hole;

  const dots: React.ReactNode[] = [];
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (!qr.data[y]![x] || inFinder(x, y) || inHole(x, y)) continue;
      dots.push(<circle key={`${x}-${y}`} cx={x + 0.5} cy={y + 0.5} r={0.43} />);
    }
  }
  const eye = (x: number, y: number) => (
    <g key={`e${x}${y}`}>
      <circle cx={x + 3.5} cy={y + 3.5} r={3} fill="none" stroke={ink} strokeWidth={1} />
      <circle cx={x + 3.5} cy={y + 3.5} r={1.5} fill={ink} />
    </g>
  );

  return (
    <svg width={size} height={size} viewBox={`-0.5 -0.5 ${n + 1} ${n + 1}`} role="img" aria-label="QR code of the address" shapeRendering="geometricPrecision">
      <rect x={-0.5} y={-0.5} width={n + 1} height={n + 1} fill="#fff" />
      <g fill={ink}>{dots}</g>
      {eye(0, 0)}
      {eye(n - 7, 0)}
      {eye(0, n - 7)}
      {showLogo && (
        <>
          <circle cx={n / 2} cy={n / 2} r={hole / 2} fill="#fff" />
          <image href={logo!} x={n / 2 - hole * 0.38} y={n / 2 - hole * 0.38} width={hole * 0.76} height={hole * 0.76} clipPath="circle()" />
        </>
      )}
    </svg>
  );
}
