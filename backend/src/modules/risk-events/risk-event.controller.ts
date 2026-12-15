import type { NextFunction, Request, Response } from 'express';
import { successResponse } from '../../shared/dto/response.dto.js';
import type { JwtPayload } from '../../middleware/auth.middleware.js';
import { riskEventService } from './risk-event.service.js';
import type {
  CreateRiskEventInput,
  UpdateRiskEventInput,
  RiskEventQueryInput,
} from './risk-event.dto.js';

function getUser(req: Request): JwtPayload {
  return req.user as unknown as JwtPayload;
}

function getIp(req: Request): string | undefined {
  return Array.isArray(req.ip) ? req.ip[0] : req.ip;
}

export class RiskEventController {
  async findAll(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const query = req.query as unknown as RiskEventQueryInput;
      const filters = {
        ...(query.search && { search: query.search }),
        ...(query.projectId && { projectId: query.projectId }),
        ...(query.objectiveId && { objectiveId: query.objectiveId }),
        ...(query.type && { type: query.type }),
      };
      const result = await riskEventService.findRiskEvents(
        filters,
        query.cursor,
        query.limit,
        getUser(req).userId,
        getUser(req).role,
      );
      res.json(successResponse(result, 'Eventos obtenidos exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async findById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = req.params.id as string;
      const result = await riskEventService.findById(id, getUser(req).userId, getUser(req).role);
      res.json(successResponse(result, 'Evento obtenido exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const dto = req.body as CreateRiskEventInput;
      const { userId } = getUser(req);
      const result = await riskEventService.createRiskEvent(dto, userId, getIp(req), getUser(req).role);
      res.status(201).json(successResponse(result, 'Evento creado exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async update(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const dto = req.body as UpdateRiskEventInput;
      const { userId } = getUser(req);
      const id = req.params.id as string;
      const result = await riskEventService.updateRiskEvent(id, dto, userId, getIp(req), getUser(req).role);
      res.json(successResponse(result, 'Evento actualizado exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async delete(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId } = getUser(req);
      const id = req.params.id as string;
      await riskEventService.deleteRiskEvent(id, userId, getIp(req), getUser(req).role);
      res.json(successResponse(null, 'Evento eliminado exitosamente'));
    } catch (err) {
      next(err);
    }
  }
}

export const riskEventController = new RiskEventController();
