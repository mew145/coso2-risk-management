import type { NextFunction, Request, Response } from 'express';
import { successResponse } from '../../shared/dto/response.dto.js';
import type { JwtPayload } from '../../middleware/auth.middleware.js';
import { auditLogService } from './audit.service.js';
import type { AuditLogQueryInput, AuditLogExportQueryInput } from './audit.dto.js';

export class AuditLogController {
  async findAll(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const query = req.query as unknown as AuditLogQueryInput;
      const result = await auditLogService.findAll(query);
      res.json(successResponse(result, 'Registros de auditoría obtenidos exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async findById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = req.params.id as string;
      const result = await auditLogService.findById(id);
      res.json(successResponse(result, 'Registro de auditoría obtenido exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async exportLogs(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const query = req.query as unknown as AuditLogExportQueryInput;
      const { userId } = req.user as unknown as JwtPayload;
      const ip = Array.isArray(req.ip) ? req.ip[0] : req.ip;
      // Streaming directo a response (memoria pico ~1 batch en lugar de N rows)
      await auditLogService.exportLogsStream(query, res, userId, ip);
    } catch (err) {
      next(err);
    }
  }
}

export const auditLogController = new AuditLogController();
