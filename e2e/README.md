# E2E Tests — Delta Consult COSO II

Tests end-to-end con Playwright. Valida integración real frontend + backend + DB.

## Setup

```bash
cd e2e
pnpm install
pnpm install:browsers   # descarga Chromium (~150MB, primera vez)
```

## Pre-requisitos

Stack corriendo en localhost:
```bash
docker compose -f docker-compose.yml -f docker-compose.e2e.yml up -d  # stack + DISABLE_RATE_LIMIT=true (override solo E2E)
# DB vacía: anteponer SEED_ON_START=true (seed DESTRUCTIVO, el backend ya no seedea al arrancar)
```

Verificar:
- Backend healthy: `curl http://localhost:3000/api/v1/health`
- Frontend respondiendo: `curl http://localhost:5173`
- Admin seed existe: usuario `admin@deltaconsult.bo` / `Admin@Delta2024!`

## Comandos

```bash
pnpm test              # corre todos los specs headless
pnpm test:ui           # UI mode interactivo (mejor para debug)
pnpm test:debug        # modo debug step-by-step
pnpm report            # ver último HTML report
pnpm test 01-auth      # solo un archivo
```

## Estructura

| Spec | Cubre |
|------|-------|
| `01-auth.spec.ts` | Login válido/inválido, email normalization, redirect protected, logout, sesión sin perfil |
| `02-client-project-flow.spec.ts` | Crear cliente → crear proyecto vinculado (flujo gerencial) |
| `03-reports.spec.ts` | ReportesPage carga, selecciona proyecto, muestra cards |
| `04-rbac-idor.spec.ts` | RBAC API directo: 401 sin token, rate limit login, body limit 413 |
| `05-smoke-pages.spec.ts` | 13 páginas principales cargan sin errores JS + legales públicas |
| `06-cgr-flow.spec.ts` | CGR G/CE-018: tarjetas Reportes, tabs Perfil/Informe, naturaleza riesgo |
| `auth.setup.ts` | Login único → storageState reusado por el resto |

## Fixtures

`fixtures.ts` expone:
- `loginAsAdmin(page)` — helper login + esperar dashboard
- `test` extendido con `loggedPage` (ya autenticado)
- Constants: `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `API_URL`

## Variables de entorno

| Var | Default | Uso |
|-----|---------|-----|
| `E2E_BASE_URL` | `http://localhost:5173` | URL del frontend |
| `E2E_API_URL` | `http://localhost:3000/api/v1` | URL del API |
| `E2E_ADMIN_EMAIL` | `admin@deltaconsult.bo` | Credenciales seed |
| `E2E_ADMIN_PASSWORD` | `Admin@Delta2024!` | |
| `DISABLE_RATE_LIMIT` | — | Setear en backend Y en e2e para runs deterministas |

## ⚠️ Rate limiting y runs repetidos

El backend tiene rate limit global (300 req/15min) y de login (5/min). Correr la
suite varias veces seguidas puede tripear el limiter → 429 → fallos espurios de login.

**Suite determinista (recomendado para CI y runs repetidos):** levantar el backend con
`DISABLE_RATE_LIMIT=true` y exportar la misma var al correr Playwright:

```bash
# backend (docker: usar el override docker-compose.e2e.yml; el compose base ya NO lo setea)
DISABLE_RATE_LIMIT=true npm run dev
# e2e (otra terminal)
DISABLE_RATE_LIMIT=true pnpm test
```

Con la var activa, el test `04 › rate limit login` se auto-salta (no hay límite que probar);
el resto corre sin riesgo de 429. Sin la var, correr la suite **una sola vez** tras ~15min de reposo.

## Autenticación (storageState)

`tests/auth.setup.ts` hace login **una sola vez** y guarda el estado en
`playwright/.auth/admin.json`. Los demás tests reusan esa sesión (proyecto `chromium`
con `storageState`) → no re-loguean por test → no tripean el login limiter.
El proyecto `auth` (01-auth) corre sin storageState porque prueba el login en sí.
| `CI` | (auto) | activa retries=2 + `--forbid-only` |

## CI

GitHub Actions (`.github/workflows/e2e.yml`, pendiente):
```yaml
- uses: actions/checkout@v4
- run: SEED_ON_START=true docker compose -f docker-compose.yml -f docker-compose.e2e.yml up -d --wait
- run: cd e2e && pnpm install && pnpm install:browsers
- run: cd e2e && pnpm test
- if: failure()
  uses: actions/upload-artifact@v4
  with: { name: playwright-report, path: e2e/playwright-report }
```

## Convenciones

- **Tests no paralelos** (`workers: 1`) — comparten DB seed.
- **Datos únicos por test** — usa `Date.now()` en nombres para evitar conflictos UNIQUE.
- **Selectors semánticos** — `getByRole`, `getByLabel` antes que CSS.
- **Timeouts generosos** — 10s action, 15s navigation (DB+API+UI cadena).
- **Trace+screenshot on retry** — debugging post-mortem.

## Limitaciones

- No cubre flujo OAuth (requiere config Google/Microsoft real).
- No cubre WebSocket realtime (notifications). Mejora futura.
- No cubre upload de archivos binarios. Mejora futura.
