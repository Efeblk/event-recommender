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
      </head>
      <body>{children}</body>
    </html>
  );
}
