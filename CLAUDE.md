# CLAUDE.md — Delta Consult COSO II Audit System

> Guía operativa para Claude Code en este repo. Todo lo que necesitas para no re-descubrir el proyecto cada sesión.

---

## 1. ¿Qué es este proyecto?

Sistema de auditoría bajo el marco **COSO II** (Committee of Sponsoring Organizations — Enterprise Risk Management) para la firma **Delta Consult** (Bolivia).

**Objetivo funcional:** digitalizar el levantamiento de cuestionarios COSO por proyecto de auditoría, calcular el nivel de madurez del control interno por Factor/Componente usando un motor experto de lógica difusa (Mamdani), y generar diagnósticos/recomendaciones para el cliente auditado.

**Usuarios:** auditores internos y consultores de Delta Consult.
**Idioma de UI, labels y mensajes de error:** **Español** (Bolivia).

---

## 2. Stack

### Backend — [backend/](backend/)
- **Runtime:** Node.js + TypeScript **ESM estricto** (`"type": "module"`).
- **Framework:** Express 4.
- **ORM:** Prisma 7 con **adapter `@prisma/adapter-pg`** (PrismaPg). El cliente se genera a `backend/src/generated/prisma/`.
- **DB:** PostgreSQL 16 (Docker).
- **Auth:** JWT (access+refresh) + Passport (Local + Google OAuth).
- **Validación:** Zod (`validate()` body, `validateQuery()` query).
- **Logger:** Pino (pino-pretty en dev).
- **Testing:** typecheck con `npx tsc --noEmit` (no hay framework de tests todavía).

### Frontend — [frontend/](frontend/)
- **Build:** Vite 5 + React 18 + TypeScript.
- **Estilos:** **Tailwind v4** (usa `@import "tailwindcss"` en CSS, sin `tailwind.config.js` tradicional).
- **Componentes:** **shadcn/ui** (instalado via el CLI oficial, componentes en [frontend/src/components/ui/](frontend/src/components/ui/)).
- **Router:** React Router v6 con **lazy routes**.
- **Estado global:** Zustand (`useAuthStore`).
- **HTTP:** axios con instancia configurada en [frontend/src/lib/api.ts](frontend/src/lib/api.ts) — baseURL `/api/v1`.

### Infraestructura local — [docker-compose.yml](docker-compose.yml)
| Servicio   | Puerto host | Puerto contenedor | Notas                                                        |
|------------|-------------|-------------------|--------------------------------------------------------------|
| postgres   | **5433**    | 5432              | Remapeado para no chocar con Postgres local en Windows.       |
| redis      | 6379        | 6379              | Para rate limiting / cache futuro.                           |
| pgadmin    | 5050        | 80                | UI de Postgres.                                              |

### Credenciales de desarrollo

> ⚠️ Solo para local. Nunca commitear credenciales reales.

- **App admin:** `admin@deltaconsult.bo` / `Admin@Delta2024!`
- **DB:** user `coso2_user`, pass `coso2_pass`, database `coso2_db`, host `localhost:5433`.
- **pgAdmin:** `admin@deltaconsult.bo` / `admin123`.

---

## 3. Identidad visual

Paleta Delta Consult — usar **siempre** para botones primarios, badges y headers:
- **Navy:** `#1B3A5C` (primario, fondos de header, botones principales).
- **Gold:** `#E8A838` (acento, badges, CTAs secundarios).
- Grises neutros Tailwind para texto y bordes.

No introducir colores ajenos a esta paleta sin pedir confirmación.

---

## 4. Convenciones de backend

### 4.1 Estructura de módulo (obligatoria)

Cada feature vive en `backend/src/modules/<nombre>/` con **5 archivos**:

```
modules/<nombre>/
├── <nombre>.dto.ts         # Zod schemas + inferred types
├── <nombre>.repository.ts  # Acceso a Prisma, select explícito, soft delete
├── <nombre>.service.ts     # Lógica de negocio + AuditLog en cada mutación
├── <nombre>.controller.ts  # Handlers Express, usa successResponse()
└── <nombre>.routes.ts      # authenticate + requireRole + validate
```

