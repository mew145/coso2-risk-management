import type { NextFunction, Request, Response } from 'express';
import { successResponse } from '../../shared/dto/response.dto.js';
import type { JwtPayload } from '../../middleware/auth.middleware.js';
import { kriService } from './kri.service.js';
import type {
  CreateKRIInput,
  UpdateKRIInput,
  KRIQueryInput,
  RecordMeasurementInput,
  HistoryQueryInput,
} from './kri.dto.js';

function getUser(req: Request): JwtPayload {
  return req.user as unknown as JwtPayload;
}

function getIp(req: Request): string | undefined {
  return Array.isArray(req.ip) ? req.ip[0] : req.ip;
}

export class KRIController {
  async findAll(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const q = req.query as unknown as KRIQueryInput;
      const result = await kriService.findKRIs({
        search: q.search,
        projectId: q.projectId,
        componentId: q.componentId,
        status: q.status,
        isActive: q.isActive,
        cursor: q.cursor,
        limit: q.limit,
      }, getUser(req).userId, getUser(req).role);
      res.json(successResponse(result, 'KRIs obtenidos exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const dto = req.body as CreateKRIInput;
      const { userId } = getUser(req);
      const kri = await kriService.createKRI(dto, userId, getIp(req));
      res.status(201).json(successResponse(kri, 'KRI creado exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async stats(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const projectId = typeof req.query.projectId === 'string' ? req.query.projectId : undefined;
      const { userId, role } = getUser(req);
      const result = await kriService.getStats(projectId, userId, role);
      res.json(successResponse(result, 'Estadísticas de KRI obtenidas exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async findById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId, role } = getUser(req);
      const kri = await kriService.findById(req.params.id as string, userId, role);
      res.json(successResponse(kri, 'KRI obtenido exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async update(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const dto = req.body as UpdateKRIInput;
      const { userId } = getUser(req);
      const kri = await kriService.updateKRI(req.params.id as string, dto, userId, getIp(req));
      res.json(successResponse(kri, 'KRI actualizado exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async delete(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId } = getUser(req);
      await kriService.deleteKRI(req.params.id as string, userId, getIp(req));
      res.json(successResponse(null, 'KRI eliminado exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async recordMeasurement(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const dto = req.body as RecordMeasurementInput;
      const { userId, role } = getUser(req);
      const measurement = await kriService.recordMeasurement(
        req.params.id as string,
        dto,
        userId,
        getIp(req),
        role,
      );
      res.status(201).json(successResponse(measurement, 'Medición registrada exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async history(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const q = req.query as unknown as HistoryQueryInput;
      const { userId, role } = getUser(req);
      const history = await kriService.getHistory(req.params.id as string, q, userId, role);
      res.json(successResponse(history, 'Historial obtenido exitosamente'));
    } catch (err) {
      next(err);
    }
  }
}

export const kriController = new KRIController();
