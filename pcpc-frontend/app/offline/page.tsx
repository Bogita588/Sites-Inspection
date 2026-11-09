import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = { title: 'Offline' };

export default function OfflinePage() {
  return (
    <main className="pcpc-safe-x flex min-h-dvh flex-col items-center justify-center text-center">
      <h1 className="text-2xl">You are offline</h1>
      <p className="mt-2 max-w-sm text-muted-foreground">Check your connection. Work saved on this device is kept and will sync when you are back online.</p>
      <Link href="/projects" className="pcpc-btn pcpc-btn-primary mt-6">
        Try again
      </Link>
    </main>
  );
}