Para scaffolding hay una **skill custom:** [.claude/skills/backend-module/](.claude/skills/backend-module/). Invocar vía `Skill` tool cuando se pida "agregar módulo/CRUD/scaffold".

### 4.2 Imports críticos (memorizar)

```ts
// ESM obliga a sufijo .js en imports relativos incluso en .ts
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../shared/errors/appError.js';
import { successResponse } from '../../shared/dto/response.dto.js';
import { buildCursorArgs, buildPaginatedResult } from '../../shared/utils/pagination.js';
import { authenticate, type JwtPayload } from '../../middleware/auth.middleware.js';
import { requireRole } from '../../middleware/rbac.middleware.js';
import { validate, validateQuery } from '../../middleware/validation.middleware.js';

// Enums de Prisma SIEMPRE desde generated/, NUNCA desde '@prisma/client'
import { Role, ApprovalStatus, RiskLevel } from '../../generated/prisma/client.js';
```

### 4.3 Reglas no negociables

1. **Soft delete:** toda entidad con `deletedAt DateTime?` se filtra con `where: { deletedAt: null }` en lecturas; delete = `update({ deletedAt: new Date() })`.
2. **AuditLog en cada mutación:** CREATE/UPDATE/DELETE/cambio de estado **DEBEN** persistir fila en `AuditLog` con `userId`, `action`, `entityType`, `entityId`, `previousValues`, `newValues`, `ipAddress`. Es requisito de producto (COSO exige trazabilidad), no opcional.
3. **Paginación:** siempre cursor-based (`buildCursorArgs({ cursor, limit })`, `buildPaginatedResult(items, limit, totalCount)`). Nada de `skip/take`.
4. **Respuestas HTTP:** **siempre** `res.json(successResponse(data, 'Mensaje en español'))`. Errores se tiran con `AppError.notFound/badRequest/forbidden/conflict` y el handler global en [app.ts](backend/src/app.ts) los mapea.
5. **`req.user`:** castear a `JwtPayload` — `const { userId } = req.user as unknown as JwtPayload;`.
6. **Select explícito:** nunca devolver la entidad completa; definir `const xxxSelect = { ... } as const` en el repository y usarlo en todos los finders.
7. **Mensajes de error y labels en español** — `'Cuestionario no encontrado'`, no `'Questionnaire not found'`.

### 4.4 Registrar un nuevo módulo

1. Crear los 5 archivos en `modules/<nombre>/`.
2. Registrar en [backend/src/app.ts](backend/src/app.ts):
   ```ts
   import { xxxRouter } from './modules/xxx/xxx.routes.js';
   app.use('/api/v1/xxx', xxxRouter);
   ```
3. Si hay nuevos modelos Prisma: editar [backend/prisma/schema.prisma](backend/prisma/schema.prisma) y correr `npx prisma migrate dev --name <descripcion>` desde `backend/`.
4. `npx tsc --noEmit` antes de dar el módulo por terminado.

### 4.5 RBAC — matriz por defecto

Roles (enum `Role`): `ADMIN`, `GERENTE`, `SUPERVISOR`, `AUDITOR`, `CONSULTOR`.

| Operación | Roles permitidos por default |
|-----------|-----------------------------|
| Reads     | ADMIN, GERENTE, SUPERVISOR, AUDITOR |
| Writes    | ADMIN, GERENTE              |
| Aprobaciones de estado | ADMIN, GERENTE o SUPERVISOR según módulo |
| Consultar sólo lectura | AUDITOR, CONSULTOR |

Ajustar por módulo según la matriz del producto.

---

## 5. Convenciones de frontend

### 5.1 Estructura

```
frontend/src/
├── components/
│   ├── ui/             # shadcn/ui (Button, Card, Dialog, etc.)
│   ├── layout/         # Sidebar, TopBar, AppLayout
│   └── <feature>/      # Componentes específicos de feature
├── pages/              # Páginas (lazy-loaded)
├── routes/index.tsx    # Definición de rutas con lazy()
├── lib/api.ts          # Instancia axios con interceptor JWT
├── stores/             # Zustand stores (useAuthStore, etc.)
├── types/index.ts      # Tipos compartidos (debe reflejar DTOs backend)
└── hooks/              # Custom hooks
```

