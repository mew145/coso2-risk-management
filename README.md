# Sistema Gerencial COSO II — Delta Consult

Sistema de auditoría con motor experto difuso Mamdani para evaluación del marco **COSO II** (Enterprise Risk Management) — **Delta Consult Ltda.** · La Paz, Bolivia.

---

## Qué hace

Plataforma web que digitaliza el ciclo completo de auditoría interna bajo marco COSO II:

- **Captura estructurada** de respuestas a cuestionarios COSO (8 componentes · 5 plantillas · ~200 preguntas)
- **Motor experto difuso Mamdani** que clasifica madurez del control interno por componente (Deficiente / Aceptable / Satisfactorio) con explicabilidad y análisis de sensibilidad
- **Gestión de riesgos** con matriz P×I 5×5, planes de mitigación, niveles BAJO/MEDIO/ALTO/CRÍTICO
- **KRI** (Key Risk Indicators) con thresholds verde/amarillo/rojo + histórico + alertas automáticas
- **Reportes profesionales**: diagnóstico técnico PDF, resumen ejecutivo PDF, consolidado multi-proyecto PDF, respuestas XLSX, riesgos XLSX
- **Auditoría completa**: AuditLog en cada mutación, exportable a CSV/XLSX (compliance COSO + GDPR)
- **Dashboard ejecutivo** con KPIs, heatmap P×I, donut por componente, KRI gauges, actividad reciente

---

## Stack Tecnológico

### Backend
- **Runtime**: Node.js 22 LTS + TypeScript ESM estricto
- **Framework**: Express 5
- **ORM**: Prisma 7 (adapter `@prisma/adapter-pg`)
- **DB**: PostgreSQL 17
- **Cache / Queue / PubSub**: Redis 7
- **Auth**: Passport (Local + Google + Microsoft + LinkedIn OAuth) + JWT access/refresh + Sessions revocables + TOTP 2FA + backup codes
- **Realtime**: Socket.IO + Redis adapter (multi-instance)
- **Jobs**: BullMQ worker (diagnóstico async) + scheduler interno (KRI alerts, deadlines, mitigación, backups)
- **Validación**: Zod (DTOs + env + idempotency)
- **Logger**: Pino estructurado (JSON prod, pretty dev)
- **Errores**: Sentry con PII scrubbing
- **Métricas**: Prometheus prom-client (`/metrics`)
- **Reportes**: PDFKit (streaming) + ExcelJS

### Frontend
- **Build**: Vite 5 + React 19 + TypeScript
- **Estilos**: Tailwind v4 + tokens semánticos light/dark
- **Componentes**: shadcn/ui sobre Base UI Components (`@base-ui/react`)
- **Router**: React Router 7 con lazy routes
- **State**: Zustand (persistido en localStorage)
- **HTTP**: axios con interceptor JWT + refresh automático
- **Charts**: Recharts (AreaChart, PieChart, BarChart, heatmaps)
- **Forms**: react-hook-form + zod

### Infraestructura
- **Containerización**: Docker + Docker Compose (dev + prod override)
- **CI/CD**: GitHub Actions (tests + TruffleHog secret scan bloqueante + pnpm audit + dependency-review)
- **Pre-commit**: lefthook
- **E2E**: Playwright (5 flujos críticos)
- **Load testing**: k6 (baseline 100 VUs + stress)
- **Security testing**: OWASP ZAP scripts

---

## Motor Experto Mamdani

Algoritmo principal: **Sistema de Inferencia Difusa Mamdani** (Mamdani 1975).

**Pipeline:**

```
SI/NO/NA + complianceScore[0-5]   ← Input cualitativo + ordinal
            ↓
score crisp por pregunta [0,1]    ← Cuantitativo continuo
            ↓
score por factor (promedio ponderado por optimalScore)
            ↓
Fuzzificación: μ_Def, μ_Acc, μ_Sat ∈ [0,1]³
            ↓
Reglas IF-THEN (AND/OR/NOT/hedges, configurables por componente)
            ↓
T-norm/T-conorm + clipping Mamdani + agregación max
            ↓
Defuzzificación (centroide / MoM / SoM / LoM / bisector / weighted_avg)
            ↓
Clasificación lingüística + recomendaciones priorizadas
```

