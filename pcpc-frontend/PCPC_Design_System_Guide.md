# PCPC Design System: Quick Guide

Files: `pcpc-theme.css` (tokens, fonts, drafting patterns, figure utility) and `globals.css` (base styles, portals, components). Tailwind CSS v4 is CSS-first, so there is **no `tailwind.config.ts`**; the theme lives in `@theme` blocks inside `pcpc-theme.css`. If a tool insists on a JS config, load it with `@config "./tailwind.config.ts"` in `globals.css`.

---

## 1. Setup (Next.js App Router)

```bash
npm i tailwindcss@4 @tailwindcss/postcss postcss
```

```js
// postcss.config.mjs
export default { plugins: { "@tailwindcss/postcss": {} } };
```

```tsx
// app/layout.tsx
import { Manrope, IBM_Plex_Mono } from "next/font/google";
import "./globals.css";

const manrope = Manrope({ subsets: ["latin"], variable: "--font-manrope", display: "swap" });
const plexMono = IBM_Plex_Mono({
  subsets: ["latin"], weight: ["400", "500", "600"],
  variable: "--font-ibm-plex-mono", display: "swap",
});

export const viewport = { themeColor: "#0e1438" };   // matches the PWA manifest theme_color

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${manrope.variable} ${plexMono.variable}`} suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
```

* **Dark mode:** toggle `class="dark"` on `<html>` (for example with `next-themes`: `attribute="class"`).
* The same hex values go in `manifest.webmanifest`: `theme_color: "#0e1438"`, `background_color: "#f6f7f9"`.

---

## 2. Token cheat sheet

| Role | Light | Dark | Utility |
| :--- | :--- | :--- | :--- |
| Page background | `#f6f7f9` | `#020617` | `bg-background` |
| Container / card | `#ffffff` | `#0b1325` | `bg-card` |
| Text | `#0f172a` | `#e2e8f0` | `text-foreground` |
| Secondary text | `#475569` | `#94a3b8` | `text-muted-foreground` |
| Primary | `#0e1438` | `#3d4b92` | `bg-primary` |
| Primary hover | `#162054` | `#5f6dae` | `hover:bg-primary-hover` |
| Border / form edge | `#e2e8f0` / `#8592a6` | `#1e293b` / `#64748b` | `border-border` / `border-input` |
| Focus ring | `#2563eb` | `#60a5fa` | `ring-ring` |
| Status | success, warning, danger, info, each with `-soft` | adapted | `text-danger bg-danger-soft` |
| Portal accent | per portal | per portal | `text-portal`, `bg-portal` |

The raw brand scale is also available: `navy-50` to `navy-950` (`bg-navy-900` = `#0e1438`, `bg-navy-800` = `#162054`).

Why the dark primary differs: navy `#0e1438` is almost invisible on `#020617`, so in dark mode buttons and fills switch to a lighter navy (white text stays above 4.5:1).

**Type:** `font-sans` (Manrope) is the default everywhere. Use `num` (or `font-mono`) for **every figure**: BOQ quantities, rates, valuation totals, retention, percentages, GPS coordinates. Both enable tabular, slashed-zero numerals so columns align.

```tsx
const kes = new Intl.NumberFormat("en-KE", { style: "currency", currency: "KES", maximumFractionDigits: 0 });
<span className="num">{kes.format(1299190000)}</span>
```

**Shape:** radii are small and square-ish (`rounded-sm` 3px to `rounded-xl` 8px). Shadows are crisp and low-blur. Prefer borders over heavy shadows.

---

## 3. Drafting patterns

```tsx
{/* CAD sheet grid behind an inspection view */}
<section className="bg-card bg-blueprint-grid">…</section>

{/* Finer grid */}
<section className="bg-blueprint-grid [--grid-major:48px]">…</section>

{/* Survey dots behind photo galleries and checklists */}
<div className="bg-dot-grid [--dot-gap:16px]">…</div>

{/* Grid on a solid navy panel (login hero, empty states) */}
<div className="bg-navy-900 bg-blueprint-grid blueprint-inverse blueprint-fade">…</div>

{/* Registration ticks on a photo or drawing frame */}
<figure className="pcpc-drafting-frame">…</figure>
```

Rules of thumb: patterns are **backgrounds only**. Keep content on a `bg-card` surface above them, never put body text directly on a grid, and don't use more than one pattern per screen.

---

## 4. Applying it across the three portals

Set `data-portal` on the portal's layout root. That one attribute switches control height, row height, the accent colour and the sidebar treatment; all components read those variables.

