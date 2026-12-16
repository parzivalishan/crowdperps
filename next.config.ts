import type { NextConfig } from 'next';

// Production: a static export (./out) served by the Cloudflare Worker
// (worker/index.ts), which also answers /api/*.
//
// Development: `next dev` also loads files ending in `.dev.ts`, which adds
// app/api/[...path]/route.dev.ts. It answers /api/* with the same functions
// the Worker uses (worker/api.ts), so no wrangler is needed to work locally.
const dev = process.env.NODE_ENV === 'development';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // No floating Next.js badge in development; it covered the account button.
  devIndicators: false,
  // Lets a production build run beside `next dev` without sharing .next.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  pageExtensions: dev ? ['tsx', 'ts', 'dev.ts'] : ['tsx', 'ts'],
  ...(dev ? {} : { output: 'export' as const, images: { unoptimized: true } }),
};

export default nextConfig;