### 5.2 Agregar una página

1. Crear `frontend/src/pages/<feature>/XxxPage.tsx`.
2. Agregar lazy route en [frontend/src/routes/index.tsx](frontend/src/routes/index.tsx):
   ```tsx
   const XxxPage = lazy(() => import('../pages/<feature>/XxxPage'));
   // dentro del <Route>:
   <Route path="xxx" element={<XxxPage />} />
   ```
3. Si agrega entrada de navegación: editar [frontend/src/components/layout/Sidebar.tsx](frontend/src/components/layout/Sidebar.tsx).
4. Tipos compartidos (que reflejen el DTO del backend) van en [frontend/src/types/index.ts](frontend/src/types/index.ts).

### 5.3 Llamadas HTTP

Usar siempre el helper `api` (axios):
```tsx
import { api } from '../../lib/api';
import type { ApiResponse, PaginatedResult } from '../../types';

const { data } = await api.get<ApiResponse<PaginatedResult<Xxx>>>('/xxx?limit=25');
```

Baseurl es `/api/v1` (Vite proxy en dev), el token JWT se inyecta por interceptor desde `useAuthStore`.

### 5.4 UI

- Usar componentes de `components/ui/` (shadcn/ui) como primera opción.
- Tailwind utility classes. No CSS modules ni styled-components.
- Colores: `bg-[#1B3A5C]`, `bg-[#E8A838]` (o extender vía `@theme` en Tailwind v4 si se repiten).
- Mensajes en español, mismo tono que backend.

---

## 6. Modelo de datos COSO (jerarquía crítica)

Orden jerárquico (memorizar, se repite en múltiples módulos):

```
Formulario (template)
└── Component          # 8 componentes COSO II
    └── Factor         # árbol self-referential (parentId) — puede anidarse
        └── MainQuestion
            └── SubQuestion / SubItem  # checklist de sub-criterios
```

### Instancia respondida
```
Project
└── QuestionnaireInstance  # asignada a un AUDITOR
    └── QuestionResponse   # por cada MainQuestion
        ├── designAnswer: SI | NO | NA
        ├── complianceScore: 0-5
        ├── workPaperRef, doneBy
        └── SubChecks[]
```

### Estados (máquinas de estado)

- **ProjectStatus:** `PLANIFICACION → EN_CURSO → REVISION → FINALIZADO | CANCELADO`.
- **ApprovalStatus** (para `QuestionnaireInstance`): `BORRADOR → EN_REVISION → APROBADO | RECHAZADO`. Cada transición persiste un `WorkflowTransition` con el `userId` y timestamp. **Cuando `status=APROBADO`, las respuestas quedan bloqueadas (read-only).**

---

## 7. Módulos existentes

