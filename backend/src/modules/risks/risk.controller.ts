import type { NextFunction, Request, Response } from 'express';
import { successResponse } from '../../shared/dto/response.dto.js';
import type { JwtPayload } from '../../middleware/auth.middleware.js';
import { riskService } from './risk.service.js';
import type {
  CreateRiskInput,
  UpdateRiskInput,
  RebaselineInherentInput,
  RiskQueryInput,
  CreateMitigationPlanInput,
  UpdateMitigationPlanInput,
} from './risk.dto.js';

function getUser(req: Request): JwtPayload {
  return req.user as unknown as JwtPayload;
}

function getIp(req: Request): string | undefined {
  return Array.isArray(req.ip) ? req.ip[0] : req.ip;
}

export class RiskController {
  async findAll(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const q = req.query as unknown as RiskQueryInput;
      const result = await riskService.findRisks({
        search: q.search,
        projectId: q.projectId,
        componentId: q.componentId,
        riskLevel: q.riskLevel,
        nature: q.nature,
        status: q.status,
        cursor: q.cursor,
        limit: q.limit,
      }, getUser(req).userId, getUser(req).role);
      res.json(successResponse(result, 'Riesgos obtenidos exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const dto = req.body as CreateRiskInput;
      const { userId, role } = getUser(req);
      const risk = await riskService.createRisk(dto, userId, getIp(req), role);
      res.status(201).json(successResponse(risk, 'Riesgo creado exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async findById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId, role } = getUser(req);
      const risk = await riskService.findById(req.params.id as string, userId, role);
      res.json(successResponse(risk, 'Riesgo obtenido exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async update(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const dto = req.body as UpdateRiskInput;
      const { userId } = getUser(req);
      const risk = await riskService.updateRisk(req.params.id as string, dto, userId, getIp(req));
      res.json(successResponse(risk, 'Riesgo actualizado exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async delete(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId } = getUser(req);
      await riskService.deleteRisk(req.params.id as string, userId, getIp(req));
      res.json(successResponse(null, 'Riesgo eliminado exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  // COSO ERM — actualizar línea base inherente a demanda
  async rebaselineInherent(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const dto = req.body as RebaselineInherentInput;
      const { userId } = getUser(req);
      const risk = await riskService.rebaselineInherent(req.params.id as string, dto, userId, getIp(req));
      res.json(successResponse(risk, 'Línea base inherente actualizada exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  // COSO ERM — exposición por-riesgo (inherente/residual vs tolerancia)
  async exposure(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId, role } = getUser(req);
      const result = await riskService.getExposure(req.params.id as string, userId, role);
      res.json(successResponse(result, 'Exposición del riesgo obtenida exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async matrix(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      // projectId opcional: sin él → matriz agregada de todos los proyectos
      const projectId = (req.query.projectId as string | undefined) || undefined;
      const { userId, role } = getUser(req);
      const matrix = await riskService.getProjectMatrix(projectId, userId, role);
      res.json(successResponse(matrix, 'Matriz de riesgos obtenida exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async suggestFromDeficiency(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId, role } = getUser(req);
      const result = await riskService.suggestRiskFromDeficiency(req.params.deficiencyId as string, userId, role);
      res.json(successResponse(result, 'Sugerencia de riesgo generada'));
    } catch (err) {
      next(err);
    }
  }

  async addMitigationPlan(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const dto = req.body as CreateMitigationPlanInput;
      const { userId } = getUser(req);
      const plan = await riskService.addMitigationPlan(
        req.params.id as string,
        dto,
        userId,
        getIp(req),
      );
      res.status(201).json(successResponse(plan, 'Plan de mitigación creado exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async updateMitigationPlan(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const dto = req.body as UpdateMitigationPlanInput;
      const { userId } = getUser(req);
      const plan = await riskService.updateMitigationPlan(
        req.params.planId as string,
        dto,
        userId,
        getIp(req),
      );
      res.json(successResponse(plan, 'Plan de mitigación actualizado exitosamente'));
    } catch (err) {
      next(err);
    }
  }

  async deleteMitigationPlan(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId } = getUser(req);
      await riskService.deleteMitigationPlan(req.params.planId as string, userId, getIp(req));
      res.json(successResponse(null, 'Plan de mitigación eliminado exitosamente'));
    } catch (err) {
      next(err);
    }
  }
}

export const riskController = new RiskController();
