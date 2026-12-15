import { Router } from 'express';
import { authenticate } from '../../middleware/auth.middleware.js';
import { requireRole } from '../../middleware/rbac.middleware.js';
import { requireClientAccess } from '../../middleware/access.middleware.js';
import { validate, validateQuery } from '../../middleware/validation.middleware.js';
import {
  CreateAppetiteDto,
  UpdateAppetiteDto,
  AppetiteQueryDto,
} from './appetite.dto.js';
import { appetiteController } from './appetite.controller.js';

export const appetiteRouter: Router = Router();

appetiteRouter.use(authenticate);

appetiteRouter.get(
  '/',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR', 'CONSULTOR'),
  validateQuery(AppetiteQueryDto),
  (req, res, next) => appetiteController.findAll(req, res, next),
);

appetiteRouter.post(
  '/',
  requireRole('ADMIN', 'GERENTE'),
  validate(CreateAppetiteDto),
  (req, res, next) => appetiteController.create(req, res, next),
);

// COSO ERM — comparación informativa por cliente (antes de /:id genérico)
appetiteRouter.get(
  '/:clientId/comparison',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR', 'CONSULTOR'),
  requireClientAccess('clientId'),
  (req, res, next) => appetiteController.comparison(req, res, next),
);

appetiteRouter.get(
  '/:id',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR', 'CONSULTOR'),
  (req, res, next) => appetiteController.findById(req, res, next),
);

appetiteRouter.patch(
  '/:id',
  requireRole('ADMIN', 'GERENTE'),
  validate(UpdateAppetiteDto),
  (req, res, next) => appetiteController.update(req, res, next),
);

appetiteRouter.delete(
  '/:id',
  requireRole('ADMIN', 'GERENTE'),
  (req, res, next) => appetiteController.delete(req, res, next),
);
