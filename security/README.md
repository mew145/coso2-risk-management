# Security Testing — Delta Consult COSO II

Scans automáticos de seguridad. Complementa code review humano y dep audits.

## Herramientas integradas

| Tool | Capa | Frecuencia recomendada |
|------|------|------------------------|
| OWASP ZAP baseline | DAST runtime (passive) | Cada release |
| OWASP ZAP full | DAST runtime (active) | Pre-release mayor |
| TruffleHog | Static secrets scan | Cada PR (CI) ✅ |
| pnpm audit | Dep vulnerabilities | Cada PR (CI) ✅ |
| dependency-review-action | Dep diff vs main | Cada PR (CI) ✅ |

TruffleHog + pnpm audit + dependency-review YA configurados en `.github/workflows/ci.yml`. Esta carpeta agrega ZAP.

## OWASP ZAP

### Quick start

```bash
# Levantar stack
docker compose up -d

# Baseline (pasivo, ~5min)
./security/zap-scan.sh

# Full active (~30-60min, NO en prod)
./security/zap-scan.sh full
```

### Scans con autenticación

```bash
# Obtener token de admin
TOKEN=$(curl -s -X POST http://localhost:3000/api/v1/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@deltaconsult.bo","password":"Admin@Delta2024!"}' \
  | jq -r .data.accessToken)

ZAP_AUTH_TOKEN="$TOKEN" ./security/zap-scan.sh
```

### Output

Reports en `security/reports/zap-*.html` + JSON. Abrir HTML en browser para navegación visual de findings.

## Política de findings

| Severidad | SLA fix | Bloquea release |
|-----------|---------|-----------------|
| Critical | 24h | ✅ Sí |
| High | 7 días | ✅ Sí |
| Medium | 30 días | ⚠ Tracking |
| Low | 90 días | ❌ No |
| Informational | Best-effort | ❌ No |

### Findings aceptados con justificación

Documentar en `docs/SECURITY_FINDINGS.md` con:
- ID del finding (CWE / OWASP ID)
- Justificación de aceptación (riesgo residual, mitigación compensatoria)
- Owner + fecha revisión
- Fecha de re-evaluación

## OWASP Top 10 coverage actual

| OWASP A0X (2021) | Estado | Mitigación |
|------------------|--------|------------|
| A01 Broken Access Control | ✅ | RBAC + tenancy checks (Fase 8.5) |
| A02 Cryptographic Failures | ✅ | bcrypt cost 12 + JWT + HTTPS |
| A03 Injection | ✅ | Prisma ORM (SQL-injection safe) + Zod input validation |
| A04 Insecure Design | ⚠ | Threat modeling pendiente |
| A05 Security Misconfig | ✅ | Helmet headers + CSP prod + rate limiting |
| A06 Vulnerable Components | ✅ | pnpm audit en CI |
| A07 Auth Failures | ✅ | Lockout + 2FA + timing-safe + sesiones revocables |
| A08 Software/Data Integrity | ⚠ | SHA-256 en backups; SBOM pendiente |
| A09 Logging/Monitoring | ✅ | AuditLog + Pino estructurado + Sentry |
| A10 SSRF | ⚠ | No hay fetch de URLs externas en código; verificar al agregar |

## CI integration (pendiente)

`.github/workflows/security-scan.yml` recomendado:
```yaml
on:
  schedule:
    - cron: '0 3 * * 1'  # lunes 3am
  workflow_dispatch:

jobs:
  zap-baseline:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: docker compose up -d --wait
      - run: ./security/zap-scan.sh
      - uses: actions/upload-artifact@v4
        with: { name: zap-report, path: security/reports/ }
```
