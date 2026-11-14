import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'Pleng Construction Project Control',
    short_name: 'PCPC',
    description: 'Inspections, instructions, progress and project records for PLENG projects.',
    start_url: '/projects',
    scope: '/',
    display: 'standalone',
    // Not "portrait": engineers hold tablets in landscape, and the app is built for both.
    orientation: 'any',
    background_color: '#f6f7f9',
    theme_color: '#0e1438',
    categories: ['business', 'productivity'],
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
