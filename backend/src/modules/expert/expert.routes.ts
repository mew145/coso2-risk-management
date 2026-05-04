import { Router } from 'express';
import { authenticate } from '../../middleware/auth.middleware.js';
import { requireRole } from '../../middleware/rbac.middleware.js';
import { expertController } from './expert.controller.js';

export const expertRouter: Router = Router();

expertRouter.use(authenticate);

expertRouter.post(
  '/instances/:id/diagnose',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR'),
  (req, res, next) => expertController.diagnose(req, res, next),
);

expertRouter.get(
  '/instances/:id/diagnosis',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR'),
  (req, res, next) => expertController.getLatest(req, res, next),
);

expertRouter.post(
  '/instances/:id/sensitivity',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR'),
  (req, res, next) => expertController.sensitivity(req, res, next),
);
