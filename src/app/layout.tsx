import type { Metadata, Viewport } from 'next';
import './globals.css';
import RefreshScreen from '../components/RefreshScreen';

export const metadata: Metadata = {
  metadataBase: new URL('https://gamestat.eu'),
  title: 'gamestat.eu',
  description: 'One app for all your competitive games. Whether you’re grinding CS2, League of Legends, Valorant, Chess.com, Clash Royale, or TFT, gamestat.eu turns your raw match history into clear, actionable insights. Monitor your progress over time, see what actually works, and uncover areas to improve, all in one place, starting completely free.',
  openGraph: {
    title: 'gamestat.eu — One app for all your competitive games',
    description: 'One app for all your competitive games. Whether you’re grinding CS2, League of Legends, Valorant, Chess.com, Clash Royale, or TFT, gamestat.eu turns your raw match history into clear, actionable insights. Monitor your progress over time, see what actually works, and uncover areas to improve, all in one place, starting completely free.',
    type: 'website',
    url: 'https://gamestat.eu',
    images: [{ url: '/share-preview-v4.png', width: 512, height: 512, alt: 'gamestat.eu logo' }],
  },
  twitter: {
    card: 'summary',
    title: 'gamestat.eu — One app for all your competitive games',
    description: 'One app for all your competitive games. Track your progress, see what works, and find new ways to improve.',
    images: ['/share-preview-v4.png'],
  },
  manifest: '/manifest.json',
  applicationName: 'gamestat.eu',
  icons: {
    icon: [
      { url: '/icon.svg', type: 'image/svg+xml' },
      { url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    shortcut: '/icon.svg',
    apple: '/icon-192.png',
  },
};
export const viewport: Viewport = { themeColor: '#f0a746', width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="pl" suppressHydrationWarning><head>
    <script type="application/ld+json" dangerouslySetInnerHTML={{__html: JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: 'gamestat.eu',
      url: 'https://gamestat.eu/',
      logo: 'https://gamestat.eu/share-preview-v4.png',
    })}} />
    <script dangerouslySetInnerHTML={{__html: `try{document.documentElement.classList.add('refresh-loading');document.documentElement.dataset.refreshStart=String(performance.now());setTimeout(function(){document.documentElement.classList.remove('refresh-loading')},8000)}catch(e){}`}} />
  </head><body><RefreshScreen/>{children}</body></html>;
}
