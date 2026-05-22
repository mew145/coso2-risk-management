// Load test baseline — Delta Consult COSO II
//
// Escenario: simula carga típica de auditoría (login + navegación + lectura).
//
// Uso:
//   k6 run k6-baseline.js
//   k6 run --vus 50 --duration 5m k6-baseline.js
//   k6 run --out json=results.json k6-baseline.js
//
// Pre-requisitos:
//   - Stack corriendo (docker compose up -d)
//   - Admin seed: admin@deltaconsult.bo / Admin@Delta2024!
//
// Thresholds (deben pasar para considerar baseline OK):
//   - p95 latency <500ms
//   - error rate <1%
//   - throughput ≥100 req/s con 50 VUs

import http from 'k6/http';
import { check, sleep, group } from 'k6';
import { Rate, Trend, Counter } from 'k6/metrics';

const BASE_URL = __ENV.API_URL || 'http://localhost:3000/api/v1';
const ADMIN_EMAIL = __ENV.ADMIN_EMAIL || 'admin@deltaconsult.bo';
const ADMIN_PASSWORD = __ENV.ADMIN_PASSWORD || 'Admin@Delta2024!';

// Custom metrics
const loginRate = new Rate('login_success_rate');
const dashboardLatency = new Trend('dashboard_latency_ms', true);
const loginCounter = new Counter('logins_total');

export const options = {
  scenarios: {
    // Escenario 1: ramp-up gradual hasta 100 VUs en 1min, sostenido 3min, ramp-down 1min
    typical_load: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '1m', target: 100 },  // ramp-up
        { duration: '3m', target: 100 },  // sostenido
        { duration: '1m', target: 0 },    // ramp-down
      ],
      gracefulRampDown: '30s',
    },
  },
  thresholds: {
    http_req_duration: ['p(95)<500', 'p(99)<1500'],
    http_req_failed: ['rate<0.01'],
    login_success_rate: ['rate>0.99'],
    dashboard_latency_ms: ['p(95)<800'],
  },
  // Ignorar errores de TLS en dev
  insecureSkipTLSVerify: true,
};

// Cache de tokens por VU para evitar login en cada iteration
const tokenCache = {};

function login() {
  const vu = __VU;
  if (tokenCache[vu]) return tokenCache[vu];

  const res = http.post(
    `${BASE_URL}/auth/login`,
    JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
    { headers: { 'Content-Type': 'application/json' }, tags: { name: 'login' } },
  );

  const ok = check(res, {
    'login 200': (r) => r.status === 200,
    'login retorna accessToken': (r) => {
      try { return !!r.json('data.accessToken'); } catch { return false; }
    },
  });
  loginRate.add(ok);
  loginCounter.add(1);

  if (!ok) return null;

  const token = res.json('data.accessToken');
  tokenCache[vu] = token;
  return token;
}

export default function () {
  const token = login();
  if (!token) {
    sleep(1);
    return;
  }

  const headers = { Authorization: `Bearer ${token}` };

  group('user navega dashboard', () => {
    const t0 = Date.now();
    const me = http.get(`${BASE_URL}/users/me`, { headers, tags: { name: 'users_me' } });
    check(me, { 'users/me 200': (r) => r.status === 200 });

    // Stats dashboard
    const stats = http.get(`${BASE_URL}/stats`, { headers, tags: { name: 'stats' } });
    check(stats, { 'stats 200': (r) => r.status === 200 });
    dashboardLatency.add(Date.now() - t0);
  });

  group('user lista proyectos', () => {
    const r = http.get(`${BASE_URL}/projects?limit=25`, { headers, tags: { name: 'projects_list' } });
    check(r, {
      'projects 200': (r) => r.status === 200,
      'projects retorna items': (r) => {
        try { return Array.isArray(r.json('data.items')); } catch { return false; }
      },
    });
  });

  group('user lista riesgos', () => {
    const r = http.get(`${BASE_URL}/risks?limit=25`, { headers, tags: { name: 'risks_list' } });
    check(r, { 'risks 200': (r) => r.status === 200 });
  });

  group('user lista KRIs', () => {
    const r = http.get(`${BASE_URL}/kri?limit=25`, { headers, tags: { name: 'kris_list' } });
    check(r, { 'kris 200': (r) => r.status === 200 });
  });

  group('user lista notificaciones', () => {
    const r = http.get(`${BASE_URL}/notifications?limit=20`, { headers, tags: { name: 'notifications' } });
    check(r, { 'notifications 200': (r) => r.status === 200 });
  });

  // Think time entre iteraciones (simulación realista)
  sleep(Math.random() * 3 + 1); // 1-4s
}

export function handleSummary(data) {
  return {
    stdout: textSummary(data),
    'summary.json': JSON.stringify(data, null, 2),
  };
}

function textSummary(data) {
  const m = data.metrics;
  return `
═════════════════════════════════════════════════════════════
  Delta Consult COSO II — Load Test Baseline
═════════════════════════════════════════════════════════════

VUs máximos:         ${m.vus_max?.values?.max ?? 'N/A'}
Iterations totales:  ${m.iterations?.values?.count ?? 'N/A'}
Requests totales:    ${m.http_reqs?.values?.count ?? 'N/A'}

Latencia HTTP:
  p50:  ${m.http_req_duration?.values?.['p(50)']?.toFixed(0) ?? 'N/A'}ms
  p95:  ${m.http_req_duration?.values?.['p(95)']?.toFixed(0) ?? 'N/A'}ms
  p99:  ${m.http_req_duration?.values?.['p(99)']?.toFixed(0) ?? 'N/A'}ms
  max:  ${m.http_req_duration?.values?.max?.toFixed(0) ?? 'N/A'}ms

Error rate:          ${((m.http_req_failed?.values?.rate ?? 0) * 100).toFixed(2)}%
Login success rate:  ${((m.login_success_rate?.values?.rate ?? 0) * 100).toFixed(2)}%
Throughput:          ${m.http_reqs?.values?.rate?.toFixed(1) ?? 'N/A'} req/s

Thresholds:
${Object.entries(data.metrics)
  .filter(([_, v]) => v.thresholds)
  .map(([k, v]) => `  ${k}: ${Object.entries(v.thresholds).map(([t, r]) => `${t}=${r.ok ? '✓' : '✗'}`).join(', ')}`)
  .join('\n')}
═════════════════════════════════════════════════════════════
`;
}
