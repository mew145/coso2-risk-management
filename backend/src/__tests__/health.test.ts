import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { app } from '../app.js';

describe('GET /api/v1/health', () => {
  it('retorna status 200', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
  });

  it('retorna el formato ApiResponse estándar', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.body).toMatchObject({
      success: true,
      data: { status: 'ok' },
      message: expect.any(String),
      errors: [],
    });
  });

  it('retorna content-type application/json', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.headers['content-type']).toMatch(/application\/json/);
  });
});
