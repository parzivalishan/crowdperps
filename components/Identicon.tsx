'use client';

import { useMemo } from 'react';

// Jazzicon, as MetaMask draws it: the same address gives the same picture
// here and in MetaMask. The order of the PRNG draws is load-bearing.

const COLORS = [
  '#01888C', '#FC7500', '#034F5D', '#F73F01', '#FC1960', '#C7144C',
  '#F3C100', '#1598F2', '#2465E1', '#5C49E5', '#6E2FE5', '#E530E5',
];

/** MetaMask's seed: the first 8 hex digits of the address. */
function seedOf(address: string): number {
  const clean = address.toLowerCase().replace(/^0x/, '');
  const n = parseInt(clean.slice(0, 8), 16);
  if (Number.isFinite(n)) return n >>> 0;
  let h = 0;
  for (const ch of address) h = (Math.imul(h, 31) + ch.charCodeAt(0)) >>> 0;
  return h;
}

/** mulberry32, matching the Dart port bit for bit. */
function rng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1) >>> 0;
    t = (t ^ ((t + (Math.imul(t ^ (t >>> 7), t | 61) >>> 0)) >>> 0)) >>> 0;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hexToHsl(hex: string): [number, number, number] {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  let h: number;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  h *= 60;
  if (h < 0) h += 360;
  return [h, s, l];
}

function plan(address: string, shapeCount = 4) {
  const next = rng(seedOf(address));
  const amount = next() * 360;
  const rotation = next() * 30 - 15;
  const colors = COLORS.map((c) => {
    const [h, s, l] = hexToHsl(c);
    let hue = (h + amount + rotation) % 360;
    if (hue < 0) hue += 360;
    return `hsl(${hue.toFixed(2)} ${(s * 100).toFixed(2)}% ${(l * 100).toFixed(2)}%)`;
  });
  for (let i = colors.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [colors[i], colors[j]] = [colors[j]!, colors[i]!];
  }
  const shapes = [];
  for (let i = 0; i < shapeCount; i++) {
    const firstRot = next();
    const angle = Math.PI * 2 * firstRot;
    const velocity = (next() + i) / shapeCount;
    const secondRot = next();
    shapes.push({
      color: colors[(i + 1) % colors.length]!,
      dx: Math.cos(angle) * velocity,
      dy: Math.sin(angle) * velocity,
      rot: firstRot * 360 + secondRot * 180,
    });
  }
  return { background: colors[0]!, shapes };
}

/** The account picture: MetaMask's Jazzicon for an address. */
export function Identicon({ address, size = 24 }: { address: string; size?: number }) {
  const p = useMemo(() => plan(address), [address]);
  const id = `jz-${address.slice(2, 12)}`;
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden style={{ flex: 'none', borderRadius: '50%', boxShadow: '0 0 0 0.5px var(--line-2)' }}>
      <defs>
        <clipPath id={id}><circle cx="50" cy="50" r="50" /></clipPath>
      </defs>
      <g clipPath={`url(#${id})`}>
        <rect width="100" height="100" fill={p.background} />
        {p.shapes.map((s, i) => (
          <rect
            key={i}
            x={-50}
            y={-50}
            width={100}
            height={100}
            fill={s.color}
            transform={`translate(${50 + s.dx * 100} ${50 + s.dy * 100}) rotate(${s.rot})`}
          />
        ))}
      </g>
    </svg>
  );
}
