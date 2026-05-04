import { Router } from 'express';
import { authenticate } from '../../middleware/auth.middleware.js';
import { requireRole } from '../../middleware/rbac.middleware.js';
import { reportController } from './report.controller.js';

export const reportRouter: Router = Router();

reportRouter.use(authenticate);

reportRouter.get(
  '/instances/:id/diagnosis.pdf',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR'),
  (req, res, next) => reportController.diagnosisPdf(req, res, next),
);

reportRouter.get(
  '/instances/:id/responses.xlsx',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR'),
  (req, res, next) => reportController.responsesXlsx(req, res, next),
);

reportRouter.get(
  '/projects/:id/risks.xlsx',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR'),
  (req, res, next) => reportController.risksXlsx(req, res, next),
);