```tsx
// app/(internal)/app/layout.tsx
<div data-portal="internal" className="flex min-h-dvh">
  <aside className="pcpc-sidebar w-60 shrink-0">…</aside>
  <main className="flex-1 p-6">{children}</main>
</div>

// app/(contractor)/contractor/layout.tsx   (mobile-first, bottom tab bar on phones)
<div data-portal="contractor" className="min-h-dvh pt-safe pb-safe">…</div>

// app/(client)/client/layout.tsx
<div data-portal="client" className="flex min-h-dvh">…</div>
```

| | **Internal** `/app/*` | **Contractor** `/contractor/*` | **Client** `/client/*` |
| :--- | :--- | :--- | :--- |
| Who and where | PMs at a desk, dense data | Site teams on phones | Clients, read-mostly |
| Control / row height | 36px / 36px | **44px** / 48px | 40px / 44px |
| Sidebar | Navy | Navy (bottom tab bar on mobile) | **White** |
| Portal accent | Navy-blue | **Safety amber** | Blue |
| Blueprint grid | Inspection and site-visit views | Defect detail and evidence capture | Hero banner only |
| Mono figures | BOQ, valuations, KPIs, payments | Defect due dates, valuation status | Financial summary |
| Tone | Dense tables, many filters | Large buttons, one primary action per screen | Whitespace, summaries, no admin controls |

### Internal workspace
* Dashboards use `pcpc-card` + `pcpc-kpi` tiles (label with `pcpc-eyebrow`, value in `pcpc-kpi-value`).
* Registers (projects, defects, valuations) use `pcpc-table` with sticky headers; mark money and quantity cells `data-numeric`.
* Verification queues use `pcpc-badge` tones to show status at a glance.

### Contractor portal
* Use `pcpc-btn pcpc-btn-primary` full-width on phones; the 44px minimum is automatic from `data-portal="contractor"`.
* Put the evidence-capture area on `bg-dot-grid` with `pcpc-drafting-frame` around photo previews.
* Show offline/sync state with badges: `pending` → `data-tone="warning"`, `synced` → `success`, `failed` → `danger`, `offline` → neutral.

### Client portal
* Show only approved content; keep chrome minimal. Use `pcpc-card` panels with generous padding (`p-6`).
* Progress is shown with `pcpc-progress` plus an `num` percentage; financial summary figures all use `num`.
* A single `bg-blueprint-grid blueprint-fade` band behind the project header is the only decorative pattern.

---

## 5. Component recipes

```tsx
{/* KPI tile */}
<div className="pcpc-card pcpc-kpi">
  <div className="pcpc-eyebrow">Open defects</div>
  <div className="pcpc-kpi-value">3</div>
</div>

{/* Defect severity: LOW=neutral, MEDIUM=info, HIGH=warning, CRITICAL=danger */}
<span className="pcpc-badge" data-tone="danger">Critical</span>

{/* Project progress */}
<div className="pcpc-progress" style={{ "--value": "31.7%" } as React.CSSProperties}><span /></div>

{/* BOQ tree row: --level indents the first cell */}
<table className="pcpc-table">
  <thead><tr><th>Code / description</th><th data-numeric>Qty</th><th data-numeric>Rate</th><th data-numeric>Amount</th></tr></thead>
  <tbody>
    <tr data-level="1" style={{ "--level": 1 } as React.CSSProperties}>
      <td><span className="pcpc-code">3</span> Superstructure</td><td /><td /><td data-numeric>386,160,000</td>
    </tr>
    <tr style={{ "--level": 3 } as React.CSSProperties}>
      <td>Columns concrete C40</td><td data-numeric>1,150</td><td data-numeric>26,000</td><td data-numeric>29,900,000</td>
    </tr>
  </tbody>
</table>
```

Buttons: `pcpc-btn` with `pcpc-btn-primary | -secondary | -ghost | -danger`. Inputs: `pcpc-input` (set `aria-invalid="true"` for the error state). Sidebar items: `pcpc-nav-item` with `aria-current="page"` on the active link.

---

## 6. Do and don't

* **Do** use semantic tokens (`bg-card`, `text-muted-foreground`), never raw hex in components. That is what makes dark mode and portal theming work.
* **Do** put figures in `num`, right-aligned, with a currency or unit label in the column header rather than in every cell.
* **Do** keep the form-edge colour (`border-input`): it is darker than `border-border` on purpose, to meet 3:1 contrast for form fields.
* **Don't** use navy as a text-on-dark colour; use `text-foreground` or `navy-200/300`.
* **Don't** stack patterns or place body text directly on a grid.
* **Don't** rely on colour alone for status; pair badge tones with a label (and an icon where space allows).
* Selection (`#dbeafe` in light mode, deep blue in dark), thin scrollbars and the focus ring are global, so don't restyle them per component.
