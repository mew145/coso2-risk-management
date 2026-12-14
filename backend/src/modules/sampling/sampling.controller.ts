import type { NextFunction, Request, Response } from 'express';
import type { JwtPayload } from '../../middleware/auth.middleware.js';
import { samplingService } from './sampling.service.js';
import { successResponse } from '../../shared/dto/response.dto.js';
import type {
  CreateSamplingInput,
  UpdateSamplingInput,
  SamplingQueryInput,
} from './sampling.dto.js';

function getUser(req: Request): JwtPayload {
  return req.user as unknown as JwtPayload;
}
function getIp(req: Request): string | undefined {
  return Array.isArray(req.ip) ? req.ip[0] : req.ip;
}

export class SamplingController {
  async list(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId, role } = getUser(req);
      const result = await samplingService.list(req.query as unknown as SamplingQueryInput, userId, role);
      res.json(successResponse(result, 'Procedimientos de muestreo listados correctamente'));
    } catch (err) {
      next(err);
    }
  }

  async listByInstance(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId, role } = getUser(req);
      const result = await samplingService.findByInstance(req.params.instanceId as string, userId, role);
      res.json(successResponse(result, 'Muestreos de la instancia listados correctamente'));
    } catch (err) {
      next(err);
    }
  }

  async getById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId, role } = getUser(req);
      const result = await samplingService.getById(req.params.id as string, userId, role);
      res.json(successResponse(result, 'Procedimiento de muestreo obtenido correctamente'));
    } catch (err) {
      next(err);
    }
  }

  async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId, role } = getUser(req);
      const result = await samplingService.create(req.body as CreateSamplingInput, userId, role, getIp(req));
      res.status(201).json(successResponse(result, 'Procedimiento de muestreo creado correctamente'));
    } catch (err) {
      next(err);
    }
  }

  async update(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId, role } = getUser(req);
      const result = await samplingService.update(req.params.id as string, req.body as UpdateSamplingInput, userId, role, getIp(req));
      res.json(successResponse(result, 'Procedimiento de muestreo actualizado correctamente'));
    } catch (err) {
      next(err);
    }
  }

  async delete(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId, role } = getUser(req);
      await samplingService.softDelete(req.params.id as string, userId, role, getIp(req));
      res.json(successResponse(null, 'Procedimiento de muestreo eliminado correctamente'));
    } catch (err) {
      next(err);
    }
  }
}

export const samplingController = new SamplingController();
