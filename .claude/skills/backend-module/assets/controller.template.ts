// Placeholders:
//   __Resource__         PascalCase singular   (Risk)
//   __resource__         camelCase singular    (risk)
//   __ResourceLabel__    Spanish singular      (Riesgo)
//   __ResourcesLabel__   Spanish plural        (Riesgos)
//
// All handlers wrap a service call and return successResponse(data, message).
// Errors propagate via next(err) — the global handler in app.ts maps AppError → HTTP status.

import type { NextFunction, Request, Response } from 'express';
import { successResponse } from '../../shared/dto/response.dto.js';
import type { JwtPayload } from '../../middleware/auth.middleware.js';
import { __resource__Service } from './__resource__.service.js';
import type {
  Create__Resource__Input,
  Update__Resource__Input,
  __Resource__QueryInput,
} from './__resource__.dto.js';

function getUser(req: Request): JwtPayload {
  return req.user as unknown as JwtPayload;
}

function getIp(req: Request): string | undefined {
  return Array.isArray(req.ip) ? req.ip[0] : req.ip;
}

export class __Resource__Controller {
  async findAll(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const query = req.query as unknown as __Resource__QueryInput;
      const filters = {
        ...(query.search && { search: query.search }),
        // CUSTOMIZE: spread the rest of the filterable query fields
      };
      const result = await __resource__Service.find__Resource__s(filters, query.cursor, query.limit);
      res.json(successResponse(result, '__ResourcesLabel__ obtenidos exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async findById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = req.params.id as string;
      const result = await __resource__Service.findById(id);
      res.json(successResponse(result, '__ResourceLabel__ obtenido exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const dto = req.body as Create__Resource__Input;
      const { userId } = getUser(req);
      const result = await __resource__Service.create__Resource__(dto, userId, getIp(req));
      res.status(201).json(successResponse(result, '__ResourceLabel__ creado exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async update(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const dto = req.body as Update__Resource__Input;
      const { userId } = getUser(req);
      const id = req.params.id as string;
      const result = await __resource__Service.update__Resource__(id, dto, userId, getIp(req));
      res.json(successResponse(result, '__ResourceLabel__ actualizado exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async delete(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId } = getUser(req);
      const id = req.params.id as string;
      await __resource__Service.delete__Resource__(id, userId, getIp(req));
      res.json(successResponse(null, '__ResourceLabel__ eliminado exitosamente'));
    } catch (err) {
      next(err);
    }
  }
}

export const __resource__Controller = new __Resource__Controller();