| Módulo | Ruta backend | Estado | Notas |
|--------|--------------|--------|-------|
| auth | `/api/v1/auth` | ✅ | Login local + Google OAuth, refresh tokens |
| users | `/api/v1/users` | ✅ | CRUD, soft delete, `?isActive=true`, `limit` max 100 |
| clients | `/api/v1/clients` | ✅ | CRUD empresas auditadas |
| projects | `/api/v1/projects` | ✅ | CRUD + asignación equipo |
| questionnaires (templates) | `/api/v1/questionnaires` | ✅ | Árbol Component→Factor→Question |
| questionnaires (instances) | `/api/v1/questionnaires/instances` | ✅ | Fase 2 completa: respuestas + estados |
| expert | `/api/v1/expert` | ✅ | Motor dual: Mamdani (difuso) + **CGR oficial**. `POST /instances/:id/diagnose` calcula ambos; `GET /instances/:id/diagnosis` |
| stats / dashboard | `/api/v1/stats`, `/api/v1/dashboard` | ✅ | Counts + dashboard ejecutivo (incl. `GET /dashboard/cgr`) |
| risks | `/api/v1/risks` | ✅ | CRUD + matriz P×I + mitigación + optimistic locking (`expectedVersion`→409) + `nature` (CGR) |
| kri | `/api/v1/kri` | ✅ | KRI + historial + semáforo |
| reports | `/api/v1/reports` | ✅ | PDF/XLSX. CGR: `cgr-executive.pdf`, `cgr-analytical.pdf`, `planilla-disenio.xlsx`, `planilla-funcionamiento.xlsx` |
| deficiencies | `/api/v1/deficiencies` | ✅ | **CGR** ControlDeficiency (4 atributos) + auto-populate + optimistic locking |
| sampling | `/api/v1/sampling` | ✅ | **CGR** procedimientos de muestreo (§6.3) + optimistic locking |
| objectives | `/api/v1/objectives` | ✅ | **ERM** (comp 2) objetivos por proyecto + categoría + `toleranceThreshold` (1-25) + opt-locking. UI: tab en ProjectDetail |
| risk-events | `/api/v1/risk-events` | ✅ | **ERM** (comp 3) eventos AMENAZA/OPORTUNIDAD ligados a objetivo; AUDITOR documenta; opt-locking. UI: tab en ProjectDetail |
| appetite | `/api/v1/appetite` | ✅ | **ERM** (comp 1) apetito por Client+categoría + `maxExposureScore` (1-25). `GET /:clientId/comparison` (informativo). UI: tab en ClientDetail |

### Encuadre arquitectónico — dos marcos en paralelo

El sistema mantiene **dos marcos COSO desacoplados**:

1. **Núcleo Control Interno (CGR / G-CE-018 v2, 5 componentes)** — cumplimiento normativo Ley 1178/SAFCO. **INTANGIBLE**: cuestionarios F-6209..F-6213, motor difuso/Mamdani, `cgr-engine` y diagnósticos no se alteran.
2. **Capa ERM de gestión (COSO ERM 2004, 8 componentes)** — buena práctica internacional, **aditiva** y sin cuestionario ni scoring difuso. Mapeo: comp 2 `Objective` · comp 3 `RiskEvent` · comp 4 inherente/residual en `Risk` · comp 5 `responseStrategy` · comp 1 `RiskAppetite`; comp 6/7/8 reusan MitigationPlan / Notification+AuditLog / KRI+portafolio.

**Reglas clave de la capa ERM** (no romper):
- **`Risk.probability`/`impact` NUNCA se renombran** — son la evaluación inherente vigente que leen dashboard/matriz/cgr. ERM agregó columnas **nullable**: `inherentProbability/Impact` (backfill = P×I), `residualProbability/Impact`, `residualLevel`, `responseStrategy`, `objectiveId`, `riskEventId`.
- **`createRisk` setea `inherent* = P×I`** al crear (ningún riesgo queda con inherent* null). La línea base inherente es **inmutable**: editar P×I NO la re-sincroniza; se actualiza a demanda con `POST /risks/:id/rebaseline-inherent` (RBAC ADMIN/GERENTE, AuditLog, opt-locking).
- **`residualLevel`** se deriva con el mismo `computeRiskLevel` (umbrales ≥20/≥12/≥6).
- **Comparación exposición vs apetito** centralizada en `appetite.comparison.computeAppetiteComparison` (función pura, reusada por `/risks/:id/exposure`, `/dashboard/:pid/erm-portfolio` y `/appetite/:clientId/comparison`). Regla: escala **1-25 vs 1-25 por MÁXIMO** (`maxResidualScore` vs `maxExposureScore` → `withinAppetite`), **nunca suma cruda**; `countOverTolerance` es complementario. La vista por cliente es informativa (solo proyectos activos `status≠CERRADO`, rollup por máx, bandera `solapamiento` de periodos).
- Sidebar: **un solo item "ERM"** → `/erm` (overview de portafolio). Objetivos/Eventos = tabs en ProjectDetail; Apetito = tab en ClientDetail.

