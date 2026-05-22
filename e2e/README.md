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
docker compose up -d  # postgres + redis + backend + frontend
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
| `01-auth.spec.ts` | Login válido/inválido, email normalization, redirect protected, logout |
| `02-client-project-flow.spec.ts` | Crear cliente → crear proyecto vinculado (flujo gerencial) |
| `03-reports.spec.ts` | ReportesPage carga, selecciona proyecto, muestra cards |
| `04-rbac-idor.spec.ts` | RBAC API directo: 401 sin token, rate limit login, body limit |
| `05-smoke-pages.spec.ts` | 13 páginas principales cargan sin errores JS |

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
| `CI` | (auto) | activa retries=2 + `--forbid-only` |

## CI

GitHub Actions (`.github/workflows/e2e.yml`, pendiente):
```yaml
- uses: actions/checkout@v4
- run: docker compose up -d --wait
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
