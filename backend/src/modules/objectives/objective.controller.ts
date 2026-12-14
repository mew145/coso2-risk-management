import type { NextFunction, Request, Response } from 'express';
import { successResponse } from '../../shared/dto/response.dto.js';
import type { JwtPayload } from '../../middleware/auth.middleware.js';
import { objectiveService } from './objective.service.js';
import type {
  CreateObjectiveInput,
  UpdateObjectiveInput,
  ObjectiveQueryInput,
} from './objective.dto.js';

function getUser(req: Request): JwtPayload {
  return req.user as unknown as JwtPayload;
}

function getIp(req: Request): string | undefined {
  return Array.isArray(req.ip) ? req.ip[0] : req.ip;
}

export class ObjectiveController {
  async findAll(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const query = req.query as unknown as ObjectiveQueryInput;
      const filters = {
        ...(query.search && { search: query.search }),
        ...(query.projectId && { projectId: query.projectId }),
        ...(query.category && { category: query.category }),
      };
      const result = await objectiveService.findObjectives(
        filters,
        query.cursor,
        query.limit,
        getUser(req).userId,
        getUser(req).role,
      );
      res.json(successResponse(result, 'Objetivos obtenidos exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async findById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = req.params.id as string;
      const result = await objectiveService.findById(id, getUser(req).userId, getUser(req).role);
      res.json(successResponse(result, 'Objetivo obtenido exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const dto = req.body as CreateObjectiveInput;
      const { userId } = getUser(req);
      const result = await objectiveService.createObjective(dto, userId, getIp(req), getUser(req).role);
      res.status(201).json(successResponse(result, 'Objetivo creado exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async update(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const dto = req.body as UpdateObjectiveInput;
      const { userId } = getUser(req);
      const id = req.params.id as string;
      const result = await objectiveService.updateObjective(id, dto, userId, getIp(req), getUser(req).role);
      res.json(successResponse(result, 'Objetivo actualizado exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async delete(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId } = getUser(req);
      const id = req.params.id as string;
      await objectiveService.deleteObjective(id, userId, getIp(req), getUser(req).role);
      res.json(successResponse(null, 'Objetivo eliminado exitosamente'));
    } catch (err) {
      next(err);
    }
  }
}

export const objectiveController = new ObjectiveController();
