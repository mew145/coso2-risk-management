import type { NextFunction, Request, Response } from 'express';
import type { JwtPayload } from '../../middleware/auth.middleware.js';
import { deficiencyService } from './deficiency.service.js';
import { successResponse } from '../../shared/dto/response.dto.js';
import type {
  CreateDeficiencyInput,
  UpdateDeficiencyInput,
  DeficiencyQueryInput,
} from './deficiency.dto.js';

function getUser(req: Request): JwtPayload {
  return req.user as unknown as JwtPayload;
}

function getIp(req: Request): string | undefined {
  return Array.isArray(req.ip) ? req.ip[0] : req.ip;
}

export class DeficiencyController {
  async list(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId, role } = getUser(req);
      const result = await deficiencyService.list(req.query as unknown as DeficiencyQueryInput, userId, role);
      res.json(successResponse(result, 'Deficiencias listadas correctamente'));
    } catch (err) {
      next(err);
    }
  }

  async getById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId, role } = getUser(req);
      const result = await deficiencyService.getById(req.params.id as string, userId, role);
      res.json(successResponse(result, 'Deficiencia obtenida correctamente'));
    } catch (err) {
      next(err);
    }
  }

  async listByInstance(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId, role } = getUser(req);
      const result = await deficiencyService.findByInstance(req.params.instanceId as string, userId, role);
      res.json(successResponse(result, 'Deficiencias de la instancia listadas correctamente'));
    } catch (err) {
      next(err);
    }
  }

  async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId, role } = getUser(req);
      const result = await deficiencyService.create(req.body as CreateDeficiencyInput, userId, role, getIp(req));
      res.status(201).json(successResponse(result, 'Deficiencia creada correctamente'));
    } catch (err) {
      next(err);
    }
  }

  async update(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId, role } = getUser(req);
      const result = await deficiencyService.update(req.params.id as string, req.body as UpdateDeficiencyInput, userId, role, getIp(req));
      res.json(successResponse(result, 'Deficiencia actualizada correctamente'));
    } catch (err) {
      next(err);
    }
  }

  async delete(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId, role } = getUser(req);
      await deficiencyService.softDelete(req.params.id as string, userId, role, getIp(req));
      res.json(successResponse(null, 'Deficiencia eliminada correctamente'));
    } catch (err) {
      next(err);
    }
  }

  async autoPopulate(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId, role } = getUser(req);
      const result = await deficiencyService.autoPopulateFromResponses(req.params.instanceId as string, userId, role, getIp(req));
      res.json(successResponse(result, `Deficiencias auto-pobladas (${result.created} nuevas, ${result.skipped} ya existían)`));
    } catch (err) {
      next(err);
    }
  }
}

export const deficiencyController = new DeficiencyController();
