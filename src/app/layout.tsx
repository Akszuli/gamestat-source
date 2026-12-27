import type { Metadata, Viewport } from 'next';
import './globals.css';
import RefreshScreen from '../components/RefreshScreen';

export const metadata: Metadata = {
  title: 'gamestat.eu',
  description: 'Statystyki, które pomagają grać świadomie. Analizuj formę w CS2, League of Legends i Valorant.',
  manifest: '/manifest.json',
  applicationName: 'gamestat.eu',
  icons: { icon: '/icon.svg', shortcut: '/icon.svg', apple: '/icon-192.png' },
};
export const viewport: Viewport = { themeColor: '#0b0d10', width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="pl" suppressHydrationWarning><head>
    <script dangerouslySetInnerHTML={{__html: `try{document.documentElement.classList.add('refresh-loading');document.documentElement.dataset.refreshStart=String(performance.now());setTimeout(function(){document.documentElement.classList.remove('refresh-loading')},8000)}catch(e){}`}} />
  </head><body><RefreshScreen/>{children}</body></html>;
}
