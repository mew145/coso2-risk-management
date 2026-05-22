import type { NextFunction, Request, Response } from 'express';
import { successResponse } from '../../shared/dto/response.dto.js';
import { dashboardService } from './dashboard.service.js';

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
}

export const dashboardController = new DashboardController();
