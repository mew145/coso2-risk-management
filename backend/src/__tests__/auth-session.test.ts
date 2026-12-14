import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { AppError } from '../shared/errors/appError.js';

vi.mock('../config/prisma.js', () => ({
  prisma: { session: { findUnique: vi.fn() } },
}));

// Redis fake en memoria para ejercitar la cache de sesión sin servidor real.
const h = vi.hoisted(() => ({
  store: new Map<string, string>(),
  sets: new Map<string, Set<string>>(),
  down: false,
}));

vi.mock('../config/redis.js', () => {
  const fail = () => {
    if (h.down) throw new Error('down');
  };
  const client = {
    get: async (k: string) => {
      fail();
      return h.store.get(k) ?? null;
    },
    set: async (k: string, v: string) => {
      fail();
      h.store.set(k, v);
      return 'OK';
    },
    smembers: async (k: string) => {
      fail();
      return [...(h.sets.get(k) ?? [])];
    },
    // Emula SET_SCRIPT: respeta tombstone de usuario y NX.
    eval: async (_s: string, _n: number, kValid: string, kIndex: string, kUserRev: string, json: string, _ttl: number, sid: string) => {
      fail();
      if (h.store.has(kUserRev) || h.store.has(kValid)) return 0;
      h.store.set(kValid, json);
      if (!h.sets.has(kIndex)) h.sets.set(kIndex, new Set());
      h.sets.get(kIndex)!.add(sid);
      return 1;
    },
    multi: () => {
      const ops: Array<() => void> = [];
      const tx = {
        set: (k: string, v: string) => {
          ops.push(() => h.store.set(k, v));
          return tx;
        },
        del: (k: string) => {
          ops.push(() => {
            h.store.delete(k);
            h.sets.delete(k);
          });
          return tx;
        },
        exec: async () => {
          fail();
          ops.forEach((o) => o());
          return [];
        },
      };
      return tx;
    },
  };
  return { getRedisClient: () => client };
});

import { prisma } from '../config/prisma.js';
import {
  authenticate,
  optionalAuth,
  verifyAccessToken,
  SESSION_REVOKED_MESSAGE,
} from '../middleware/auth.middleware.js';
import {
  __resetSessionCacheForTests,
  invalidateSessionCache,
  invalidateUserSessionsCache,
} from '../shared/utils/session-cache.js';

const JWT_SECRET = 'test_secret_at_least_16_chars';
const SID = '11111111-1111-4111-8111-111111111111';
const SID2 = '22222222-2222-4222-8222-222222222222';
const findUnique = () => vi.mocked(prisma.session.findUnique);

function signToken(payload: { userId: string; role: string; sessionId: string }, expiresIn: string | number = '15m'): string {
  return jwt.sign(payload, JWT_SECRET, { expiresIn } as jwt.SignOptions);
}

function req(token?: string, raw?: string): Request {
  const authorization = raw ?? (token ? `Bearer ${token}` : undefined);
  return { headers: authorization ? { authorization } : {}, params: {} } as unknown as Request;
}

const res = {} as Response;

function sessionRow(over: { userId?: string; role?: string; isActive?: boolean; deletedAt?: Date | null; expiresAt?: Date } = {}) {
  return {
    userId: over.userId ?? 'u1',
    expiresAt: over.expiresAt ?? new Date(Date.now() + 60_000),
    user: { role: over.role ?? 'ADMIN', isActive: over.isActive ?? true, deletedAt: over.deletedAt ?? null },
  } as never;
}

function errOf(next: ReturnType<typeof vi.fn>): AppError {
  return next.mock.calls[0][0] as AppError;
}

const ADMIN_TOKEN = () => signToken({ userId: 'u1', role: 'ADMIN', sessionId: SID });

beforeEach(() => {
  h.store.clear();
  h.sets.clear();
  h.down = false;
  __resetSessionCacheForTests();
  vi.clearAllMocks();
});

