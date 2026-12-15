import { Router } from 'express';
import { authenticate } from '../../middleware/auth.middleware.js';
import { requireRole } from '../../middleware/rbac.middleware.js';
import { validate, validateQuery } from '../../middleware/validation.middleware.js';
import {
  CreateRiskEventDto,
  UpdateRiskEventDto,
  RiskEventQueryDto,
} from './risk-event.dto.js';
import { riskEventController } from './risk-event.controller.js';

export const riskEventRouter: Router = Router();

riskEventRouter.use(authenticate);

riskEventRouter.get(
  '/',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR', 'CONSULTOR'),
  validateQuery(RiskEventQueryDto),
  (req, res, next) => riskEventController.findAll(req, res, next),
);

// AUDITOR documenta eventos (paralelo a deficiencias/muestreo)
riskEventRouter.post(
  '/',
  requireRole('ADMIN', 'GERENTE', 'AUDITOR'),
  validate(CreateRiskEventDto),
  (req, res, next) => riskEventController.create(req, res, next),
);

riskEventRouter.get(
  '/:id',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR', 'CONSULTOR'),
  (req, res, next) => riskEventController.findById(req, res, next),
);

riskEventRouter.patch(
  '/:id',
  requireRole('ADMIN', 'GERENTE', 'AUDITOR'),
  validate(UpdateRiskEventDto),
  (req, res, next) => riskEventController.update(req, res, next),
);

riskEventRouter.delete(
  '/:id',
  requireRole('ADMIN', 'GERENTE', 'AUDITOR'),
  (req, res, next) => riskEventController.delete(req, res, next),
);
