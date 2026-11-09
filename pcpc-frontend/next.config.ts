import type { NextConfig } from 'next';

/**
 * The browser only ever talks to this app. `/api/v1/*` is proxied to the backend, so the
 * backend's HttpOnly cookies are first-party and no CORS setup is needed (Engineering Rule 6).
 *
 * BACKEND_URL     where the API runs (default: local development).
 * DEV_ORIGINS     comma-separated hostnames allowed to load the dev server, for testing on a
 *                 phone or tablet over Wi-Fi, e.g. DEV_ORIGINS=192.168.1.20
 */
const backendUrl = (process.env.BACKEND_URL ?? 'http://localhost:5000').replace(/\/+$/, '');
const devOrigins = (process.env.DEV_ORIGINS ?? '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

const nextConfig: NextConfig = {
  allowedDevOrigins: devOrigins,
  async rewrites() {
    return [{ source: '/api/v1/:path*', destination: `${backendUrl}/api/v1/:path*` }];
  },
};

export default nextConfig;