describe('authenticate', () => {
  it('valid token + sesión activa → next() con req.user', async () => {
    findUnique().mockResolvedValue(sessionRow());
    const r = req(ADMIN_TOKEN());
    const next = vi.fn();
    await authenticate(r, res, next);
    expect(next).toHaveBeenCalledWith();
    expect(r.user).toEqual({ userId: 'u1', role: 'ADMIN', sessionId: SID });
  });

  it('sin Authorization → 401 "Token de acceso requerido"', async () => {
    const next = vi.fn();
    await authenticate(req(), res, next);
    expect(errOf(next).statusCode).toBe(401);
    expect(errOf(next).message).toBe('Token de acceso requerido');
  });

  it('Authorization no Bearer → 401', async () => {
    const next = vi.fn();
    await authenticate(req(undefined, 'Basic abc123'), res, next);
    expect(errOf(next).statusCode).toBe(401);
    expect(errOf(next).message).toBe('Token de acceso requerido');
  });

  it('token inválido → 401 sin tocar DB', async () => {
    const next = vi.fn();
    await authenticate(req('invalid.token.here'), res, next);
    expect(errOf(next).statusCode).toBe(401);
    expect(errOf(next).message).toBe('Token inválido o expirado');
    expect(findUnique()).not.toHaveBeenCalled();
  });

  it('token expirado → 401', async () => {
    const next = vi.fn();
    await authenticate(req(signToken({ userId: 'u1', role: 'ADMIN', sessionId: SID }, '0s')), res, next);
    expect(errOf(next).statusCode).toBe(401);
  });

  it('sesión revocada (no existe) → 401', async () => {
    findUnique().mockResolvedValue(null);
    const next = vi.fn();
    await authenticate(req(ADMIN_TOKEN()), res, next);
    expect(errOf(next).statusCode).toBe(401);
    expect(errOf(next).message).toBe(SESSION_REVOKED_MESSAGE);
  });

  it('sesión expirada en DB → 401', async () => {
    findUnique().mockResolvedValue(sessionRow({ expiresAt: new Date(Date.now() - 1000) }));
    const next = vi.fn();
    await authenticate(req(ADMIN_TOKEN()), res, next);
    expect(errOf(next).statusCode).toBe(401);
  });

  it('sesión de otro usuario → 401', async () => {
    findUnique().mockResolvedValue(sessionRow({ userId: 'otro' }));
    const next = vi.fn();
    await authenticate(req(ADMIN_TOKEN()), res, next);
    expect(errOf(next).statusCode).toBe(401);
  });

  it('usuario inactivo → 401', async () => {
    findUnique().mockResolvedValue(sessionRow({ isActive: false }));
    const next = vi.fn();
    await authenticate(req(ADMIN_TOKEN()), res, next);
    expect(errOf(next).statusCode).toBe(401);
    expect(errOf(next).message).toBe(SESSION_REVOKED_MESSAGE);
  });

  it('usuario eliminado (soft delete) → 401', async () => {
    findUnique().mockResolvedValue(sessionRow({ deletedAt: new Date() }));
    const next = vi.fn();
    await authenticate(req(ADMIN_TOKEN()), res, next);
    expect(errOf(next).statusCode).toBe(401);
  });

  it('rol cambiado (JWT ADMIN, DB AUDITOR) → 401', async () => {
    findUnique().mockResolvedValue(sessionRow({ role: 'AUDITOR' }));
    const next = vi.fn();
    await authenticate(req(ADMIN_TOKEN()), res, next);
    expect(errOf(next).statusCode).toBe(401);
    expect(errOf(next).message).toBe(SESSION_REVOKED_MESSAGE);
  });

  it('sessionId no-UUID → 401 sin tocar DB', async () => {
    const next = vi.fn();
    await authenticate(req(signToken({ userId: 'u1', role: 'ADMIN', sessionId: 's1' })), res, next);
    expect(errOf(next).statusCode).toBe(401);
    expect(findUnique()).not.toHaveBeenCalled();
  });

  it('DB caída → 503 (fail-closed, nunca 500 ni next())', async () => {
    findUnique().mockRejectedValue(new Error('ECONNREFUSED'));
    const next = vi.fn();
    await authenticate(req(ADMIN_TOKEN()), res, next);
    expect(errOf(next).statusCode).toBe(503);
  });

  it('cache hit evita DB', async () => {
    findUnique().mockResolvedValue(sessionRow());
    const n1 = vi.fn();
    const n2 = vi.fn();
    await authenticate(req(ADMIN_TOKEN()), res, n1);
    await authenticate(req(ADMIN_TOKEN()), res, n2);
    expect(n1).toHaveBeenCalledWith();
    expect(n2).toHaveBeenCalledWith();
    expect(findUnique()).toHaveBeenCalledTimes(1);
  });

  it('cache con rol distinto al del JWT → re-verifica en DB', async () => {
    findUnique().mockResolvedValue(sessionRow());
    await authenticate(req(ADMIN_TOKEN()), res, vi.fn());
    const next = vi.fn();
    await authenticate(req(signToken({ userId: 'u1', role: 'GERENTE', sessionId: SID })), res, next);
    expect(findUnique()).toHaveBeenCalledTimes(2);
    expect(errOf(next).statusCode).toBe(401);
  });

  it('invalidateSessionCache → siguiente request va a DB y ve la revocación', async () => {
    findUnique().mockResolvedValueOnce(sessionRow()).mockResolvedValueOnce(null);
    await authenticate(req(ADMIN_TOKEN()), res, vi.fn());
    await invalidateSessionCache(SID);
    const next = vi.fn();
    await authenticate(req(ADMIN_TOKEN()), res, next);
    expect(errOf(next).statusCode).toBe(401);
  });

  it('tombstone: tras invalidar, una sesión aún válida no se re-cachea (cada request va a DB)', async () => {
    findUnique().mockResolvedValue(sessionRow());
    await invalidateSessionCache(SID);
    await authenticate(req(ADMIN_TOKEN()), res, vi.fn());
    await authenticate(req(ADMIN_TOKEN()), res, vi.fn());
    expect(findUnique()).toHaveBeenCalledTimes(2);
  });

  it('invalidateUserSessionsCache invalida todas las sesiones del usuario', async () => {
    findUnique().mockResolvedValue(sessionRow());
    const t1 = ADMIN_TOKEN();
    const t2 = signToken({ userId: 'u1', role: 'ADMIN', sessionId: SID2 });
    await authenticate(req(t1), res, vi.fn());
    await authenticate(req(t2), res, vi.fn());
    expect(findUnique()).toHaveBeenCalledTimes(2);

    await invalidateUserSessionsCache('u1');
    findUnique().mockResolvedValue(sessionRow({ isActive: false }));
    const n1 = vi.fn();
    const n2 = vi.fn();
    await authenticate(req(t1), res, n1);
    await authenticate(req(t2), res, n2);
    expect(errOf(n1).statusCode).toBe(401);
    expect(errOf(n2).statusCode).toBe(401);
  });

  it('Redis caído → fallback a cache en memoria (segunda llamada sin DB)', async () => {
    h.down = true;
    findUnique().mockResolvedValue(sessionRow());
    const n1 = vi.fn();
    const n2 = vi.fn();
    await authenticate(req(ADMIN_TOKEN()), res, n1);
    await authenticate(req(ADMIN_TOKEN()), res, n2);
    expect(n1).toHaveBeenCalledWith();
    expect(n2).toHaveBeenCalledWith();
    expect(findUnique()).toHaveBeenCalledTimes(1);
  });

  it('Redis caído → invalidateUserSessionsCache limpia la cache en memoria', async () => {
    h.down = true;
    findUnique().mockResolvedValue(sessionRow());
    await authenticate(req(ADMIN_TOKEN()), res, vi.fn());
    await invalidateUserSessionsCache('u1');
    findUnique().mockResolvedValue(null);
    const next = vi.fn();
    await authenticate(req(ADMIN_TOKEN()), res, next);
    expect(errOf(next).statusCode).toBe(401);
  });
});

