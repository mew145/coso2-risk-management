---
name: backend-module
description: Scaffold a complete backend module (dto/repository/service/controller/routes) for the deltaconsult COSO II Express+Prisma backend, following the project's exact conventions — zod DTOs, soft-delete + cursor pagination, AuditLog on every mutation, RBAC roles, ESM .js imports, AppError + successResponse. Use this whenever the user asks to add a new resource, entity, module, CRUD, or API endpoints to the backend (e.g. "add Riesgos module", "create CRUD for KRI", "scaffold the reports endpoints"). Also use when the user names a resource and says "create routes/endpoints/controller/service" for it. Don't use for one-off endpoints inside an existing module — only for full new modules.
---

# Backend Module Scaffolder (deltaconsult COSO II)

## What this does

Generates a 5-file backend module under `backend/src/modules/<resource>/` that matches the existing `users`, `clients`, `projects`, `questionnaires`, `expert` modules byte-for-byte in style:

- `<resource>.dto.ts` — zod schemas + inferred input types
- `<resource>.repository.ts` — Prisma access with `softDelete` + cursor pagination
- `<resource>.service.ts` — business rules + AuditLog on every mutation
- `<resource>.controller.ts` — Express handlers wrapping service + `successResponse`
- `<resource>.routes.ts` — `authenticate` + `requireRole` + `validate`/`validateQuery` chains

Then registers the router in `backend/src/app.ts` and runs `npx tsc --noEmit` to verify.

## When to invoke

The user is asking to add a new domain entity to the backend. Triggers like:
- "implementa el módulo de riesgos" / "crea el módulo X"
- "scaffold backend para Y" / "endpoints CRUD de Z"
- After a frontend page is planned and needs an API behind it
- After schema.prisma gets a new model and the user wants the API for it

Don't use for: a single new endpoint inside an existing module, schema changes, frontend code, migrations.

## Workflow

Follow these steps in order. Don't skip the interview — wrong assumptions here cost a full rewrite.

### Step 1 — Interview the user

Gather the answers below before touching any file. Ask in one message; the user knows their domain and one round-trip is cheaper than a wrong scaffold.

1. **Resource name** in PascalCase singular (e.g. `Risk`, `Kri`, `MitigationPlan`). Prisma model name *as it appears in schema.prisma*, since the Prisma client accessor is the camelCase of that name.
2. **URL segment** kebab-case plural for the route (e.g. `risks`, `kris`, `mitigation-plans`).
3. **Spanish labels** singular and plural for response messages and AuditLog (e.g. `Riesgo` / `Riesgos`).
4. **Mutable fields** — list of fields the user can set on create/update, with type and zod constraints. Distinguish required (create) from optional (update). Note any enums (they live in `src/generated/prisma/client.js`).
5. **Filterable fields** for the list endpoint (e.g. `search`, `status`, `componentId`).
6. **RBAC matrix** — which roles can list/read vs. create/update/delete. Default to `ADMIN, GERENTE, SUPERVISOR, AUDITOR` for reads and `ADMIN, GERENTE` for writes if user doesn't specify.
7. **Soft-delete?** Default yes (`deletedAt: null` filter, `softDelete()` sets `new Date()`). Confirm with user if model lacks `deletedAt`.
8. **Search fields** — which text columns to OR-match for `?search=` (case-insensitive). Default to the most likely human-readable name field if user doesn't specify.
9. **Audit?** Default yes. Every mutation creates an `AuditLog` row with `userId`, `action`, `entityType`, `entityId`, `previousValues`, `newValues`, `ipAddress`. Confirm only if user mentions audit-sensitive context.

If a placeholder doesn't fit (e.g. the model has no `deletedAt`, or a custom workflow), surface the deviation explicitly so the user can confirm — don't silently drift from the templates.

### Step 2 — Read the templates

The five template files in `assets/` are the source of truth for style. Read them all before writing — they are short and the patterns must match exactly.

- [assets/dto.template.ts](assets/dto.template.ts)
- [assets/repository.template.ts](assets/repository.template.ts)
- [assets/service.template.ts](assets/service.template.ts)
- [assets/controller.template.ts](assets/controller.template.ts)
- [assets/routes.template.ts](assets/routes.template.ts)

