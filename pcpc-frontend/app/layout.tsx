import type { Metadata, Viewport } from 'next';
import { IBM_Plex_Mono, Manrope } from 'next/font/google';

import { Providers } from '@/components/providers';
import { THEME_SCRIPT } from '@/lib/theme';

import './globals.css';

const manrope = Manrope({ subsets: ['latin'], variable: '--font-manrope', display: 'swap' });
const ibmPlexMono = IBM_Plex_Mono({ subsets: ['latin'], weight: ['400', '500', '600'], variable: '--font-ibm-plex-mono', display: 'swap' });

export const metadata: Metadata = {
  applicationName: 'PCPC',
  title: { default: 'PCPC | Pleng Construction Project Control', template: '%s | PCPC' },
  description: 'Pleng Construction Project Control: inspections, instructions, progress and project records.',
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: 'PCPC', statusBarStyle: 'default' },
  icons: { apple: '/icons/apple-touch-icon.png' },
};

export const viewport: Viewport = {
  // Follows the device; the toggle changes it when the person chooses the other one.
  themeColor: [
    { media: '(prefers-color-scheme: dark)', color: '#1b1d22' },
    { media: '(prefers-color-scheme: light)', color: '#0e1438' },
  ],
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${manrope.variable} ${ibmPlexMono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="font-sans" suppressHydrationWarning>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
