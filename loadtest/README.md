# Load Testing — Delta Consult COSO II

Tests de carga con [k6](https://k6.io/) — Grafana labs.

## Install k6

```bash
# Windows (chocolatey)
choco install k6

# macOS (brew)
brew install k6

# Linux (apt)
sudo gpg -k && sudo gpg --no-default-keyring --keyring /usr/share/keyrings/k6-archive-keyring.gpg --keyserver hkp://keyserver.ubuntu.com:80 --recv-keys C5AD17C747E3415A3642D57D77C6C491D6AC1D69
echo "deb [signed-by=/usr/share/keyrings/k6-archive-keyring.gpg] https://dl.k6.io/deb stable main" | sudo tee /etc/apt/sources.list.d/k6.list
sudo apt update && sudo apt install k6

# Docker (sin install local)
docker run --rm -i grafana/k6 run - < k6-baseline.js
```

## Pre-requisitos

Stack corriendo + seed con admin user.

## Scripts

### `k6-baseline.js` — carga típica
- Escenario: 100 VUs sostenido durante 3min (ramp-up 1min, ramp-down 1min)
- Simula usuario logueado navegando dashboard + listados
- **Thresholds bloqueantes**: p95 <500ms, error rate <1%, login >99%
- Uso: validar release antes de prod

```bash
k6 run k6-baseline.js
```

### `k6-stress.js` — stress test
- Escenario: ramp-up agresivo hasta 600 VUs
- Sin thresholds — busca punto de quiebre
- Uso: capacity planning, encontrar bottleneck

```bash
k6 run k6-stress.js
```

## Variables de entorno

```bash
k6 run -e API_URL=https://api.prod.deltaconsult.bo/api/v1 \
       -e ADMIN_EMAIL=loadtest@deltaconsult.bo \
       -e ADMIN_PASSWORD=secret \
       k6-baseline.js
```

⚠ **NUNCA correr stress tests contra prod sin coordinación previa.** Crear usuario `loadtest@` dedicado, NO usar credenciales reales.

## Métricas custom

- `login_success_rate` — debe ser >99%
- `dashboard_latency_ms` — Trend específico del flujo de dashboard
- `logins_total` — counter para detectar excessive re-login

## Interpretación de resultados

| Métrica | Bueno | Aceptable | Mal |
|---------|-------|-----------|-----|
| p95 latency | <300ms | <500ms | >500ms |
| p99 latency | <800ms | <1.5s | >1.5s |
| Error rate | 0% | <1% | >1% |
| Throughput @ 100 VUs | >100 req/s | >50 req/s | <50 req/s |

Si baseline falla thresholds:
1. Revisar Prometheus `/metrics` durante el test (`docker stats` también)
2. Si CPU >80% → escalar verticalmente o agregar instancia backend (Socket.IO Redis adapter ya ready)
3. Si DB connections agotadas → revisar pool Prisma + queries N+1
4. Si memoria backend sube monotónica → memory leak

## Cadencia recomendada

- Pre-release mayor: baseline + stress
- Mensual: baseline contra prod (off-hours)
- Tras cambios performance-sensitive: comparar contra baseline anterior

## CI integration

GitHub Actions:
```yaml
- name: Load test smoke
  run: docker run --rm -i --network=host grafana/k6 run - < loadtest/k6-baseline.js
  env:
    K6_VUS: 20
    K6_DURATION: 30s
```