### Motor experto (Fuzzy) — v3 `v3-gce018`

Vive en [backend/src/modules/expert/](backend/src/modules/expert/). **El experto es el documento G/CE-018 v2** (cuestionarios F-6209..F-6213). Detalle, citas y reglas retiradas: [docs/BASE_CONOCIMIENTO_GCE018.md](docs/BASE_CONOCIMIENTO_GCE018.md).

- **Cuestionarios v2:** 742 controles 0/1, en [prisma/canonical-structure-v2.json](backend/prisma/canonical-structure-v2.json).
  - Validar: `npx tsx scripts/validate-canonical-v2.ts`.
  - Cargar sin borrar datos: `npx tsx scripts/load-catalog-v2.ts`.
  - `QuestionnaireTemplate.escala`: `BINARIA` (v2, umbral 1) | `ESCALA_0_5` (CE/18 anterior, renombrado `<code>-CE18`, inactivo).
  - Cada instancia = un formulario = un componente CGR. Los grupos son un árbol de `Factor`; los títulos van en `MainQuestion.seccion`.
- **CPO con FC por nivel** (cuadros resumen de la guía): hoja = VR/VO; padre = promedio de los CPO de sus hijos con VO > 0. Se aplica en `gce018-pipeline.ts` y en `cgr-engine.ts` (este recibe el árbol con `parentId`).
- **Reglas:** solo Tabla Nº 4 (GCE-T4-*, GCE-PCI-01..03).
  - Retiradas por contradecir la guía: GCE-AC-*, GCE-PCI-04/05/06 (p. 53 y p. 81).
  - Ningún ajuste post-hoc del nivel.
- **Base de conocimiento:** `FuzzyRule` (`code`, `source`, `scope`, `componentId` null = genérica) y `RecommendationRule` (`source`). Sincronizar sin borrar datos con `npx tsx scripts/sync-gce018.ts`.
- **Memoria de trabajo** ([engine/working-memory.ts](backend/src/modules/expert/engine/working-memory.ts)): foto en `ExpertDiagnosis.workingMemory`.
- **Políticas** (ISA 230 ¶15-16):
  - Los diagnósticos se versionan (`supersededAt`), nunca se borran.
  - Instancia `APROBADO` → no se puede re-diagnosticar (400). Única excepción: el diagnóstico de cierre que dispara la propia aprobación (`cierreAprobacion`, worker BullMQ), uno por aprobación y nunca por HTTP.
  - `/expert/*` exige acceso al proyecto (`assertInstanceAccess`).
  - Sensibilidad validada con Zod.
- **Sin datos** (VO = 0): `linguistic: null`, `nivelCGR: 'Sin datos'`; el motor CGR marca `sinDatos: true`. Nunca se muestra como "Eficaz".
- **Claves internas:** `Deficiente/Aceptable/Satisfactorio` ≙ Ineficaz / Eficaz con salvedades / Eficaz (`ETIQUETA_CGR`).

### Motor CGR oficial (G/CE-018 v2)

Capa paralela a Mamdani. **Fuente única de verdad: PDF G/CE-018 v2** — ante duda de métrica/label/threshold/fórmula, consultar el PDF, NO inferir. Plan completo en [CGR_COMPLIANCE_ROADMAP.md](CGR_COMPLIANCE_ROADMAP.md).

Motor puro testeable en [backend/src/modules/expert/engine/cgr-engine.ts](backend/src/modules/expert/engine/cgr-engine.ts):
- **Binaria 0/1:** `complianceScore ≥ threshold (default 3)` → 1, sino 0.
- **CPO** (Calificación Proporcional Obtenida) = VR/VO por factor; FC normaliza igualdad entre componentes; CPO sistema = ΣVRP/ΣVOP.
- **Tabla Nº 4** (`classifyByCPO`): CPO≥0.67 EFICAZ · ≥0.34 EFICAZ_CON_SALVEDADES · <0.34 INEFICAZ.
- **Tabla Nº 5** (`deriveDeficiencyType`): matriz Diseño×Eficacia → `DeficiencyType`. Se persiste en `QuestionResponse.deficiencyType` al `upsertResponse`.
- **Tabla Nº 6** (`classifyDeficiency`): significatividad inversa al CPO.
- Resultado serializado en `ExpertDiagnosis.cgrEvaluation` (Json).

