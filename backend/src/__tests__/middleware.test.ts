import { describe, it, expect, vi } from 'vitest';
import type { Request, Response, NextFunction } from 'express';
import { requireRole, requireOwnerOrRole } from '../middleware/rbac.middleware.js';
import { AppError } from '../shared/errors/appError.js';

function createMockReq(overrides: Partial<Request> = {}): Request {
  return {
    headers: {},
    params: {},
    ...overrides,
  } as unknown as Request;
}

function createMockRes(): Response {
  return {} as Response;
}


// authenticate / optionalAuth: ver auth-session.test.ts (requieren mocks de prisma/redis).

// ── requireRole middleware ──────────────────────────────────────────

describe('requireRole', () => {
  it('should allow access when user has a permitted role', () => {
    const req = createMockReq();
    req.user = { userId: 'u1', role: 'ADMIN', sessionId: 's1' };
    const next = vi.fn();

    requireRole('ADMIN', 'GERENTE')(req, createMockRes(), next);

    expect(next).toHaveBeenCalledWith();
  });

  it('should deny access when user role is not in the permitted list', () => {
    const req = createMockReq();
    req.user = { userId: 'u1', role: 'CONSULTOR', sessionId: 's1' };
    const next = vi.fn();

    requireRole('ADMIN', 'GERENTE')(req, createMockRes(), next);

    expect(next).toHaveBeenCalledWith(expect.any(AppError));
    const error = next.mock.calls[0][0] as AppError;
    expect(error.statusCode).toBe(403);
  });

  it('should return unauthorized when no user is attached', () => {
    const req = createMockReq();
    const next = vi.fn();

    requireRole('ADMIN')(req, createMockRes(), next);

    expect(next).toHaveBeenCalledWith(expect.any(AppError));
    const error = next.mock.calls[0][0] as AppError;
    expect(error.statusCode).toBe(401);
  });
});

// ── requireOwnerOrRole middleware ───────────────────────────────────

describe('requireOwnerOrRole', () => {
  it('should allow access when user is the resource owner', () => {
    const req = createMockReq({ params: { userId: 'u1' } });
    req.user = { userId: 'u1', role: 'AUDITOR', sessionId: 's1' };
    const next = vi.fn();

    requireOwnerOrRole('userId', 'ADMIN')(req, createMockRes(), next);

    expect(next).toHaveBeenCalledWith();
  });

  it('should allow access when user has a permitted role even if not owner', () => {
    const req = createMockReq({ params: { userId: 'u2' } });
    req.user = { userId: 'u1', role: 'ADMIN', sessionId: 's1' };
    const next = vi.fn();

    requireOwnerOrRole('userId', 'ADMIN')(req, createMockRes(), next);

    expect(next).toHaveBeenCalledWith();
  });

  it('should deny access when user is neither owner nor has permitted role', () => {
    const req = createMockReq({ params: { userId: 'u2' } });
    req.user = { userId: 'u1', role: 'CONSULTOR', sessionId: 's1' };
    const next = vi.fn();

    requireOwnerOrRole('userId', 'ADMIN')(req, createMockRes(), next);

    expect(next).toHaveBeenCalledWith(expect.any(AppError));
    const error = next.mock.calls[0][0] as AppError;
    expect(error.statusCode).toBe(403);
  });

  it('should return unauthorized when no user is attached', () => {
    const req = createMockReq({ params: { userId: 'u1' } });
    const next = vi.fn();

    requireOwnerOrRole('userId', 'ADMIN')(req, createMockRes(), next);

    expect(next).toHaveBeenCalledWith(expect.any(AppError));
    const error = next.mock.calls[0][0] as AppError;
    expect(error.statusCode).toBe(401);
  });
});
