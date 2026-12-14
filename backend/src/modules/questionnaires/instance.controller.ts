import type { NextFunction, Request, Response } from 'express';
import { successResponse } from '../../shared/dto/response.dto.js';
import type { JwtPayload } from '../../middleware/auth.middleware.js';
import { instanceService } from './instance.service.js';
import { AppError } from '../../shared/errors/appError.js';
import type {
  CreateInstanceInput,
  UpdateResponseInput,
  ChangeInstanceStatusInput,
  InstanceQueryInput,
  UpdateInstanceDueDateInput,
  ReopenInstanceInput,
} from './instance.dto.js';
import type { ApprovalStatus } from '../../generated/prisma/client.js';

function getUser(req: Request): JwtPayload {
  return req.user as unknown as JwtPayload;
}

function getIp(req: Request): string | undefined {
  return Array.isArray(req.ip) ? req.ip[0] : req.ip;
}

export class InstanceController {
  async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const dto = req.body as CreateInstanceInput;
      const { userId, role } = getUser(req);
      const instance = await instanceService.createInstance(dto, userId, role, getIp(req));
      res.status(201).json(successResponse(instance, 'Instancia creada exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async list(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const filters = req.query as unknown as InstanceQueryInput;
      const { userId, role } = getUser(req);
      const result = await instanceService.listInstances(filters, userId, role);
      res.json(successResponse(result, 'Instancias obtenidas exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async detail(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = req.params.id as string;
      const { userId, role } = getUser(req);
      const instance = await instanceService.getInstanceDetail(id, userId, role);
      res.json(successResponse(instance, 'Instancia obtenida exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async updateResponse(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = req.params.id as string;
      const mainQuestionId = req.params.mainQuestionId as string;
      const dto = req.body as UpdateResponseInput;
      const { userId, role } = getUser(req);
      const response = await instanceService.upsertResponse(id, mainQuestionId, dto, userId, role, getIp(req));
      res.json(successResponse(response, 'Respuesta guardada exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async downloadTemplate(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId, role } = getUser(req);
      const { buffer, filename } = await instanceService.exportResponsesTemplate(req.params.id as string, userId, role);
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.send(buffer);
    } catch (err) {
      next(err);
    }
  }

  async importExcel(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.file) throw AppError.badRequest('Adjunte la planilla Excel (.xlsx) en el campo "file"');
      const { userId, role } = getUser(req);
      const result = await instanceService.importResponsesFromExcel(
        req.params.id as string,
        req.file.buffer,
        userId,
        role,
        getIp(req),
      );
      res.json(successResponse(result, `Planilla importada: ${result.actualizadas} respuesta(s) actualizada(s)`));
    } catch (err) {
      next(err);
    }
  }

  async changeStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = req.params.id as string;
      const { status, comment } = req.body as ChangeInstanceStatusInput;
      const { userId, role } = getUser(req);
      const instance = await instanceService.changeInstanceStatus(id, status as ApprovalStatus, userId, role, getIp(req), comment);
      res.json(successResponse(instance, 'Estado de la instancia actualizado exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async reopen(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = req.params.id as string;
      const { reason } = req.body as ReopenInstanceInput;
      const { userId, role } = getUser(req);
      const instance = await instanceService.reopenInstance(id, reason, userId, role, getIp(req));
      res.json(successResponse(instance, 'Instancia reabierta exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async getTransitions(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = req.params.id as string;
      const { userId, role } = getUser(req);
      const transitions = await instanceService.getTransitions(id, userId, role);
      res.json(successResponse(transitions, 'Historial de transiciones obtenido exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async remove(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = req.params.id as string;
      const { userId, role } = getUser(req);
      await instanceService.softDeleteInstance(id, userId, role, getIp(req));
      res.json(successResponse(null, 'Instancia eliminada exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async updateDueDate(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = req.params.id as string;
      const { dueDate } = req.body as UpdateInstanceDueDateInput;
      const { userId, role } = getUser(req);
      const updated = await instanceService.updateDueDate(
        id,
        dueDate ? new Date(dueDate) : null,
        userId,
        role,
        getIp(req),
      );
      res.json(successResponse(updated, 'Fecha de vencimiento actualizada exitosamente'));
    } catch (err) {
      next(err);
    }
  }
}

export const instanceController = new InstanceController();