**Enums CGR** (siempre desde `generated/prisma/client.js`): `DeficiencyType`, `SignificatividadDeficiencia`, `SamplingType`, `RiskNature`, `ReportStage`.

**Informes CGR (estructura RÍGIDA, secciones obligatorias):**
- Ejecutivo (§7.2.1, secciones a-i) → `reports/renderers/executive-report-cgr.ts`
- Analítico (§7.2.2, 4 atributos Condición/Criterio/Causa/Efecto por deficiencia) → `analytical-report-cgr.ts`
- Planillas diseño/funcionamiento (§6.3) → `planilla-{disenio,funcionamiento}.ts`
- Marco normativo en TODO informe oficial: helper `drawMarcoNormativo` en `pdf-styles.ts`.

**Ciclo de informe** (`AuditProject.reportStage`, máquina de estados): `PENDIENTE → EVALUACION_COMPLETA → INFORME_BORRADOR → INFORME_REVISADO → INFORME_FINAL → ENTREGADO`. `PATCH /projects/:id/report-stage`. Transiciones a hitos (REVISADO/FINAL/ENTREGADO) notifican manager+supervisor.

**Optimistic locking** (deficiencies, sampling, risks): cliente envía `expectedVersion`; mismatch → `AppError(409, 'STALE_VERSION')`; repo hace `version: { increment: 1 }` atómico. Frontend maneja 409 → toast + reload.

### Ciclo COSO ERM integrado (módulos enlazados)

Los módulos ya NO son silos. Clave de unión: **`componentId` + `projectId`**.

- **Deficiencia → Riesgo**: `Risk.origin` (`MANUAL`/`DERIVADO_DEFICIENCIA`) + `Risk.sourceDeficiencyId` (FK). `GET /risks/suggest-from-deficiency/:deficiencyId` sugiere P×I según significatividad (MUY=4×5·SIG=3×4·NO=2×3, editable); el auditor confirma vía `POST /risks` (origin+sourceDeficiencyId). Idempotente: `findDerivedRisk` evita duplicados (409). UI: botón "Generar riesgo" en [InstanceDeficienciesPage](frontend/src/pages/questionnaires/InstanceDeficienciesPage.tsx) + badge "Derivado de deficiencia" en RisksPage.
- **KRI → Riesgo**: `KRI.riskId` (opcional) vincula el indicador al riesgo que monitorea. Selector en el form de KRI.
- **Vista de ciclo**: `GET /dashboard/:pid/coso-cycle` → por componente cruza CPO/nivel (motor) × deficiencias (x sig) × riesgos (x nivel) × KRI (último status) + bandera `coherencia` (OK/REVISAR). Regla: componente débil (CPO<0.67) sin riesgos o sin deficiencias = REVISAR; KRI rojo con CPO eficaz = REVISAR. UI: tab "Ciclo COSO" en ProjectDetailPage ([CosoCyclePanel](frontend/src/components/cgr/CosoCyclePanel.tsx)).
- **Gating de coherencia**: `changeReportStage` a `INFORME_FINAL` se bloquea (`AppError.badRequest`) si `coso-cycle.resumen.aRevisar > 0`. Fuerza cerrar el ciclo antes de aprobar el informe.

Enum nuevo: `RiskOrigin` (desde `generated/prisma/client.js`). Migración: `coso_cycle_links`.

---

## 8. Roadmap CGR Compliance — COMPLETO (Fases A-E ✅)

Fases A-E del [CGR_COMPLIANCE_ROADMAP.md](CGR_COMPLIANCE_ROADMAP.md) implementadas + hardening P0-P2:
- P0: tests deficiency/sampling, seed CGR demo, CI con vitest + migrate status
- P1: optimistic locking + RBAC audit (AUDITOR documenta deficiencias/muestreo)
- P2: notificaciones reportStage, índices medidos (no requeridos a este volumen), restore drill (`bash scripts/restore-drill.sh`)

