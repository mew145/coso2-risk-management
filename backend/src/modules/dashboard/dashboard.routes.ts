import { Router } from 'express';
import { authenticate } from '../../middleware/auth.middleware.js';
import { requireRole } from '../../middleware/rbac.middleware.js';
import { dashboardController } from './dashboard.controller.js';
import { requireProjectAccess } from '../../middleware/access.middleware.js';

export const dashboardRouter: Router = Router();

dashboardRouter.use(authenticate);

const readers = requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR', 'CONSULTOR');
// Tenancy: todo endpoint /:pid/* exige acceso al proyecto
// Dashboards globales (portafolio): sin CONSULTOR — solo ve dashboards de proyectos asignados
const globalReaders = requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR');
const pidAccess = requireProjectAccess('pid');

// Ejecutivo global (sin projectId) — antes de las rutas /:pid
dashboardRouter.get('/executive', globalReaders, (req, res, next) => dashboardController.executive(req, res, next));
dashboardRouter.get('/erm-overview', globalReaders, (req, res, next) => dashboardController.ermOverview(req, res, next));
dashboardRouter.get('/maturity-trend', globalReaders, (req, res, next) => dashboardController.maturityTrend(req, res, next));

dashboardRouter.get('/:pid/summary', readers, pidAccess, (req, res, next) => dashboardController.summary(req, res, next));
dashboardRouter.get('/:pid/radar',   readers, pidAccess, (req, res, next) => dashboardController.radar(req, res, next));
dashboardRouter.get('/:pid/heatmap', readers, pidAccess, (req, res, next) => dashboardController.heatmap(req, res, next));
dashboardRouter.get('/:pid/activity',readers, pidAccess, (req, res, next) => dashboardController.activity(req, res, next));
dashboardRouter.get('/:pid/alerts',  readers, pidAccess, (req, res, next) => dashboardController.alerts(req, res, next));
dashboardRouter.get('/:pid/cgr',     readers, pidAccess, (req, res, next) => dashboardController.cgr(req, res, next));
dashboardRouter.get('/:pid/coso-cycle', readers, pidAccess, (req, res, next) => dashboardController.cosoCycle(req, res, next));
dashboardRouter.get('/:pid/erm-portfolio', readers, pidAccess, (req, res, next) => dashboardController.ermPortfolio(req, res, next));
