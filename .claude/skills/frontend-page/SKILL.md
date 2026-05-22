---
name: frontend-page
description: Scaffold a complete frontend page (list + detail + modal) for the deltaconsult COSO II React+Vite+Tailwind v4+shadcn/ui frontend, following the project's exact conventions — path aliases, cursor pagination, react-hook-form+zod modals, navy/gold brand colors, lazy routes, Sidebar entry, and shared types. Use this whenever the user asks to add a new page, UI, or frontend screen for a resource (e.g. "add the Riesgos page", "crea la UI de KRI", "frontend para reportes"). Pairs with the backend-module skill — run this AFTER the backend endpoints exist.
---

# Frontend Page Scaffolder (deltaconsult COSO II)

## What this does

Generates a frontend UI under `frontend/src/pages/<feature>/` for a resource whose backend already exists. Produces up to three files depending on scope:

- `<Resource>sPage.tsx` — list page with FilterBar, cursor pagination, inline CRUD modal, delete confirm dialog
- `<Resource>DetailPage.tsx` — detail page with back button, tabs, ds-var styled cards, related entities
- (optional) `<Resource>FormModal.tsx` — extracted form modal when the form is large or reused

Then wires everything into:
- [frontend/src/routes/index.tsx](../../../frontend/src/routes/index.tsx) — lazy route(s)
- [frontend/src/components/layout/Sidebar.tsx](../../../frontend/src/components/layout/Sidebar.tsx) — nav entry (if top-level)
- [frontend/src/types/index.ts](../../../frontend/src/types/index.ts) — shared TS types mirroring the backend DTO

And runs `npx tsc --noEmit` from `frontend/` to verify.

## When to invoke

The user is asking for the UI of a resource. Triggers like:
- "crea la página de Riesgos" / "add the KRI page"
- "frontend para <feature>" / "UI de <módulo>"
- After a backend module exists and the user wants to see it
- "agregar pantalla de listado/detalle para X"