Pendiente opcional: workflow informe final UI avanzado, dashboard CGR ampliado, E2E CGR live.

Para nuevos módulos, **invocar skill `backend-module`** (+ `frontend-page` después de la API).

---

## 9. Skills instaladas

### Custom (en este repo)
- **`.claude/skills/backend-module/`** — Scaffolding completo de módulo backend con las 5 capas. Invocar cuando se pida "agregar módulo / CRUD / nuevo recurso". Tiene templates en `assets/` con placeholders `__Resource__`/`__resource__`/`__prismaModel__`.
- **`.claude/skills/frontend-page/`** — Scaffolding de página frontend (list + detail + modal) con paginación cursor, react-hook-form+zod, colores navy/gold. Invocar cuando se pida "crear página/UI/pantalla de X". Pair con `backend-module` — correr **después** de que exista la API.

### Externas (user scope)
- **`caveman`** — optimización agresiva de tokens.
- **`shadcn`** — referencia de componentes shadcn/ui (instalada en `frontend/.claude/skills/shadcn/`).
- **`document-skills@anthropic-agent-skills`** — bundle oficial de Anthropic con `pdf`, `docx`, `xlsx` y `pptx`. Manipulación vía scripts Python sin cargar binarios al contexto. **Usar cuando se implemente el módulo de Reportes** (exportar diagnósticos COSO a PDF para cliente, Excel para trabajo interno).

---

## 10. Comandos frecuentes

### Backend
```bash
cd backend
npm run dev                              # servidor con nodemon
npx tsc --noEmit                         # typecheck (correr antes de dar algo por terminado)
npx prisma migrate dev --name <desc>     # nueva migración
npx prisma generate                      # regenerar cliente si editaste schema
npm run seed                             # ⚠️ DESTRUCTIVO: borra datos de negocio y recarga demo (= npx tsx prisma/seed.ts)
```

### Frontend
```bash
cd frontend
npm run dev           # Vite dev server (http://localhost:5173)
npx tsc --noEmit      # typecheck
npm run build         # build de producción
```

### Docker
```bash
docker compose up -d            # levanta postgres + redis + pgadmin
docker compose logs -f postgres # debug
docker compose down -v          # reset total (borra volúmenes)
SEED_ON_START=true docker compose up -d backend   # ⚠️ seed DESTRUCTIVO al arrancar (default false; ignorado en production)
docker compose -f docker-compose.yml -f docker-compose.e2e.yml up -d   # E2E: DISABLE_RATE_LIMIT=true
```

---

## 11. Git y PRs

- **Branch principal de trabajo:** `develop`. PRs van a `main`.
- **Convención de commits (español):**
  - `feat: descripción`
  - `fix: descripción`
  - `docs: descripción`
  - `refactor: descripción`
  - `chore: descripción`
- **Releases por checkpoint** (ver `release/vX.Y` branches previos).
- No forzar push a `main`.
- No amend de commits ya pusheados.

---

## 12. Gotchas conocidos (no repetir errores)

