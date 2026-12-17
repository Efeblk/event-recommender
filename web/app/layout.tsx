import type { Metadata } from 'next';
import './globals.css';
import { env } from '../lib/runtime-env.node.ts';

export const metadata: Metadata = {
  metadataBase: new URL(
    (env as unknown as { SITE_URL?: string }).SITE_URL ||
      'http://localhost:3001',
  ),
  title: 'Event Recommender — İstanbul’da sana göre bir şey var',
  icons: { icon: '/favicon.svg' },
  description:
    'Ne yapmak istediğini anlat. İstanbul’daki gerçek etkinlikler arasından sana uygun bir plan bul.',
  openGraph: {
    title: 'Event Recommender',
    description: 'İstanbul’da sana göre bir şey var.',
    locale: 'tr_TR',
    type: 'website',
    images: [{ url: '/og.png', width: 1731, height: 909 }],
  },
  twitter: {
    card: 'summary_large_image',
    images: ['/og.png'],
    title: 'Event Recommender',
    description: 'İstanbul’da sana göre bir şey var.',
  },
};
export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="tr">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {/* A <link> starts the font CSS download with the page, not after globals.css (no @import chain).
            The root layout covers every page, so the pages-router font rule does not apply. */}
        {/* oxlint-disable-next-line next/no-page-custom-font */}
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Newsreader:ital,opsz,wght@0,6..72,400..600;1,6..72,400..600&family=Plus+Jakarta+Sans:wght@400..700&display=swap"
        />
        <meta name="theme-color" content="#f5f3eb" />
      </head>
      <body>{children}</body>
    </html>
  );
}
