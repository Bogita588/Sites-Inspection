"use client";

import { useState, type FormEvent } from "react";

const highlights = [
  {
    title: "Site inspections and defects",
    description:
      "Capture site visits, evidence and corrective actions in the field.",
  },
  {
    title: "Contractor accountability",
    description:
      "Keep responsibilities, instructions and outstanding actions visible.",
  },
  {
    title: "Progress and project records",
    description:
      "Bring project progress and essential records into one controlled system.",
  },
];

export default function LoginForm() {
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState("");

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(
      "Authentication will be connected when the PCPC API is ready.",
    );
  }

  return (
    <main className="flex min-h-dvh flex-col bg-background text-foreground lg:flex-row">
      {/* Engineering brand panel */}
      <aside className="relative hidden overflow-hidden bg-[var(--primary)] text-white lg:flex lg:w-[46%] xl:w-1/2">
        <div aria-hidden="true" className="login-blueprint absolute inset-0" />

        {/* Subtle engineering drawing details */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden"
        >
          <div className="absolute -right-28 top-1/4 size-96 rounded-full border border-white/[0.07]" />
          <div className="absolute -right-16 top-[30%] size-72 rounded-full border border-white/[0.07]" />
          <div className="absolute bottom-20 right-16 h-px w-48 bg-white/10" />
          <div className="absolute bottom-[5.1rem] right-16 h-12 w-px bg-white/10" />
        </div>

        <div className="relative z-10 flex w-full flex-col justify-between p-12 xl:p-16">
          {/* Brand */}
          <div className="flex items-center gap-3">
            <BrandMark />

            <div>
              <p className="text-xl font-extrabold leading-none tracking-tight">
                PLENG LIMITED
              </p>
              <p className="mt-2 text-[10px] font-bold uppercase tracking-[0.14em] text-blue-200">
                Site Project Control
              </p>
            </div>
          </div>

          {/* Product introduction */}
          <div className="max-w-xl py-12">
            <p className="mb-5 flex items-center gap-3 text-[11px] font-bold uppercase tracking-[0.2em] text-blue-200">
              <span className="h-px w-8 bg-blue-300/70" />
              Construction project management
            </p>

            <h1 className="text-[2.65rem] font-extrabold leading-[1.12] tracking-tight xl:text-5xl">
              Every site, inspection and valuation in{" "}
              <span className="text-blue-300">
                one controlled record.
              </span>
            </h1>

            <div className="mt-12 space-y-7">
              {highlights.map((item, index) => (
                <div key={item.title} className="flex gap-5">
                  <span className="pt-0.5 font-mono text-xs tracking-wider text-blue-300">
                    {String(index + 1).padStart(2, "0")}
                  </span>

                  <div>
                    <h2 className="text-sm font-bold tracking-wide">
                      {item.title}
                    </h2>
                    <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-slate-300/80">
                      {item.description}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Technical drawing title block */}
          <div className="flex items-end justify-between gap-6">
            <div className="grid w-full max-w-md grid-cols-3 border border-white/20 font-mono">
              {[
                ["SYSTEM", "PCPC"],
                ["REVISION", "1.0"],
                ["ACCESS", "AUTHORISED"],
              ].map(([label, value], index) => (
                <div
                  key={label}
                  className={`px-3 py-3 ${
                    index > 0 ? "border-l border-white/20" : ""
                  }`}
                >
                  <p className="text-[9px] tracking-[0.12em] text-blue-200">
                    {label}
                  </p>
                  <p className="mt-1.5 text-xs font-medium text-white">
                    {value}
                  </p>
                </div>
              ))}
            </div>

            <span className="hidden whitespace-nowrap font-mono text-[9px] tracking-widest text-white/35 xl:block">
              PLENG / PCPC
            </span>
          </div>
        </div>
      </aside>

      {/* Compact brand header for smaller screens */}
      <header className="bg-[var(--primary)] px-6 py-5 text-white lg:hidden">
        <div className="flex items-center gap-3">
          <BrandMark compact />

          <div>
            <p className="text-base font-extrabold leading-none tracking-tight">
              PLENG LIMITED
            </p>
            <p className="mt-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-blue-200">
              Site Project Control
            </p>
          </div>
        </div>
      </header>

      {/* Sign-in panel */}
      <section className="flex flex-1 items-center justify-center px-6 py-12 sm:px-10 lg:px-12 xl:px-16">
        <div className="w-full max-w-[390px]">
          <div className="mb-9">
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[var(--foreground-muted)]">
              Secure access
            </p>

            <h2 className="mt-3 text-3xl font-extrabold tracking-tight">
              Sign in
            </h2>

            <p className="mt-2.5 text-sm leading-relaxed text-[var(--foreground-secondary)]">
              Use your PCPC account to access your project portal.
            </p>
          </div>

          <form onSubmit={handleSubmit}>
            <div className="space-y-6">
              <div>
                <label
                  htmlFor="email"
                  className="mb-2 block text-sm font-semibold"
                >
                  Email address
                </label>

                <input
                  id="email"
                  name="email"
                  type="email"
                  inputMode="email"
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder="name@company.com"
                  required
                  className="login-input"
                />
              </div>

              <div>
                <label
                  htmlFor="password"
                  className="mb-2 block text-sm font-semibold"
                >
                  Password
                </label>

                <div className="relative">
                  <input
                    id="password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    required
                    className="login-input pr-16"
                  />

                  <button
                    type="button"
                    onClick={() => setShowPassword((current) => !current)}
                    aria-pressed={showPassword}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute right-3 top-1/2 -translate-y-1/2 rounded px-1 py-1 text-xs font-bold text-[var(--foreground-muted)] transition-colors hover:text-[var(--foreground)]"
                  >
                    {showPassword ? "Hide" : "Show"}
                  </button>
                </div>
              </div>
            </div>

            <button type="submit" className="login-submit">
              Sign in
              <span aria-hidden="true" className="text-base">
                →
              </span>
            </button>
          </form>

          {message && (
            <p
              role="status"
              className="mt-5 rounded-md border border-[var(--border)] bg-white px-4 py-3 text-sm leading-relaxed text-[var(--foreground-secondary)]"
            >
              {message}
            </p>
          )}

          <div className="mt-10 border-t border-[var(--border)] pt-5">
            <p className="text-center text-xs text-[var(--foreground-muted)]">
              &copy; {new Date().getFullYear()} Pleng Limited
            </p>
          </div>
        </div>
      </section>
    </main>
  );
}

/** Temporary drafting-style brand mark until the official logo is added. */
function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <div
      aria-hidden="true"
      className={`relative flex shrink-0 items-center justify-center border border-white/35 font-mono font-bold text-white ${
        compact ? "size-9 text-lg" : "size-11 text-xl"
      }`}
    >
      <span className="relative z-10">P</span>
      <span className="absolute left-1/2 top-0 h-full border-l border-dashed border-white/20" />
      <span className="absolute left-0 top-1/2 w-full border-t border-dashed border-white/20" />
    </div>
  );
}