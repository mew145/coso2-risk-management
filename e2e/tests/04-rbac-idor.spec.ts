import { test, expect, API_URL, ADMIN_EMAIL, ADMIN_PASSWORD } from './fixtures';

/**
 * Tests RBAC + IDOR (anti tenancy leak).
 * Llamadas directas al API en lugar de UI — más rápidas y precisas para auth.
 */
test.describe('RBAC y IDOR', () => {
  test('GET sin token → 401', async ({ request }) => {
    const r = await request.get(`${API_URL}/users/me`);
    expect(r.status()).toBe(401);
  });

  test('login con token expirado → 401', async ({ request }) => {
    const r = await request.get(`${API_URL}/users/me`, {
      headers: { Authorization: 'Bearer invalid.jwt.token' },
    });
    expect(r.status()).toBe(401);
  });

  test('login válido + /users/me retorna perfil', async ({ request }) => {
    const login = await request.post(`${API_URL}/auth/login`, {
      data: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD },
    });
    expect(login.ok()).toBe(true);
    const { data } = await login.json();
    const token = data.accessToken as string;

    const me = await request.get(`${API_URL}/users/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(me.ok()).toBe(true);
    const meData = await me.json();
    expect(meData.data.email).toBe(ADMIN_EMAIL);
  });

  test('rate limit login: 6 fallos en <1min → 429', async ({ request }) => {
    // Se salta cuando el backend corre con DISABLE_RATE_LIMIT=true (suite determinista).
    test.skip(process.env.DISABLE_RATE_LIMIT === 'true', 'Rate limit desactivado en este entorno');
    test.slow();
    const responses: number[] = [];
    for (let i = 0; i < 7; i++) {
      const r = await request.post(`${API_URL}/auth/login`, {
        data: { email: 'attack@x.bo', password: 'wrong' },
      });
      responses.push(r.status());
    }
    // Al menos el último debe ser 429
    expect(responses.some((s) => s === 429)).toBe(true);
  });

  test('body parser limit: payload >1MB → 413', async ({ request }) => {
    const huge = 'x'.repeat(2 * 1024 * 1024); // 2MB
    const r = await request.post(`${API_URL}/auth/login`, {
      data: { email: 'a@b.c', password: huge },
    });
    expect(r.status()).toBe(413);
  });

  test('health endpoint funciona sin auth', async ({ request }) => {
    const r = await request.get(`${API_URL}/health`);
    expect([200, 503]).toContain(r.status()); // 503 si DB caído
    const data = await r.json();
    expect(data.data).toHaveProperty('db');
  });
});
