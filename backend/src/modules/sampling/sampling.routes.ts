import { Router } from 'express';
import { authenticate } from '../../middleware/auth.middleware.js';
import { requireRole } from '../../middleware/rbac.middleware.js';
import { validate, validateQuery } from '../../middleware/validation.middleware.js';
import { samplingController } from './sampling.controller.js';
import {
  CreateSamplingDto,
  UpdateSamplingDto,
  SamplingQueryDto,
} from './sampling.dto.js';

export const samplingRouter: Router = Router();

samplingRouter.use(authenticate);

samplingRouter.get(
  '/',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR'),
  validateQuery(SamplingQueryDto),
  (req, res, next) => samplingController.list(req, res, next),
);

samplingRouter.get(
  '/instances/:instanceId',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR'),
  (req, res, next) => samplingController.listByInstance(req, res, next),
);

// AUDITOR incluido: documenta el muestreo de las pruebas de cumplimiento (G/CE-018 § 6.3).
// assertProjectAccess limita al auditor a sus proyectos asignados.
samplingRouter.post(
  '/',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR'),
  validate(CreateSamplingDto),
  (req, res, next) => samplingController.create(req, res, next),
);

samplingRouter.get(
  '/:id',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR'),
  (req, res, next) => samplingController.getById(req, res, next),
);

samplingRouter.put(
  '/:id',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR'),
  validate(UpdateSamplingDto),
  (req, res, next) => samplingController.update(req, res, next),
);

samplingRouter.delete(
  '/:id',
  requireRole('ADMIN', 'GERENTE'),
  (req, res, next) => samplingController.delete(req, res, next),
);