### Step 3 — Substitute placeholders

Each template uses these placeholders (documented again at the top of each file):

| Placeholder | Meaning | Example |
|---|---|---|
| `__Resource__` | PascalCase singular | `Risk` |
| `__resource__` | camelCase singular (instance, file prefix) | `risk` |
| `__prismaModel__` | Prisma client accessor (camelCase of schema model) | `risk`, `auditProject` |
| `__resources__` | kebab-case plural URL segment | `risks`, `mitigation-plans` |
| `__ResourceLabel__` | Spanish singular for messages | `Riesgo` |
| `__ResourcesLabel__` | Spanish plural for messages | `Riesgos` |

Do a literal find-and-replace per file. Then customize the marked sections — `// CUSTOMIZE:` comments in the templates highlight where to insert fields, filters, RBAC, search columns, etc. The comments themselves should be removed in the final output; they exist only as scaffolding.

### Step 4 — Write the files

Write to `backend/src/modules/__resource__/__resource__.{dto,repository,service,controller,routes}.ts` (use the actual lowercased name — folder is the camelCase singular like `risk`, not `risks`, matching `expert` and `questionnaires`... wait, actually, look at the existing modules first). Existing convention:

- `auth/`, `users/`, `expert/`, `questionnaires/`, `stats/` — folder name matches what feels most natural (some plural, some singular, some collective).
- `projects/` holds both `client.*.ts` and `project.*.ts` — multiple resources can share a folder.

Ask the user for the folder name if ambiguous. Default to the URL plural (e.g. `risks/`).

### Step 5 — Register the router

Open `backend/src/app.ts`. Add (alphabetically):

```ts
import { __resource__Router } from './modules/__folder__/__resource__.routes.js';
// ...
app.use('/api/v1/__resources__', __resource__Router);
```

Place the import near the existing module imports and the `app.use` call near the others (look at the file — there's a clear "API routes" block).

### Step 6 — Verify

Run from the project root:

```bash
cd backend && npx tsc --noEmit
```

If errors appear, the most common causes are:

- Missing import for an enum (must come from `'../../generated/prisma/client.js'`, never from `@prisma/client`).
- Wrong Prisma accessor (`prisma.__prismaModel__` must match the camelCase of the model in `schema.prisma`).
- Forgot to remove `// CUSTOMIZE:` comments or kept a placeholder.
- New field is required in DB but optional in DTO (or vice versa).

Report success only after typecheck passes.

## Why these conventions exist

- **Soft delete + `deletedAt: null` filter everywhere** — auditing requires that "deleted" data remains queryable for compliance reports. Hard-deleting would lose audit history.
- **AuditLog on every mutation** — COSO II is an audit-engagement product; every change to a project, risk, response, etc. must be traceable to a user. Skipping the audit row defeats the product.
- **`successResponse` wrapper** — frontend always destructures `{ success, data, message, errors }`. Returning bare data breaks the React side.
- **`AppError.notFound`/`badRequest` (not `throw new Error`)** — the global error handler maps these to the right HTTP status. A bare Error becomes 500.
- **ESM `.js` imports for relative paths** — the project compiles to ESM and Node requires the explicit extension. Without `.js`, runtime fails even if typecheck passes.
- **Cursor pagination** — large audit datasets make offset pagination slow and inconsistent. The shared utils `buildCursorArgs`/`buildPaginatedResult` enforce a single style.
- **Repository layer** — keeps Prisma calls out of services so you can mock cleanly in unit tests. Even when "trivial," resist inlining `prisma.x.findMany` in the service.

## Notes

- If the user wants only some endpoints (e.g. read-only), generate the full set then comment-out the routes the user doesn't need, and ask "should I delete these or keep them dormant?". Easier to delete than to add later.
- If the entity has many-to-many relations or compound keys, the repository template's `create`/`update` will need extra plumbing — see `project.repository.ts:128` (`updateTeam` with `$transaction`) for the canonical example.
- If the user asks "and the frontend?", that's a separate task — point them to the future `frontend-page` skill or scaffold inline using the same patterns as the existing pages.
