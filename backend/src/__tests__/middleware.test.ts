import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { authenticate, optionalAuth } from '../middleware/auth.middleware.js';
import { requireRole, requireOwnerOrRole } from '../middleware/rbac.middleware.js';
import { AppError } from '../shared/errors/appError.js';

// Use the same secret as vitest.config.ts env
const JWT_SECRET = 'test_secret_at_least_16_chars';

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

function signToken(payload: { userId: string; role: string; sessionId: string }): string {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: '15m' });
}

// ── authenticate middleware ─────────────────────────────────────────

describe('authenticate', () => {
  it('should attach user payload when valid token is provided', () => {
    const token = signToken({ userId: 'u1', role: 'ADMIN', sessionId: 's1' });
    const req = createMockReq({
      headers: { authorization: `Bearer ${token}` },
    });
    const next = vi.fn();

    authenticate(req, createMockRes(), next);

    expect(next).toHaveBeenCalledWith();
    expect(req.user).toBeDefined();
    expect(req.user?.userId).toBe('u1');
    expect(req.user?.role).toBe('ADMIN');
    expect(req.user?.sessionId).toBe('s1');
  });

  it('should call next with unauthorized error when no Authorization header', () => {
    const req = createMockReq();
    const next = vi.fn();

    authenticate(req, createMockRes(), next);

    expect(next).toHaveBeenCalledWith(expect.any(AppError));
    const error = next.mock.calls[0][0] as AppError;
    expect(error.statusCode).toBe(401);
    expect(error.message).toBe('Token de acceso requerido');
  });

  it('should call next with unauthorized error when Authorization header is not Bearer', () => {
    const req = createMockReq({
      headers: { authorization: 'Basic abc123' },
    });
    const next = vi.fn();

    authenticate(req, createMockRes(), next);

    expect(next).toHaveBeenCalledWith(expect.any(AppError));
    const error = next.mock.calls[0][0] as AppError;
    expect(error.statusCode).toBe(401);
    expect(error.message).toBe('Token de acceso requerido');
  });

  it('should call next with unauthorized error when token is invalid', () => {
    const req = createMockReq({
      headers: { authorization: 'Bearer invalid.token.here' },
    });
    const next = vi.fn();

    authenticate(req, createMockRes(), next);

    expect(next).toHaveBeenCalledWith(expect.any(AppError));
    const error = next.mock.calls[0][0] as AppError;
    expect(error.statusCode).toBe(401);
    expect(error.message).toBe('Token inválido o expirado');
  });

  it('should call next with unauthorized error when token is expired', () => {
    const token = jwt.sign(
      { userId: 'u1', role: 'ADMIN', sessionId: 's1' },
      JWT_SECRET,
      { expiresIn: '0s' },
    );
    const req = createMockReq({
      headers: { authorization: `Bearer ${token}` },
    });
    const next = vi.fn();

    // Small delay to ensure token is expired
    authenticate(req, createMockRes(), next);

    expect(next).toHaveBeenCalledWith(expect.any(AppError));
    const error = next.mock.calls[0][0] as AppError;
    expect(error.statusCode).toBe(401);
  });
});

// ── optionalAuth middleware ─────────────────────────────────────────

describe('optionalAuth', () => {
  it('should attach user when valid token is provided', () => {
    const token = signToken({ userId: 'u2', role: 'AUDITOR', sessionId: 's2' });
    const req = createMockReq({
      headers: { authorization: `Bearer ${token}` },
    });
    const next = vi.fn();

    optionalAuth(req, createMockRes(), next);

    expect(next).toHaveBeenCalledWith();
    expect(req.user?.userId).toBe('u2');
  });

  it('should continue without user when no token is provided', () => {
    const req = createMockReq();
    const next = vi.fn();

    optionalAuth(req, createMockRes(), next);

    expect(next).toHaveBeenCalledWith();
    expect(req.user).toBeUndefined();
  });

  it('should continue without user when token is invalid', () => {
    const req = createMockReq({
      headers: { authorization: 'Bearer bad.token' },
    });
    const next = vi.fn();

    optionalAuth(req, createMockRes(), next);

    expect(next).toHaveBeenCalledWith();
    expect(req.user).toBeUndefined();
  });
});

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
