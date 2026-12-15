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

  async verify(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await auditLogService.verify();
      res.json(successResponse(result, 'Verificación de integridad completada'));
    } catch (err) {
      next(err);
    }
  }

  async stats(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { dateFrom, dateTo } = req.query as { dateFrom?: string; dateTo?: string };
      const result = await auditLogService.getStats(dateFrom, dateTo);
      res.json(successResponse(result, 'Estadísticas de auditoría obtenidas'));
    } catch (err) {
      next(err);
    }
  }

  async entityHistory(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const entityType = req.params.entityType as string;
      const entityId = req.params.entityId as string;
      const { cursor, limit } = req.query as { cursor?: string; limit?: number };
      const result = await auditLogService.getEntityHistory(entityType, entityId, cursor, limit ? Number(limit) : undefined);
      res.json(successResponse(result, 'Historial de la entidad obtenido'));
    } catch (err) {
      next(err);
    }
  }
}

export const auditLogController = new AuditLogController();
