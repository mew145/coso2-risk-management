import { describe, expect, it, vi } from 'vitest';
import type { NextFunction, Request, Response } from 'express';
import { AppError, globalErrorHandler } from '../shared/errors/appError.js';
import { errorResponse } from '../shared/dto/response.dto.js';

describe('AppError', () => {
  it('crea un error con statusCode y code correctos', () => {
    const err = new AppError('algo falló', 422, 'UNPROCESSABLE');
    expect(err.message).toBe('algo falló');
    expect(err.statusCode).toBe(422);
    expect(err.code).toBe('UNPROCESSABLE');
    expect(err.name).toBe('AppError');
  });

  it('badRequest genera HTTP 400', () => {
    const err = AppError.badRequest('campo inválido');
    expect(err.statusCode).toBe(400);
    expect(err.code).toBe('BAD_REQUEST');
  });

  it('unauthorized genera HTTP 401', () => {
    const err = AppError.unauthorized();
    expect(err.statusCode).toBe(401);
    expect(err.code).toBe('UNAUTHORIZED');
  });

  it('forbidden genera HTTP 403', () => {
    const err = AppError.forbidden();
    expect(err.statusCode).toBe(403);
    expect(err.code).toBe('FORBIDDEN');
  });

  it('notFound genera HTTP 404', () => {
    const err = AppError.notFound();
    expect(err.statusCode).toBe(404);
    expect(err.code).toBe('NOT_FOUND');
  });

  it('conflict genera HTTP 409', () => {
    const err = AppError.conflict('ya existe');
    expect(err.statusCode).toBe(409);
    expect(err.code).toBe('CONFLICT');
  });

  it('es instancia de Error', () => {
    expect(AppError.badRequest('x')).toBeInstanceOf(Error);
  });
});

describe('globalErrorHandler', () => {
  const mockReq = {} as Request;
  const mockNext = vi.fn() as unknown as NextFunction;

  function mockRes() {
    const res = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn().mockReturnThis(),
    } as unknown as Response;
    return res;
  }

  it('responde con el statusCode del AppError', () => {
    const res = mockRes();
    globalErrorHandler(AppError.notFound('no existe'), mockReq, res, mockNext);
    expect(res.status).toHaveBeenCalledWith(404);
  });

  it('responde con formato ApiResponse cuando es AppError', () => {
    const res = mockRes();
    globalErrorHandler(AppError.forbidden(), mockReq, res, mockNext);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: false,
        data: null,
        errors: expect.arrayContaining([
          expect.objectContaining({ code: 'FORBIDDEN' }),
        ]),
      }),
    );
  });

  it('responde con 500 para errores genéricos', () => {
    const res = mockRes();
    globalErrorHandler(new Error('error inesperado'), mockReq, res, mockNext);
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ success: false, data: null }),
    );
  });
});

describe('errorResponse helper', () => {
  it('genera un ApiResponse con success false', () => {
    const r = errorResponse('fallo', [{ code: 'X', message: 'x' }]);
    expect(r.success).toBe(false);
    expect(r.data).toBeNull();
    expect(r.errors).toHaveLength(1);
  });
});
