// Stress test — pushea sistema hasta encontrar punto de quiebre.
//
// Uso:
//   k6 run k6-stress.js
//
// Output esperado:
//   - identifica RPS al cual p95 sube >1s o error rate >5%
//   - útil antes de capacity planning

import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE_URL = __ENV.API_URL || 'http://localhost:3000/api/v1';
const ADMIN_EMAIL = __ENV.ADMIN_EMAIL || 'admin@deltaconsult.bo';
const ADMIN_PASSWORD = __ENV.ADMIN_PASSWORD || 'Admin@Delta2024!';

export const options = {
  scenarios: {
    stress: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '30s', target: 50 },
        { duration: '1m',  target: 100 },
        { duration: '1m',  target: 200 },
        { duration: '1m',  target: 400 },
        { duration: '1m',  target: 600 },
        { duration: '30s', target: 0 },
      ],
      gracefulRampDown: '30s',
    },
  },
  // Sin thresholds estrictos — buscamos punto de quiebre
};

const tokenCache = {};
function login() {
  const vu = __VU;
  if (tokenCache[vu]) return tokenCache[vu];
  const res = http.post(`${BASE_URL}/auth/login`, JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
    { headers: { 'Content-Type': 'application/json' } });
  if (res.status !== 200) return null;
  const token = res.json('data.accessToken');
  tokenCache[vu] = token;
  return token;
}

export default function () {
  const token = login();
  if (!token) { sleep(1); return; }

  const headers = { Authorization: `Bearer ${token}` };
  http.get(`${BASE_URL}/users/me`, { headers });
  http.get(`${BASE_URL}/projects?limit=25`, { headers });

  sleep(0.5);
}
