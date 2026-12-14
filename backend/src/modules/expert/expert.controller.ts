import type { NextFunction, Request, Response } from 'express';
import { successResponse } from '../../shared/dto/response.dto.js';
import type { JwtPayload } from '../../middleware/auth.middleware.js';
import { expertService } from './expert.service.js';
import type { SensitivityInput } from './expert.routes.js';

function getUser(req: Request): JwtPayload {
  return req.user as unknown as JwtPayload;
}

export class ExpertController {
  async diagnose(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = req.params.id as string;
      const { userId, role } = getUser(req);
      await expertService.assertInstanceAccess(id, userId, role);
      const diagnosis = await expertService.computeDiagnosis(id, userId);
      res.status(201).json(successResponse(diagnosis, 'Diagnóstico generado exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async getLatest(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = req.params.id as string;
      const { userId, role } = getUser(req);
      await expertService.assertInstanceAccess(id, userId, role);
      const diagnosis = await expertService.getLatestDiagnosis(id);
      res.json(successResponse(diagnosis, 'Diagnóstico obtenido exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async sensitivity(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = req.params.id as string;
      const { userId, role } = getUser(req);
      await expertService.assertInstanceAccess(id, userId, role);
      const { factorId, delta } = req.body as SensitivityInput;
      const result = await expertService.sensitivityAnalysis(id, factorId, delta);
      res.json(successResponse(result, 'Análisis de sensibilidad completado'));
    } catch (err) {
      next(err);
    }
  }
}

export const expertController = new ExpertController();
