import { Router } from 'express';
import { authenticate } from '../../middleware/auth.middleware.js';
import { requireRole } from '../../middleware/rbac.middleware.js';
import { validate, validateQuery } from '../../middleware/validation.middleware.js';
import { deficiencyController } from './deficiency.controller.js';
import {
  CreateDeficiencyDto,
  UpdateDeficiencyDto,
  DeficiencyQueryDto,
} from './deficiency.dto.js';

export const deficiencyRouter: Router = Router();

deficiencyRouter.use(authenticate);

deficiencyRouter.get(
  '/',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR'),
  validateQuery(DeficiencyQueryDto),
  (req, res, next) => deficiencyController.list(req, res, next),
);

deficiencyRouter.get(
  '/instances/:instanceId',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR'),
  (req, res, next) => deficiencyController.listByInstance(req, res, next),
);

// AUDITOR incluido: es quien documenta deficiencias en trabajo de campo (G/CE-018 § 7.2.2).
// assertProjectAccess limita al auditor a sus proyectos asignados.
deficiencyRouter.post(
  '/instances/:instanceId/auto-populate',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR'),
  (req, res, next) => deficiencyController.autoPopulate(req, res, next),
);

deficiencyRouter.post(
  '/',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR'),
  validate(CreateDeficiencyDto),
  (req, res, next) => deficiencyController.create(req, res, next),
);

deficiencyRouter.get(
  '/:id',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR'),
  (req, res, next) => deficiencyController.getById(req, res, next),
);

deficiencyRouter.put(
  '/:id',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR'),
  validate(UpdateDeficiencyDto),
  (req, res, next) => deficiencyController.update(req, res, next),
);

deficiencyRouter.delete(
  '/:id',
  requireRole('ADMIN', 'GERENTE'),
  (req, res, next) => deficiencyController.delete(req, res, next),
);
