import { Router } from 'express';
import { authenticate } from '../../middleware/auth.middleware.js';
import { requireRole } from '../../middleware/rbac.middleware.js';
import { validate, validateQuery } from '../../middleware/validation.middleware.js';
import { idempotency } from '../../middleware/idempotency.middleware.js';
import {
  CreateRiskDto,
  UpdateRiskDto,
  RiskQueryDto,
  CreateMitigationPlanDto,
  UpdateMitigationPlanDto,
} from './risk.dto.js';
import { riskController } from './risk.controller.js';

export const riskRouter: Router = Router();

riskRouter.use(authenticate);

// Matrix endpoint — must come before /:id to avoid conflict
riskRouter.get(
  '/matrix',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR'),
  (req, res, next) => riskController.matrix(req, res, next),
);

riskRouter.get(
  '/',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR'),
  validateQuery(RiskQueryDto),
  (req, res, next) => riskController.findAll(req, res, next),
);

riskRouter.post(
  '/',
  requireRole('ADMIN', 'GERENTE'),
  idempotency,
  validate(CreateRiskDto),
  (req, res, next) => riskController.create(req, res, next),
);

riskRouter.get(
  '/:id',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR'),
  (req, res, next) => riskController.findById(req, res, next),
);

riskRouter.put(
  '/:id',
  requireRole('ADMIN', 'GERENTE'),
  validate(UpdateRiskDto),
  (req, res, next) => riskController.update(req, res, next),
);

riskRouter.delete(
  '/:id',
  requireRole('ADMIN', 'GERENTE'),
  (req, res, next) => riskController.delete(req, res, next),
);

// Mitigation plans (nested)
riskRouter.post(
  '/:id/mitigation-plans',
  requireRole('ADMIN', 'GERENTE'),
  validate(CreateMitigationPlanDto),
  (req, res, next) => riskController.addMitigationPlan(req, res, next),
);

riskRouter.put(
  '/mitigation-plans/:planId',
  requireRole('ADMIN', 'GERENTE'),
  validate(UpdateMitigationPlanDto),
  (req, res, next) => riskController.updateMitigationPlan(req, res, next),
);

riskRouter.delete(
  '/mitigation-plans/:planId',
  requireRole('ADMIN', 'GERENTE'),
  (req, res, next) => riskController.deleteMitigationPlan(req, res, next),
);
