---
name: frontend-page
description: Scaffold a complete frontend page (list + detail + modal) for the deltaconsult COSO II React+Vite+Tailwind v4+shadcn/ui frontend, following the project's exact conventions — path aliases, cursor pagination, react-hook-form+zod modals, navy/gold brand colors, lazy routes, Sidebar entry, and shared types. Use this whenever the user asks to add a new page, UI, or frontend screen for a resource (e.g. "add the Riesgos page", "crea la UI de KRI", "frontend para reportes"). Pairs with the backend-module skill — run this AFTER the backend endpoints exist.
---

# Frontend Page Scaffolder (deltaconsult COSO II)

## What this does

Generates a frontend UI under `frontend/src/pages/<feature>/` for a resource whose backend already exists. Produces up to three files depending on scope:

- `<Resource>sPage.tsx` — list page with search, cursor pagination, inline CRUD modal, delete confirm dialog
- `<Resource>DetailPage.tsx` — detail page with back button, optional tabs, Card grid, related entities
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
8. **Sidebar entry?** — yes if top-level (like `/risks`, `/kri`), no if it's a sub-page reachable from another list (like `/questionnaires/instances/:id`).
9. **Icon** — any `lucide-react` icon name for the Sidebar entry (see existing: `ShieldAlert` for risks, `BarChart3` for KRI, `FileText` for reportes).
10. **Write permissions** — who sees the "Nuevo"/"Editar"/"Eliminar" buttons? Default: `ADMIN` + `GERENTE`. Hide buttons for others using `useAuthStore` role check.

If the backend doesn't exist yet, stop and flag: "the API under `/api/v1/<resources>` needs to exist first — run `backend-module` for this resource before the page."

### Step 2 — Read the templates

Three templates live in `assets/`. Read all three before writing — the style (path aliases, color hexes, cursor stack) must match existing pages byte-for-byte.

- [assets/list-page.template.tsx](assets/list-page.template.tsx) — full list with inline modal
- [assets/detail-page.template.tsx](assets/detail-page.template.tsx) — detail with optional tabs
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

Also check: if a placeholder route like `<Route path="/risks" element={<div>Riesgos</div>} />` exists (see current lines 72-74 of routes/index.tsx for `/risks`, `/kri`, `/reports`), **replace** it instead of adding a duplicate.

### Step 7 — Register the Sidebar entry

Only if Step 1.8 said yes (top-level nav). Open [frontend/src/components/layout/Sidebar.tsx](../../../frontend/src/components/layout/Sidebar.tsx):

```tsx
// Add the icon to the import block at the top
import { /* ... */, __Icon__ } from 'lucide-react';

// Append to navItems (or adminItems if admin-only)
const navItems = [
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

1. Navigate to `http://localhost:5173/__resources__` — should load the list.
2. Click "Nuevo __ResourceLabel__" — modal opens.
3. Submit a valid payload — row appears.
4. Click the row name — navigates to detail page.

If something breaks at runtime but typecheck passed, 90% of the time it's a mismatch between the zod schema and the backend's `validate()` — they must agree.

## Why these conventions exist

- **Path aliases (`@lib`, `@components`, `@pages`, `@stores`)** — Vite resolves these via `tsconfig.json` paths. Using relative paths `../../lib/api` works but breaks the convention and makes refactors painful when moving files.
- **Types imported from `'../../types/index.js'` with `.js` suffix** — TypeScript's ESM mode requires the extension even though the file is `.ts`. Same rule as backend.
- **Cursor pagination with a stack** — `cursorStack` keeps the history of cursors so "Previous" works without re-querying from the start. The backend's `buildPaginatedResult` returns `nextCursor`; the frontend retains it page-by-page.
- **Modal as inline component in the list page** — simpler mental model when the form is small (≤8 fields). Extract only when it gets unwieldy or a second page needs it.
- **Navy `#1B3A5C` and gold `#E8A838` as literal hex in Tailwind classes** — Tailwind v4 doesn't have a traditional config file; arbitrary values (`bg-[#1B3A5C]`) compile fine and keep brand tokens visible inline. If the same color repeats, extend via `@theme` in `src/index.css`.
- **Spanish labels everywhere (titles, buttons, empty states, error messages)** — the users are Bolivian auditors. Mixed-language UI is a smell.
- **`useAuthStore` gate on write buttons** — RBAC is enforced server-side (the backend will 403), but hiding the button improves UX. Don't trust it alone — the service-layer guard is the real one.
- **`export default` on page components** — React Router's `lazy()` requires a default export. Named exports won't lazy-load.

## Notes

- If the page needs charts (e.g. KRI trends), add `recharts` to `package.json` via `npm install recharts` — it's the project's chosen library. Follow the same Card+CardContent wrapper as other pages.
- For forms with enum selects, import the type union from `types/index.ts` and use a native `<select>` styled with Tailwind. The project doesn't ship a shadcn Select component yet.
- Date formatting uses `toLocaleDateString('es-BO', { year: 'numeric', month: 'long', day: 'numeric' })` — see `ClientDetailPage.tsx` for the canonical pattern.
- Error handling: axios errors surface via `(e as any)?.response?.data?.message` — the backend's `AppError` puts the Spanish message at `response.data.message`.
- Pagination cap: `UserQueryDto.limit` is capped at 100 in the backend — don't request `limit=200` from the frontend, it will silently fail inside `Promise.all`.
- If no detail page is needed, the list page can still link each row to a modal with read-only view. Ask the user first.
