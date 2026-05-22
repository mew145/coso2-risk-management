import { describe, expect, it, vi } from 'vitest';
import request from 'supertest';

// Mock prisma before importing app so the health route's DB ping is controlled
vi.mock('../config/prisma.js', () => ({
  prisma: {
    $executeRaw: vi.fn().mockResolvedValue(1),
  },
}));

import { app } from '../app.js';

describe('GET /api/v1/health', () => {
  it('retorna status 200 cuando la BD responde', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
  });

  it('retorna el formato ApiResponse estándar con db:ok', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.body).toMatchObject({
      success: true,
      data: { status: 'ok', db: 'ok' },
      message: expect.any(String),
      errors: [],
    });
  });

  it('retorna content-type application/json', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.headers['content-type']).toMatch(/application\/json/);
  });

  it('retorna status 503 cuando la BD falla', async () => {
    const { prisma } = await import('../config/prisma.js');
    vi.mocked(prisma.$executeRaw).mockRejectedValueOnce(new Error('connection refused'));

    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(503);
    expect(res.body).toMatchObject({
      success: false,
      data: { status: 'degraded', db: 'error' },
    });
  });
});
