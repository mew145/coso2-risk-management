# Security Findings Log

> Registro de findings de scans (ZAP, pnpm audit, code review) con su estado.
> Documenta aceptados con justificación + tracking de fixes pendientes.

Última actualización: 2026-11-11

## Estructura

```
| Finding ID | Severidad | Source | Estado | Owner | Fix ETA / Justificación |
```

Estados: `OPEN`, `IN_PROGRESS`, `FIXED`, `ACCEPTED`, `FALSE_POSITIVE`.

---

## Findings activos

_Sin findings activos al momento de creación de este registro._

Tras correr primer ZAP scan (`./security/zap-scan.sh`), poblar tabla.

---

## Findings cerrados (histórico)

### Infraestructura (hardening 2026-11)

| Finding | Estado | Fix en |
|---------|--------|--------|
| Producción corría `pnpm dev` (tsx watch, devDeps, fuentes) con NODE_ENV=production | FIXED | `backend/Dockerfile` multi-stage target `prod` (`node dist/index.js`, `USER node`) + servicio `migrate` |
| `backend/.env` copiado dentro de la imagen | FIXED | `.dockerignore` excluye `.env*` (salvo `.env.example`); compose usa `env_file` |
| Prod heredaba env de dev (FRONTEND_URL localhost, CI=true, polling) y puertos publicados | FIXED | `docker-compose.prod.yml` con `environment: !override`, `ports: !reset []` |
| `pnpm@latest` no reproducible | FIXED | `packageManager: pnpm@10.34.9` + Dockerfiles + CI (`pnpm/action-setup`) |
| Secretos débiles aceptados en producción | FIXED | `env.ts` superRefine: JWT ≥ 32 y distintos, FRONTEND_URL https, BACKUP_PUBLIC_KEY, password Redis |
| Contraseñas del seed hardcodeadas e impresas en logs | FIXED | `SEED_ADMIN_PASSWORD` (obligatoria en prod, ≥ 12), demo users solo fuera de prod, logs solo emails |
| Emails de destinatarios en logs (PII) | FIXED | `email.ts` `maskEmail` (`j***@dominio.bo`), también en errores SMTP |
| Jobs duplicados/saltados con varias réplicas o reinicios | FIXED | `scheduler.ts`: lock Redis + lastRun persistente + catch-up |
| TruffleHog `@main` (supply chain) | FIXED | Fijado a tag `v3.99.8` |
| nginx prod sin proxy de API/WebSocket | FIXED | `frontend/nginx.conf` `/api/`, `/socket.io/` (Upgrade), `/uploads/avatars/` |

**Pendientes (fuera del alcance infra):**
- `app.ts` no define `app.set('trust proxy', 1)`: detrás de nginx el rate limiting verá la IP del proxy.
- `storage.ts` resuelve `UPLOADS_DIR` a `/uploads` (no `/app/uploads`); compose monta el volumen en ambos paths como mitigación.
- Lint (biome) no es bloqueante en CI: ~370 errores preexistentes en frontend; `backend/biome.json` usa la clave obsoleta `files.ignore`.

### Fase 8 — fixes preventivos

| Finding | Estado | Fix en |
|---------|--------|--------|
| Body parser sin limit (payload bomb) | FIXED | Fase 8.2 — `express.json({ limit: '1mb' })` |
| IDOR en GET /:id (projects/risks/kris/instances) | FIXED | Fase 8.5 — `assertProjectAccess` helper |
| Rate limiting genérico en login | FIXED | Fase 8.6 — `loginRateLimiter` 5/min |
| Email enumeration (timing) | FIXED | Fase 10.5 — bcrypt dummy hash |
| Reset token race condition | FIXED | Fase 10.1 — transaction + updateMany filter |
| Sessions no invalidadas al cambiar password | FIXED | Fase 10.2 — `session.deleteMany` post-change |
| Strings DTO sin max (DoS) | FIXED | Fase 8.4 — `.max(N)` en todos DTOs |

---

## Templates

### Reportar nuevo finding

```markdown
### ZAP-XXXX — [Título corto]
- **Severidad**: Critical | High | Medium | Low | Informational
- **Source**: OWASP ZAP baseline / pnpm audit / manual
- **OWASP ID**: A01:2021 / CWE-XXX
- **Descripción**: ...
- **Reproducción**: ...
- **Impacto**: ...
- **Estado**: OPEN
- **Owner**: @persona
- **SLA**: YYYY-MM-DD
```

### Aceptar finding (riesgo residual)

```markdown
### ZAP-XXXX — [Título]
- **Severidad**: Medium
- **Estado**: ACCEPTED
- **Justificación**:
  - Mitigación compensatoria: ... (ej. WAF en cloudflare)
  - Probabilidad de explotación: baja porque ...
  - Impacto si explotado: limitado a ...
- **Re-evaluar en**: YYYY-MM-DD (anual mínimo)
- **Aprobado por**: @security_owner, fecha YYYY-MM-DD
```