**Capacidades extra:**
- **Análisis de sensibilidad**: `∂(crisp)/∂(score_factor)` vía perturbación δ
- **Trace de inferencia** (explainability): qué reglas dispararon y con qué fuerza
- **Cuantificación de incertidumbre** por componente
- **Configuración runtime** de MFs, reglas y operadores via UI admin

Implementación pura en TypeScript testeable: [`backend/src/modules/expert/engine/`](backend/src/modules/expert/engine/)

---

## Requisitos Previos

- Node.js 22 LTS (`nvm use 22`)
- Docker Desktop
- pnpm (`npm install -g pnpm`)
- Git

---

## Quick Start (Desarrollo)

```bash
# 1. Clonar
git clone https://github.com/mew145/coso2-risk-management.git
cd coso2-risk-management

# 2. Copiar variables de entorno
cp .env.example .env
cp backend/.env.example backend/.env
# Editar valores en .env (al menos JWT_SECRET, JWT_REFRESH_SECRET)
# Generar secretos: openssl rand -base64 64

# 3. Levantar stack completo (postgres + redis + backend + frontend)
docker compose up -d

# 4. Esperar healthchecks (~30s) y verificar
curl http://localhost:3000/api/v1/health
# {"success":true,"data":{"status":"ok","db":"ok","redis":"ok","smtp":"skip"}}

# 5. Acceso
# Frontend:  http://localhost:5173
# Backend:   http://localhost:3000/api/v1
# pgAdmin:   http://localhost:5050  (PGADMIN_EMAIL / PGADMIN_PASSWORD; defaults solo-dev en docker-compose.yml)
```

### Credenciales seed (solo DEV)

El seed (`npm run seed`, o `SEED_ON_START=true` en compose) crea:

- **Admin** `admin@deltaconsult.bo` — password desde `SEED_ADMIN_PASSWORD`. Fuera de producción hay un
  default de desarrollo (ver `CLAUDE.md`); con `NODE_ENV=production` la variable es **obligatoria** (≥ 12 caracteres).
- **Usuarios demo** (gerente, supervisores, auditores, consultor `@deltaconsult.bo`) — password desde
  `SEED_DEMO_PASSWORD` (default dev). Solo se crean si `SEED_DEMO_USERS !== 'false'` y `NODE_ENV !== 'production'`.

El seed imprime únicamente los emails; las contraseñas nunca se escriben en logs.

> ⚠️ Los defaults de desarrollo son públicos: nunca usarlos fuera de un entorno local.

---

## Estructura del Proyecto

```
coso2-risk-management/
├── backend/                    # API REST + WebSocket
│   ├── src/
│   │   ├── modules/            # 14 módulos hexagonales (auth, users, projects,
│   │   │   │                   #   clients, questionnaires, expert, risks, kri,
│   │   │   │                   #   reports, audit, dashboard, files, notifications,
│   │   │   │                   #   stats, expert-admin)
│   │   ├── jobs/               # BullMQ worker + scheduler (KRI, deadlines, backup)
│   │   ├── middleware/         # auth, RBAC, validate, idempotency, rateLimiter
│   │   ├── shared/             # utils, errors, dto, response
│   │   ├── config/             # env, prisma, redis, sentry, metrics, cors, storage
│   │   └── websocket/          # Socket.IO + Redis adapter
│   ├── prisma/                 # schema + migrations + seed
│   ├── assets/                 # logos SVG embedded en PDFs
│   └── __tests__/              # 236 tests vitest
├── frontend/                   # SPA React 19
│   ├── src/
│   │   ├── pages/              # 30+ páginas lazy-loaded
│   │   ├── components/         # ui, layout, expert, files, shared
│   │   ├── stores/             # Zustand (auth, ui)
│   │   ├── lib/                # api, socket, utils, validators, toast
│   │   ├── hooks/              # useTheme, useNotifications
│   │   └── routes/             # React Router 7 lazy routes
│   └── nginx.conf              # Config nginx prod (SPA fallback)
├── e2e/                        # Playwright (5 flujos críticos)
├── loadtest/                   # k6 scripts (baseline + stress)
├── security/                   # OWASP ZAP scripts
├── docs/                       # BACKUP_RESTORE, DATA_RETENTION, SECURITY_FINDINGS
├── docker-compose.yml          # Dev stack
├── docker-compose.prod.yml     # Override producción (resource limits, no source mounts)
├── ROADMAP.md                  # Fases 0-7 (funcional)
├── PRODUCTION_HARDENING.md     # Fases 8-15 (production-ready)
├── CLAUDE.md                   # Guía operativa para devs
└── README.md
```