- **`@prisma/client` no existe en este proyecto.** Los enums SIEMPRE se importan de `'../../generated/prisma/client.js'`. Equivocarse rompe el typecheck con mensajes confusos.
- **Sufijo `.js` en imports relativos** aunque sea `.ts` — es requisito de ESM, no un error.
- **`UserQueryDto.limit` tiene cap de 100.** No usar `?limit=200` desde frontend; Zod lo rechaza y el error genérico se pierde en un `Promise.all`.
- **Postgres en puerto 5433**, no 5432. Windows suele tener un Postgres local que choca.
- **`req.user` viene de Passport como `Express.User`**; castear siempre: `req.user as unknown as JwtPayload`.
- **Al aprobar una instancia (`ApprovalStatus.APROBADO`), las respuestas se bloquean.** El servicio tira `AppError.badRequest` si intentas escribir sobre una instancia aprobada.
- **`prisma migrate diff --from-migrations` necesita `--shadow-database-url`.** En CI usar `prisma migrate status` para detectar drift.
- **`prisma migrate dev` falla si no le pasas DB sin drift.** No usar `--skip-seed` (flag no existe en Prisma 7).
- **`npm run build` emite a `dist/`** y vitest puede recoger los `.test.js` duplicados → falsos fallos en tests que escriben TMP. `vitest.config.ts` ya excluye `dist/`; si ves fallos raros, `rm -rf dist`.
- **CGR: filtrar `deficiencyType: { not: NINGUNA }` excluye NULLs** (SQL three-valued logic). Para incluir legacy null usar `OR: [{ deficiencyType: null }, { deficiencyType: { not: NINGUNA } }]`.
- **Auto-populate deficiencias derivado del CPO del componente** desde `ExpertDiagnosis.cgrEvaluation` — requiere diagnóstico ejecutado primero.
- **`npm run seed` es destructivo para datos de negocio:** `cleanDemoData()` hace `deleteMany({})` sobre clientes, proyectos, instancias, respuestas, riesgos y diagnósticos. El contenedor `coso2-backend` **ya NO lo corre al arrancar**: `entrypoint.sh` solo seedea si `SEED_ON_START=true` (default `false` en `docker-compose.yml`) y nunca con `NODE_ENV=production`. Además `seed.ts` aborta con `NODE_ENV=production` salvo `ALLOW_DESTRUCTIVE_SEED=true`. Para seedear explícitamente: local `cd backend && npx tsx prisma/seed.ts`, o Docker `SEED_ON_START=true docker compose up -d backend` (recrea el contenedor; volver a `false` después). Para recargar la base de conocimiento sin borrar datos usar `scripts/sync-gce018.ts`.
- **`DISABLE_RATE_LIMIT` ya no está en el compose base** (aplicaba también a prod). Para E2E: `docker compose -f docker-compose.yml -f docker-compose.e2e.yml up -d`. Nunca combinar el override e2e con `docker-compose.prod.yml`.
- **Backups locales:** directorio configurable con env `BACKUPS_DIR`; default `<cwd>/backups` (`/app/backups` = volumen `backend-backups` en Docker; `backend/backups` en local).
- **El gestor de paquetes es `pnpm`, NO npm.** Solo existe `pnpm-lock.yaml`. `npm install`/`npm i` revientan con `Cannot read properties of null (reading 'matches')` porque npm no entiende el `node_modules` symlinkeado de pnpm. Para instalar deps usar **`pnpm add <pkg>`** (`pnpm add -D` para dev). `npm run <script>` y `npx <bin>` sí funcionan (solo ejecutan, no resuelven árbol), por eso el resto de la guía los menciona.

---

## 13. Checklist antes de cerrar una tarea

- [ ] `npx tsc --noEmit` pasa en backend.
- [ ] `npx tsc --noEmit` pasa en frontend (si tocaste frontend).
- [ ] Si agregaste un módulo, está registrado en [backend/src/app.ts](backend/src/app.ts).
- [ ] Si agregaste página, está en [frontend/src/routes/index.tsx](frontend/src/routes/index.tsx) y (si corresponde) en [Sidebar.tsx](frontend/src/components/layout/Sidebar.tsx).
- [ ] Mutación tiene `AuditLog`.
- [ ] Mensajes y labels en español.
- [ ] Colores navy/gold si hay UI primaria.
- [ ] Soft delete respetado (filtro `deletedAt: null` en reads).
- [ ] Ningún secreto hardcodeado.

---

## 14. Cuándo preguntar antes de actuar

- Cambios en `schema.prisma` que impliquen migraciones destructivas (drop column, cambio de tipo).
- Cambios en la matriz RBAC (puede romper accesos en UAT).
- Cambios en la fórmula del motor experto (afecta diagnósticos ya emitidos).
- Despliegues, force-push, cambios en CI.
- Borrado de archivos que no estés 100% seguro que son basura.

Para el resto (nuevos módulos, páginas, fixes, refactors locales) proceder directo y reportar al final.
