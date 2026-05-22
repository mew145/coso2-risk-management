# Security Findings Log

> Registro de findings de scans (ZAP, pnpm audit, code review) con su estado.
> Documenta aceptados con justificación + tracking de fixes pendientes.

Última actualización: 2026-05-21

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
