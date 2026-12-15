import type { NextFunction, Request, Response } from 'express';
import { successResponse } from '../../shared/dto/response.dto.js';
import type { JwtPayload } from '../../middleware/auth.middleware.js';
import { expertAdminService as svc } from './expert-admin.service.js';
import { REGLAS_PRODUCCION_GCE018 } from '../expert/engine/knowledge-base/gce018-produccion.js';
import { KB_VERSION } from '../expert/engine/knowledge-base/gce018.js';

function getUser(req: Request): JwtPayload {
  return req.user as unknown as JwtPayload;
}

export const expertAdminController = {
  // Factor MFs
  async getMFsByFactor(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await svc.getMFsByFactor(req.params['factorId'] as string);
      res.json(successResponse(data, 'Funciones de pertenencia obtenidas'));
    } catch (err) { next(err); }
  },
  async upsertMF(req: Request, res: Response, next: NextFunction) {
    try {
      const { userId } = getUser(req);
      const data = await svc.upsertMF(req.body as Parameters<typeof svc.upsertMF>[0], userId);
      res.json(successResponse(data, 'Función de pertenencia actualizada'));
    } catch (err) { next(err); }
  },

  // Output MFs
  async getOutputMFsByComponent(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await svc.getOutputMFsByComponent(req.params['componentId'] as string);
      res.json(successResponse(data, 'MFs de salida obtenidas'));
    } catch (err) { next(err); }
  },
  async upsertOutputMF(req: Request, res: Response, next: NextFunction) {
    try {
      const { userId } = getUser(req);
      const data = await svc.upsertOutputMF(req.body as Parameters<typeof svc.upsertOutputMF>[0], userId);
      res.json(successResponse(data, 'MF de salida actualizada'));
    } catch (err) { next(err); }
  },

  // Fuzzy Rules
  async getRulesByComponent(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await svc.getRulesByComponent(req.params['componentId'] as string);
      res.json(successResponse(data, 'Reglas fuzzy obtenidas'));
    } catch (err) { next(err); }
  },
  async getGenericRules(_req: Request, res: Response, next: NextFunction) {
    try {
      const data = await svc.getGenericRules();
      res.json(successResponse(data, 'Base de conocimiento G/CE-018 obtenida'));
    } catch (err) { next(err); }
  },
  async createRule(req: Request, res: Response, next: NextFunction) {
    try {
      const { userId } = getUser(req);
      const data = await svc.createRule(req.body as Parameters<typeof svc.createRule>[0], userId);
      res.status(201).json(successResponse(data, 'Regla creada'));
    } catch (err) { next(err); }
  },
  async updateRule(req: Request, res: Response, next: NextFunction) {
    try {
      const { userId } = getUser(req);
      const data = await svc.updateRule(req.params['id'] as string, req.body as Parameters<typeof svc.updateRule>[1], userId);
      res.json(successResponse(data, 'Regla actualizada'));
    } catch (err) { next(err); }
  },
  async deleteRule(req: Request, res: Response, next: NextFunction) {
    try {
      const { userId } = getUser(req);
      await svc.deleteRule(req.params['id'] as string, userId);
      res.json(successResponse(null, 'Regla eliminada'));
    } catch (err) { next(err); }
  },

  // Engine Config
  async getEngineConfig(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await svc.getEngineConfig(req.params['componentId'] as string);
      res.json(successResponse(data, 'Configuración del motor obtenida'));
    } catch (err) { next(err); }
  },
  async upsertEngineConfig(req: Request, res: Response, next: NextFunction) {
    try {
      const { userId } = getUser(req);
      const data = await svc.upsertEngineConfig(req.body as Parameters<typeof svc.upsertEngineConfig>[0], userId);
      res.json(successResponse(data, 'Configuración del motor actualizada'));
    } catch (err) { next(err); }
  },

  // Recommendation Rules
  // Reglas de producción (Tablas Nº 5, Nº 6 y p. 79): versionadas en código, solo lectura
  getProductionRules(_req: Request, res: Response) {
    res.json(successResponse({ kbVersion: KB_VERSION, reglas: REGLAS_PRODUCCION_GCE018 }, 'Reglas de producción obtenidas'));
  },
  async getAllRecommendationRules(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await svc.getAllRecommendationRules();
      res.json(successResponse(data, 'Reglas de recomendación obtenidas'));
    } catch (err) { next(err); }
  },
  async createRecommendationRule(req: Request, res: Response, next: NextFunction) {
    try {
      const { userId } = getUser(req);
      const data = await svc.createRecommendationRule(req.body as Parameters<typeof svc.createRecommendationRule>[0], userId);
      res.status(201).json(successResponse(data, 'Regla de recomendación creada'));
    } catch (err) { next(err); }
  },
  async updateRecommendationRule(req: Request, res: Response, next: NextFunction) {
    try {
      const { userId } = getUser(req);
      const data = await svc.updateRecommendationRule(req.params['id'] as string, req.body as Parameters<typeof svc.updateRecommendationRule>[1], userId);
      res.json(successResponse(data, 'Regla de recomendación actualizada'));
    } catch (err) { next(err); }
  },
  async deleteRecommendationRule(req: Request, res: Response, next: NextFunction) {
    try {
      const { userId } = getUser(req);
      const { soft } = await svc.deleteRecommendationRule(req.params['id'] as string, userId);
      res.json(successResponse({ soft }, soft ? 'Regla de recomendación desactivada (tiene fuente: se conserva para la traza)' : 'Regla de recomendación eliminada'));
    } catch (err) { next(err); }
  },
};
