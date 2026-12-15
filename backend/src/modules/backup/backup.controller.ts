import type { NextFunction, Request, Response } from 'express';
import { successResponse } from '../../shared/dto/response.dto.js';
import type { JwtPayload } from '../../middleware/auth.middleware.js';
import { backupService } from './backup.service.js';
import type { BackupQueryInput } from './backup.dto.js';

function getUser(req: Request): JwtPayload {
  return req.user as unknown as JwtPayload;
}

function getIp(req: Request): string | undefined {
  return Array.isArray(req.ip) ? req.ip[0] : req.ip;
}

export class BackupController {
  async list(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const q = req.query as unknown as BackupQueryInput;
      const result = await backupService.list(q);
      res.json(successResponse(result, 'Respaldos obtenidos exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async run(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId } = getUser(req);
      const record = await backupService.runManual(userId, getIp(req));
      res.status(201).json(successResponse(record, 'Respaldo generado exitosamente'));
    } catch (err) {
      next(err);
    }
  }
}

export const backupController = new BackupController();