Don't use for:
- A single shared component outside pages (e.g. a new Button variant)
- Modifying an existing page (that's just an edit)
- Backend work (use `backend-module` skill)
- Auth pages, dashboard, profile — those are one-offs and don't match this CRUD shape

## Workflow

Don't skip the interview. Wrong assumptions here produce a page that looks right but fetches the wrong shape.

### Step 1 — Interview the user

Ask in one message:

1. **Resource name** — PascalCase singular (`Risk`, `Kri`, `Report`). Should match the TS type name already in `types/index.ts` OR be one you'll add in Step 4.
2. **Spanish labels** — singular and plural for titles and buttons (e.g. `Riesgo` / `Riesgos`). Used throughout: page title, button text, empty state, delete confirm.
3. **URL segment** — kebab-case plural, matches the backend route (e.g. `/risks`, `/mitigation-plans`). If backend uses `/api/v1/risks`, frontend uses `/risks`.
4. **Folder name** — under `pages/`. Default to lowercase plural matching the URL segment (`pages/risks/`). Some modules share a folder (e.g. `pages/clients/` holds Clients + ClientDetail).
5. **List columns** — which fields from the resource to show in the table. Default: name/title, status badge if applicable, 2-3 key attributes, updated date. Ask which should be searchable.
6. **Create/update fields** — which fields the form needs, with zod constraints (min/max, email, uuid, enum). Mark required vs. optional. Mirror the backend `CreateXxxDto` / `UpdateXxxDto`.
7. **Detail page?** — yes/no. If yes: does it need tabs (e.g. "Información" + "Relaciones")? What related entities does it show?
8. **KPI cards?** — does the list page need a 4-card stats row above the table? If yes, which metrics and which API endpoints supply them.
9. **Status chip filters?** — does the FilterBar need chip buttons for status/type filtering? If yes, what values/labels.
10. **Sidebar entry?** — yes if top-level (like `/risks`, `/kri`), no if it's a sub-page reachable from another list (like `/questionnaires/instances/:id`).
11. **Icon** — any `lucide-react` icon name for the Sidebar entry (see existing: `ShieldAlert` for risks, `BarChart3` for KRI, `FileText` for reportes).
12. **Write permissions** — who sees the "Nuevo"/"Editar"/"Eliminar" buttons? Default: `ADMIN` + `GERENTE`. Hide buttons for others using `useAuthStore` role check.

If the backend doesn't exist yet, stop and flag: "the API under `/api/v1/<resources>` needs to exist first — run `backend-module` for this resource before the page."

### Step 2 — Read the templates

Three templates live in `assets/`. Read all three before writing — the style (path aliases, ds-vars, cursor stack, PageHead) must match existing pages byte-for-byte.

- [assets/list-page.template.tsx](assets/list-page.template.tsx) — full list with FilterBar, inline modal
- [assets/detail-page.template.tsx](assets/detail-page.template.tsx) — detail with optional tabs, ds-var cards
- [assets/form-modal.template.tsx](assets/form-modal.template.tsx) — standalone modal (use when the list page would get unwieldy, >200 LOC)

### Step 3 — Substitute placeholders

| Placeholder | Meaning | Example |
|---|---|---|
| `__Resource__` | PascalCase singular | `Risk` |
| `__resource__` | camelCase singular | `risk` |
| `__resources__` | kebab-case plural URL segment | `risks` |
| `__ResourceLabel__` | Spanish singular | `Riesgo` |
| `__ResourcesLabel__` | Spanish plural | `Riesgos` |

Literal find-and-replace per file. Then customize the `// CUSTOMIZE:` sections with real fields, columns, and validation. Remove those comments from the final output.

### Step 4 — Add the TS types

Open [frontend/src/types/index.ts](../../../frontend/src/types/index.ts). Add a section following the existing `// ─── <Section> ────` comment-banner style:

```ts
// ─── __ResourcesLabel__ ──────────────────────────────────────────────────────

export interface __Resource__ {
  id: string;
  // fields matching the backend Select in repository
  createdAt: string;
  updatedAt: string;
}

// If detail page returns extra relations:
export interface __Resource__Detail extends __Resource__ {
  // e.g. project: { id: string; name: string } | null;
}
```

Types must mirror the backend repository's `xxxSelect` shape. If unsure, read `backend/src/modules/<module>/<module>.repository.ts` to confirm.

### Step 5 — Write the pages

Write to `frontend/src/pages/<folder>/`:

- `__Resource__sPage.tsx` — always
- `__Resource__DetailPage.tsx` — if Step 1.7 said yes
- `__Resource__FormModal.tsx` — only if extracted (>200 LOC or reused)

Default export the page component (lazy import requires a default export).

### Step 6 — Register the routes

Open [frontend/src/routes/index.tsx](../../../frontend/src/routes/index.tsx):

```tsx
// Near the top with other imports
const __Resource__sPage = lazy(() => import('@pages/__folder__/__Resource__sPage'));
const __Resource__DetailPage = lazy(() => import('@pages/__folder__/__Resource__DetailPage')); // if exists

// Inside the protected <Route> block, next to similar-tier routes (alphabetical by path):
<Route path="/__resources__" element={<__Resource__sPage />} />
<Route path="/__resources__/:id" element={<__Resource__DetailPage />} /> {/* if exists */}
```

Also check: if a placeholder route like `<Route path="/risks" element={<div>Riesgos</div>} />` exists, **replace** it instead of adding a duplicate.

### Step 7 — Register the Sidebar entry

Only if Step 1.10 said yes (top-level nav). Open [frontend/src/components/layout/Sidebar.tsx](../../../frontend/src/components/layout/Sidebar.tsx):

Sidebar uses named item arrays (`principalItems`, `auditItems`, `adminItems`). Add to the appropriate array:

```tsx
// Add the icon to the import block at the top
import { /* ... */, __Icon__ } from 'lucide-react';

// Append to the correct array (auditItems for most features)
const auditItems = [
  // ...
  { to: '/__resources__', icon: __Icon__, label: '__ResourcesLabel__' },
];
```

Sidebar labels go in Spanish plural.

### Step 8 — Verify

From `frontend/`:

```bash
npx tsc --noEmit
```

If errors appear, the most common causes are:

- Type import path uses `@types/...` instead of `'../../types/index.js'` (the project uses the relative path with `.js` for types — same ESM convention as backend).
- Lazy default export missing — page uses `export function X` instead of `export default function X`.
- `useAuthStore` destructured wrong — it's `useAuthStore()` returning `{ user, isAuthenticated }`, not `useAuthStore.getState()`.
- Enum values in zod not matching backend (e.g. `'EN_PROGRESO'` vs `'EN_CURSO'` — check `types/index.ts` for the exact union).
- Api returns `ApiResponse<T>` so always destructure `data.data` in two levels: `const { data } = await api.get(...); if (data.success && data.data) { ... }`.

Report success only after typecheck passes.

### Step 9 — Smoke test (optional but recommended)

If the dev servers are running (`docker compose up -d`, backend `npm run dev`, frontend `npm run dev`):

1. Navigate to `http://localhost:5173/__resources__` — list loads, FilterBar visible.
2. Click "Nuevo __ResourceLabel__" — modal opens with navy header.
3. Submit a valid payload — row appears in table.
4. Click row or "Ver" button — navigates to detail page (if created).
5. Toggle dark mode — all text/bg adapt via ds-vars, no hardcoded grays remain.

## Design system — mandatory conventions

All pages **must** use these patterns. Do not use old shadcn `Card`/`CardContent` or Tailwind's `text-foreground`/`text-muted-foreground` theme vars — they don't adapt to dark mode via our CSS custom properties.

### Layout wrapper

```tsx
<div className="space-y-6">
  <PageHead title="..." sub="..." actions={...} />
  {/* optional KpiCard grid */}
  <FilterBar ... />
  {/* table card */}
</div>
```

### PageHead

```tsx
import { PageHead } from '@components/ui/PageHead';

<PageHead
  title="__ResourcesLabel__"
  sub={`${totalCount} registro${totalCount !== 1 ? 's' : ''}`}
  actions={canMutate ? <Button ...>Nuevo __ResourceLabel__</Button> : undefined}
/>
```

### KpiCard row (when needed)

```tsx
import { KpiCard } from '@components/ui/KpiCard';

<div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
  <KpiCard label="Total" value={totalCount} />
  <KpiCard label="Activos" value={activeCount} />
</div>
```

### FilterBar

```tsx
import { FilterBar } from '@components/ui/FilterBar';

const STATUS_CHIPS = [
  { label: 'Todos', value: '' },
  { label: 'Activo', value: 'ACTIVO' },
];

<FilterBar
  search={search}
  onSearch={setSearch}
  placeholder="Buscar…"
  chips={STATUS_CHIPS}     // optional
  activeChip={filter}      // optional
  onChip={setFilter}       // optional
/>
```

### Table card (replaces shadcn Card)

```tsx
<div
  className="overflow-hidden rounded-xl border"
  style={{ background: 'var(--ds-bg-elev)', borderColor: 'var(--ds-border)' }}
>
  <table className="w-full text-[13px]">
    <thead>
      <tr
        className="border-b"
        style={{ background: 'var(--ds-bg-sunken)', borderColor: 'var(--ds-border)' }}
      >
        <th className="px-4 py-3 text-left text-[11.5px] font-medium uppercase tracking-[0.05em] text-[var(--ds-fg-subtle)]">
          Columna
        </th>
      </tr>
    </thead>
    <tbody>
      <tr
        className="border-b transition-colors hover:bg-[var(--ds-hover)]"
        style={{ borderColor: 'var(--ds-border)' }}
      >
        <td className="px-4 py-3 text-[var(--ds-fg)]">valor</td>
        <td className="px-4 py-3 text-[12.5px] text-[var(--ds-fg-muted)]">secundario</td>
      </tr>
    </tbody>
  </table>
</div>
```

### Modal (inline overlay)

```tsx
<div
  className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
  onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
  role="dialog" aria-modal="true"
>
  <div
    className="w-full max-w-lg rounded-xl border shadow-xl"
    style={{ background: 'var(--ds-bg-elev)', borderColor: 'var(--ds-border)' }}
  >
    {/* header */}
    <div
      className="flex items-center justify-between border-b px-6 py-4"
      style={{ borderColor: 'var(--ds-border)' }}
    >
      <h2 className="text-[15px] font-semibold text-[var(--ds-fg)]">Título</h2>
      ...
    </div>
    {/* body */}
    <div className="p-6">...</div>
  </div>
</div>
```

### Buttons

```tsx
// Primary action
<Button className="h-9 gap-2 rounded-lg bg-[#1B3A5C] px-4 text-[13px] text-white hover:bg-[#15304f]">
  <Plus className="size-4" />
  Nuevo
</Button>

// Danger (delete confirm)
<Button className="h-8 bg-red-600 text-[13px] text-white hover:bg-red-700">Eliminar</Button>

// Icon action buttons (edit/delete in row)
<button className="flex size-7 items-center justify-center rounded-lg text-[var(--ds-fg-muted)] hover:bg-[var(--ds-hover)] hover:text-[var(--ds-fg)]">
  <Pencil className="size-3.5" />
</button>
```

### Tab buttons (detail page)

Active tab uses gold border (`#E8A838`), inactive uses `var(--ds-fg-muted)`:

```tsx
<button
  className={`border-b-2 px-4 py-3 text-[13px] font-medium transition-colors ${
    active
      ? 'border-[#E8A838] text-[var(--ds-fg)]'
      : 'border-transparent text-[var(--ds-fg-muted)] hover:text-[var(--ds-fg)]'
  }`}
>
```

### Status badges (semantic colors with dark mode)

```tsx
// e.g. ACTIVO
'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400'
// e.g. BORRADOR
'bg-slate-100 text-slate-600 dark:bg-slate-800/50 dark:text-slate-400'
// e.g. RECHAZADO
'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400'
```

### CSS variable reference

| Variable | Light | Dark | Use for |
|---|---|---|---|
| `--ds-fg` | `#0c1526` | `#e7ecf3` | Primary text |
| `--ds-fg-muted` | `#5b6677` | `#98a2b3` | Secondary text, labels |
| `--ds-fg-subtle` | `#8a94a4` | `#6b7380` | Table column headers, section labels |
| `--ds-bg` | `#f6f7f9` | `#0a0f18` | Page background |
| `--ds-bg-elev` | `#ffffff` | `#121825` | Cards, modals |
| `--ds-bg-sunken` | `#f1f3f6` | `#0d1320` | Table thead, filter panels |
| `--ds-border` | `#e6e9ef` | `#1f2636` | All borders |
| `--ds-hover` | `#f1f3f6` | `#161d2c` | Row/button hover bg |
| `--ds-accent` | `#E8A838` | `#E8A838` | Active tab border, notification badge |

## Why these conventions exist

- **`var(--ds-*)` CSS custom properties** — Tailwind's `text-foreground`/`bg-card` theme vars don't adapt to dark mode in our setup. The `--ds-*` variables are overridden in `.dark {}` in `app.css`, so everything using them adapts automatically. Hardcoding hex grays breaks dark mode.
- **`PageHead` + `FilterBar` + `KpiCard` components** — shared components for consistent section heading, search/chip filters, and stat cards across all list pages. Changing the design once updates every page.
- **`space-y-6` outer wrapper (no `p-6`)** — `AppLayout` already sets `padding: 24px 32px 48px` on the main element. Adding `p-6` on top doubles the padding. Use `space-y-6` for inner vertical spacing only.
- **Path aliases (`@lib`, `@components`, `@pages`, `@stores`)** — Vite resolves these via `tsconfig.json` paths. Using relative paths `../../lib/api` works but breaks the convention and makes refactors painful when moving files.
- **Types imported from `'../../types/index.js'` with `.js` suffix** — TypeScript's ESM mode requires the extension even though the file is `.ts`. Same rule as backend.
- **Cursor pagination with a stack** — `cursorStack` keeps the history of cursors so "Previous" works without re-querying from the start. The backend's `buildPaginatedResult` returns `nextCursor`; the frontend retains it page-by-page.
- **Modal as inline component in the list page** — simpler mental model when the form is small (≤8 fields). Extract only when it gets unwieldy or a second page needs it.
- **Navy `#1B3A5C` for primary buttons** — brand token. `hover:bg-[#15304f]` is the dark 10% variant. Keep as literal hex on primary action buttons; everything else uses `--ds-*` vars.
- **Gold `#E8A838` for active tabs** — brand accent. Use `border-[#E8A838]` on active tab underline. Notification badges use `var(--ds-accent)` which resolves to the same gold.
- **Spanish labels everywhere (titles, buttons, empty states, error messages)** — the users are Bolivian auditors. Mixed-language UI is a smell.
- **`useAuthStore` gate on write buttons** — RBAC is enforced server-side (the backend will 403), but hiding the button improves UX. Don't trust it alone — the service-layer guard is the real one.
- **`export default` on page components** — React Router's `lazy()` requires a default export. Named exports won't lazy-load.

## Notes

- **Charts**: If the page needs charts (e.g. KRI trends, risk donut), use `recharts` — it's the project's chosen library. Use `ResponsiveContainer` always. See `RisksPage.tsx` (Pie/PieChart) and `KRIsPage.tsx` (BarChart) for canonical patterns.
- **Enum selects**: Use a native `<select>` styled with Tailwind and `style={{ background: 'var(--ds-bg)', ... }}`. Don't install a new Select component.
- **Date formatting**: `toLocaleDateString('es-BO', { year: 'numeric', month: 'long', day: 'numeric' })` for full dates; `toLocaleDateString('es-BO')` for short table dates.
- **Error handling**: axios errors surface via `(e as { response?: { data?: { message?: string } } })?.response?.data?.message` — the backend's `AppError` puts the Spanish message at `response.data.message`.
- **Pagination cap**: `limit` is capped at 100 in the backend — don't request `limit=200` from the frontend.
- **No `Card`/`CardContent` from shadcn** for page-level containers — use `rounded-xl border` divs with `style={{ background: 'var(--ds-bg-elev)', borderColor: 'var(--ds-border)' }}`. shadcn `Card` is still fine inside modals or small contained widgets.
