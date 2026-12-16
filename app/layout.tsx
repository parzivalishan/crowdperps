import type { Metadata, Viewport } from 'next';
import { Bricolage_Grotesque, DM_Mono, Instrument_Sans } from 'next/font/google';
import { AppShell } from '@/components/AppShell';
import { WalletProvider } from '@/components/WalletProvider';
import './globals.css';

const display = Bricolage_Grotesque({ subsets: ['latin'], weight: ['600', '700'], variable: '--font-display' });
const sans = Instrument_Sans({ subsets: ['latin'], weight: ['400', '500', '600', '700'], variable: '--font-sans' });
// DM Mono: a plain zero (no dot, no slash).
const mono = DM_Mono({ subsets: ['latin'], weight: ['400', '500'], variable: '--font-mono' });

export const metadata: Metadata = {
  title: 'Crowd Perps · trader calls on Hyperliquid',
  description: 'Hyperliquid perps and spot with the calls of traders on X and Telegram on the chart, from Centaur.',
  icons: { icon: '/icon.svg', apple: '/icon.svg' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#0a0b09',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${sans.variable} ${mono.variable}`}>
      <body>
        <WalletProvider>
          <AppShell>{children}</AppShell>
        </WalletProvider>
      </body>
    </html>
  );
}