---

## Módulos del Sistema

| Módulo | Endpoint base | Responsabilidad |
|---|---|---|
| `auth` | `/api/v1/auth` | Login, OAuth, 2FA TOTP, refresh tokens, sessions, password reset, email verification |
| `users` | `/api/v1/users` | CRUD usuarios, avatar upload, GDPR export, profile |
| `clients` | `/api/v1/clients` | CRUD empresas auditadas |
| `projects` | `/api/v1/projects` | CRUD proyectos + asignación equipo + estados |
| `questionnaires` | `/api/v1/questionnaires` | Templates COSO + instancias con workflow |
| `expert` | `/api/v1/expert` | Motor Mamdani: diagnose, get latest, sensitivity |
| `expert-admin` | `/api/v1/expert-admin` | Configuración MFs, reglas fuzzy, motor por componente |
| `risks` | `/api/v1/risks` | CRUD riesgos + matriz P×I + planes de mitigación |
| `kri` | `/api/v1/kri` | CRUD KRIs + mediciones históricas + alertas |
| `reports` | `/api/v1/reports` | PDF diagnóstico + ejecutivo + consolidado + XLSX |
| `audit` | `/api/v1/audit` | Log inmutable + export CSV/XLSX streaming |
| `dashboard` | `/api/v1/dashboard` | Summary, radar, heatmap, activity, alerts (con Redis cache) |
| `files` | `/api/v1/files` | Evidencias auditoría + avatares (MIME + magic bytes validation) |
| `notifications` | `/api/v1/notifications` | In-app + Socket.IO push + email preferencias |
| `stats` | `/api/v1/stats` | Estadísticas globales para dashboard |

---

## Comandos Frecuentes

### Backend
```bash
cd backend
pnpm dev                           # tsx watch + hot reload
pnpm test                          # 236 tests vitest
npx tsc --noEmit                   # typecheck (correr antes de commit)
npx prisma migrate dev             # nueva migración
npx prisma generate                # regenerar cliente
pnpm run seed                      # seed roles + admin + catálogo COSO
```

### Frontend
```bash
cd frontend
pnpm dev                           # Vite dev server
pnpm test                          # 14 tests vitest
npx tsc --noEmit                   # typecheck
pnpm build                         # build producción
```

### Docker
```bash
docker compose up -d               # levantar stack dev
docker compose logs -f backend     # debug backend
docker compose down                # parar (mantiene volúmenes)
docker compose down -v             # reset total (borra volúmenes — destructivo)
docker exec coso2-postgres psql -U coso2_user -d coso2_db    # consola DB
```

### Tests E2E
```bash
cd e2e
pnpm install
pnpm exec playwright test          # corre los 5 flujos críticos contra stack docker
```

### Load testing
```bash
docker run --rm -i grafana/k6 run - < loadtest/k6-baseline.js
```

### Security scan
```bash
./security/zap-scan.sh baseline    # OWASP ZAP scan pasivo
```

---

## Seguridad

Defensa en capas implementada:

| Capa | Mecanismo |
|---|---|
| Network | CORS allowlist + Helmet (HSTS, CSP en prod) |
| Transport | HTTPS + Cross-Origin-Resource-Policy |
| Auth | JWT short-lived + refresh rotation + session revocation + TOTP 2FA + backup codes |
| Authz | RBAC middleware (`requireRole`) + IDOR `assertProjectAccess` |
| Input | Zod schemas + body limit 1mb + UUID validation + idempotency keys |
| Rate limiting | Global 300/15min + login 5/min + uploads 10/min + reports 5/min (IPv6-safe) |
| Brute force | bcrypt cost 12 + lockout + timing-safe email enumeration |
| File uploads | MIME whitelist + magic bytes + size cap 10MB |
| Audit | AuditLog inmutable en cada mutación (compliance COSO + 7 años retención) |
| Secrets | env vars only, nunca hardcoded; `.env.example` con instrucciones rotación |
| Sentry | PII scrubbing en `beforeSend` (passwords, tokens, emails) |
| CI | TruffleHog bloqueante + pnpm audit + dependency-review |

Detalle de findings + política en [`docs/SECURITY_FINDINGS.md`](docs/SECURITY_FINDINGS.md).

---

## Testing

