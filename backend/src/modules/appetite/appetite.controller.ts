import type { NextFunction, Request, Response } from 'express';
import { successResponse } from '../../shared/dto/response.dto.js';
import type { JwtPayload } from '../../middleware/auth.middleware.js';
import { appetiteService } from './appetite.service.js';
import type {
  CreateAppetiteInput,
  UpdateAppetiteInput,
  AppetiteQueryInput,
} from './appetite.dto.js';

function getUser(req: Request): JwtPayload {
  return req.user as unknown as JwtPayload;
}

function getIp(req: Request): string | undefined {
  return Array.isArray(req.ip) ? req.ip[0] : req.ip;
}

export class AppetiteController {
  async findAll(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const query = req.query as unknown as AppetiteQueryInput;
      const filters = {
        ...(query.clientId && { clientId: query.clientId }),
        ...(query.category && { category: query.category }),
      };
      const { userId, role } = getUser(req);
      const result = await appetiteService.findAppetites(filters, query.cursor, query.limit, userId, role);
      res.json(successResponse(result, 'Apetitos obtenidos exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async findById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = req.params.id as string;
      const { userId, role } = getUser(req);
      const result = await appetiteService.findById(id, userId, role);
      res.json(successResponse(result, 'Apetito obtenido exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const dto = req.body as CreateAppetiteInput;
      const { userId } = getUser(req);
      const result = await appetiteService.createAppetite(dto, userId, getIp(req));
      res.status(201).json(successResponse(result, 'Apetito creado exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async update(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const dto = req.body as UpdateAppetiteInput;
      const { userId } = getUser(req);
      const id = req.params.id as string;
      const result = await appetiteService.updateAppetite(id, dto, userId, getIp(req));
      res.json(successResponse(result, 'Apetito actualizado exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async delete(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId } = getUser(req);
      const id = req.params.id as string;
      await appetiteService.deleteAppetite(id, userId, getIp(req));
      res.json(successResponse(null, 'Apetito eliminado exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  // COSO ERM comp 8 — lectura informativa: agregado de proyectos activos del cliente
  async comparison(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await appetiteService.computeClientComparison(req.params.clientId as string);
      res.json(successResponse(result, 'Comparación de apetito obtenida exitosamente'));
    } catch (err) {
      next(err);
    }
  }
}

export const appetiteController = new AppetiteController();