describe('verifyAccessToken (sockets)', () => {
  it('rechaza sesión revocada', async () => {
    findUnique().mockResolvedValue(null);
    await expect(verifyAccessToken(ADMIN_TOKEN())).rejects.toMatchObject({ statusCode: 401 });
  });

  it('rechaza token inválido', async () => {
    await expect(verifyAccessToken('x.y.z')).rejects.toMatchObject({ statusCode: 401 });
  });

  it('acepta sesión activa', async () => {
    findUnique().mockResolvedValue(sessionRow());
    await expect(verifyAccessToken(ADMIN_TOKEN())).resolves.toMatchObject({ userId: 'u1', sessionId: SID });
  });
});

describe('optionalAuth', () => {
  it('adjunta user con sesión activa', async () => {
    findUnique().mockResolvedValue(sessionRow());
    const r = req(ADMIN_TOKEN());
    const next = vi.fn();
    await optionalAuth(r, res, next);
    expect(next).toHaveBeenCalledWith();
    expect(r.user?.userId).toBe('u1');
  });

  it('sesión revocada → continúa sin user', async () => {
    findUnique().mockResolvedValue(null);
    const r = req(ADMIN_TOKEN());
    const next = vi.fn();
    await optionalAuth(r, res, next);
    expect(next).toHaveBeenCalledWith();
    expect(r.user).toBeUndefined();
  });

  it('sin token → continúa sin user', async () => {
    const r = req();
    const next = vi.fn();
    await optionalAuth(r, res, next);
    expect(next).toHaveBeenCalledWith();
    expect(r.user).toBeUndefined();
  });

  it('token inválido → continúa sin user', async () => {
    const r = req('bad.token');
    const next = vi.fn();
    await optionalAuth(r, res, next);
    expect(next).toHaveBeenCalledWith();
    expect(r.user).toBeUndefined();
  });
});