| Tipo | Cantidad | Framework |
|---|---|---|
| Unit + integration backend | 236 | vitest + supertest |
| Unit frontend | 14 | vitest + @testing-library/react |
| E2E | 5 flujos | Playwright |
| Load | baseline + stress | k6 |
| Security | OWASP Top 10 | ZAP scripts |
| Secret scan | continuo | TruffleHog (CI) |

---

## Despliegue Producción

Stack override en [`docker-compose.prod.yml`](docker-compose.prod.yml):

```bash
# Variables prod (no commitear). Interpolación de compose (.env raíz o entorno del host):
#   DB_PASSWORD, REDIS_PASSWORD, JWT_SECRET, JWT_REFRESH_SECRET (≥ 32, distintos),
#   FRONTEND_URL (https://…), BACKUP_PUBLIC_KEY (node scripts/backup-genkey.mjs)
# Secretos extra del backend (SMTP_*, SENTRY_DSN, METRICS_TOKEN, BACKUP_S3_*, OAuth):
cp backend/.env.example backend/.env.production   # o BACKEND_ENV_FILE=/ruta/segura

# Levantar prod (build de imágenes prod + migraciones one-off + backend + nginx)
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build

# Diferencias vs dev:
# - Backend: target `prod` del Dockerfile multi-stage → `node dist/index.js`, sin fuentes TS ni
#   devDeps, USER node. Migraciones en el servicio one-off `migrate` (prisma migrate deploy).
# - env.ts valida en producción: JWT ≥ 32, FRONTEND_URL https, BACKUP_PUBLIC_KEY y password de Redis.
# - `environment` del backend reemplazado (!override): sin CI/polling/URLs localhost del dev.
# - Frontend: nginx multi-stage; proxy /api/ y /socket.io/ → backend:3000 (VITE_API_URL=/api/v1).
# - DB/Redis/backend sin puertos al host; solo nginx :80 (TLS en el balanceador/reverse proxy).
# - Redis password obligatorio + appendonly + maxmemory LRU
# - Resource limits, logs json-file con rotación, healthchecks
# - pgAdmin deshabilitado (profile dev-tools)
```

pnpm está fijado (`packageManager: pnpm@10.34.9` en `backend/` y `frontend/`, mismo valor en Dockerfiles y CI).
Usar `corepack enable` para obtener la versión correcta.

Procedimiento de backup/restore: [`docs/BACKUP_RESTORE.md`](docs/BACKUP_RESTORE.md)
Política de retención de datos: [`docs/DATA_RETENTION.md`](docs/DATA_RETENTION.md)

---

## Documentación adicional

| Doc | Contenido |
|---|---|
| [`CLAUDE.md`](CLAUDE.md) | Guía operativa para desarrolladores + convenciones |
| [`ROADMAP.md`](ROADMAP.md) | Fases 0-7 (funcionalidad base) |
| [`PRODUCTION_HARDENING.md`](PRODUCTION_HARDENING.md) | Fases 8-15 (production-ready) |
| [`docs/BACKUP_RESTORE.md`](docs/BACKUP_RESTORE.md) | Procedimientos backup/restore |
| [`docs/DATA_RETENTION.md`](docs/DATA_RETENTION.md) | Política retención datos |
| [`docs/SECURITY_FINDINGS.md`](docs/SECURITY_FINDINGS.md) | Findings de auditoría de seguridad |
| [`security/README.md`](security/README.md) | Setup OWASP ZAP |
| [`e2e/README.md`](e2e/README.md) | Tests Playwright |
| [`loadtest/README.md`](loadtest/README.md) | Tests de carga k6 |

---

## Convenciones

### Branches (GitFlow)
- `main` — Producción
- `develop` — Integración
- `feature/*` — Nuevas funcionalidades
- `release/*` — Preparación versiones
- `hotfix/*` — Correcciones urgentes

### Commits (Conventional)
```
feat:      nueva funcionalidad
fix:       corrección de bug
refactor:  refactorización sin cambio funcional
docs:      documentación
test:      pruebas
chore:     mantenimiento (deps, config)
perf:      mejora de performance
style:     formato (no afecta lógica)
```

### Idioma
- **UI, labels, mensajes de error**: Español (Bolivia)
- **Código, comentarios, commits**: Español también (consistencia con dominio)

---

## Licencia

Software propietario — **Delta Consult Ltda.** © 2026

Uso interno. Distribución y reproducción requieren autorización expresa por escrito.
