import type { NextFunction, Request, Response } from 'express';
import { successResponse } from '../../shared/dto/response.dto.js';
import { dashboardService } from './dashboard.service.js';
import { appetiteService } from '../appetite/appetite.service.js';
import type { JwtPayload } from '../../middleware/auth.middleware.js';
import { accessibleProjectIds } from '../../shared/utils/access.js';

function getPid(req: Request): string {
  return req.params.pid as string;
}

export class DashboardController {
  async summary(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await dashboardService.getSummary(getPid(req));
      res.json(successResponse(result, 'Resumen del dashboard obtenido'));
    } catch (err) {
      next(err);
    }
  }

  async radar(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await dashboardService.getRadar(getPid(req));
      res.json(successResponse(result, 'Datos radar obtenidos'));
    } catch (err) {
      next(err);
    }
  }

  async heatmap(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await dashboardService.getHeatmap(getPid(req));
      res.json(successResponse(result, 'Mapa de calor obtenido'));
    } catch (err) {
      next(err);
    }
  }

  async activity(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await dashboardService.getActivity(getPid(req));
      res.json(successResponse(result, 'Actividad reciente obtenida'));
    } catch (err) {
      next(err);
    }
  }

  async alerts(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await dashboardService.getAlerts(getPid(req));
      res.json(successResponse(result, 'Alertas obtenidas'));
    } catch (err) {
      next(err);
    }
  }

  async cgr(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await dashboardService.getCGR(getPid(req));
      res.json(successResponse(result, 'Dashboard CGR obtenido'));
    } catch (err) {
      next(err);
    }
  }

  async cosoCycle(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await dashboardService.getCosoCycle(getPid(req));
      res.json(successResponse(result, 'Ciclo COSO obtenido'));
    } catch (err) {
      next(err);
    }
  }

  // COSO ERM comp 8 — portafolio operativo: exposición residual vs apetito por categoría
  async ermPortfolio(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const byCategory = await appetiteService.computeProjectPortfolio(getPid(req));
      res.json(successResponse({ projectId: getPid(req), byCategory }, 'Portafolio ERM obtenido'));
    } catch (err) {
      next(err);
    }
  }

  async executive(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId, role } = req.user as unknown as JwtPayload;
      const ids = await accessibleProjectIds(userId, role);
      const result = await dashboardService.getExecutive(ids, userId);
      res.json(successResponse(result, 'Dashboard ejecutivo obtenido'));
    } catch (err) {
      next(err);
    }
  }

  // COSO ERM comp 8 — resumen de exposición vs apetito a nivel portafolio (todos los proyectos activos)
  async ermOverview(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId, role } = req.user as unknown as JwtPayload;
      const result = await appetiteService.computeErmOverview(await accessibleProjectIds(userId, role));
      res.json(successResponse(result, 'Resumen ERM de portafolio obtenido'));
    } catch (err) {
      next(err);
    }
  }

  // Tendencia de madurez de control (CPO) del portafolio, gestión a gestión
  async maturityTrend(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { userId, role } = req.user as unknown as JwtPayload;
      const ids = await accessibleProjectIds(userId, role);
      const result = await dashboardService.getMaturityTrend(ids, userId);
      res.json(successResponse(result, 'Tendencia de madurez obtenida'));
    } catch (err) {
      next(err);
    }
  }
}

export const dashboardController = new DashboardController();
