'use client';

/**
 * Local development only: one button per role, so a demo can be started as any of them in a click. The accounts come from
 * `pnpm db:seed:demo` in the backend. Next.js removes this from a production build (NODE_ENV is fixed at build time).
 */

const DEMO_PASSWORD = '12345';
const DEMO_ACCOUNTS = [
  { label: 'ICT administrator', email: 'bogitabrian@gmail.com' },
  { label: 'Project Lead', email: 'bogitabrian+lead@gmail.com' },
  { label: 'Project manager', email: 'bogitabrian+pm@gmail.com' },
  { label: 'Consultant', email: 'bogitabrian+consultant@gmail.com' },
  { label: 'Clerk of works', email: 'bogitabrian+clerk@gmail.com' },
  { label: 'Contractor', email: 'bogitabrian+contractor@gmail.com' },
  { label: 'Client', email: 'bogitabrian+client@gmail.com' },
  { label: 'Beneficiary', email: 'bogitabrian+beneficiary@gmail.com' },
] as const;

export function DemoLogins({ disabled, onPick }: { disabled: boolean; onPick: (email: string, password: string) => void }) {
  if (process.env.NODE_ENV !== 'development') return null;
  return (
    <section aria-label="Demo accounts" className="mt-8 rounded-lg border border-dashed border-border p-4">
      <h2 className="text-base font-bold">Demo: sign in as</h2>
      <p className="mt-1 text-sm text-muted-foreground">Local development only. Password for all: {DEMO_PASSWORD}</p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        {DEMO_ACCOUNTS.map((account) => (
          <button key={account.email} type="button" disabled={disabled} onClick={() => onPick(account.email, DEMO_PASSWORD)} className="pcpc-btn pcpc-btn-secondary text-sm">
            {account.label}
          </button>
        ))}
      </div>
    </section>
  );
}
