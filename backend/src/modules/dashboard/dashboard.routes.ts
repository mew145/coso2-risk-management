import { Router } from 'express';
import { authenticate } from '../../middleware/auth.middleware.js';
import { requireRole } from '../../middleware/rbac.middleware.js';
import { dashboardController } from './dashboard.controller.js';

export const dashboardRouter: Router = Router();

dashboardRouter.use(authenticate);

const readers = requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR', 'CONSULTOR');

dashboardRouter.get('/:pid/summary', readers, (req, res, next) => dashboardController.summary(req, res, next));
dashboardRouter.get('/:pid/radar',   readers, (req, res, next) => dashboardController.radar(req, res, next));
dashboardRouter.get('/:pid/heatmap', readers, (req, res, next) => dashboardController.heatmap(req, res, next));
dashboardRouter.get('/:pid/activity',readers, (req, res, next) => dashboardController.activity(req, res, next));
dashboardRouter.get('/:pid/alerts',  readers, (req, res, next) => dashboardController.alerts(req, res, next));
