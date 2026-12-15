import { Router } from 'express';
import { authenticate } from '../../middleware/auth.middleware.js';
import { requireRole } from '../../middleware/rbac.middleware.js';
import { validate, validateQuery } from '../../middleware/validation.middleware.js';
import { idempotency } from '../../middleware/idempotency.middleware.js';
import {
  CreateKRIDto,
  UpdateKRIDto,
  KRIQueryDto,
  RecordMeasurementDto,
  HistoryQueryDto,
} from './kri.dto.js';
import { kriController } from './kri.controller.js';

export const kriRouter: Router = Router();

kriRouter.use(authenticate);

kriRouter.get(
  '/',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR', 'CONSULTOR'),
  validateQuery(KRIQueryDto),
  (req, res, next) => kriController.findAll(req, res, next),
);

kriRouter.post(
  '/',
  requireRole('ADMIN', 'GERENTE'),
  idempotency,
  validate(CreateKRIDto),
  (req, res, next) => kriController.create(req, res, next),
);

// /stats debe ir ANTES de /:id para no ser capturado como id
kriRouter.get(
  '/stats',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR', 'CONSULTOR'),
  (req, res, next) => kriController.stats(req, res, next),
);

kriRouter.get(
  '/:id',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR', 'CONSULTOR'),
  (req, res, next) => kriController.findById(req, res, next),
);

kriRouter.put(
  '/:id',
  requireRole('ADMIN', 'GERENTE'),
  validate(UpdateKRIDto),
  (req, res, next) => kriController.update(req, res, next),
);

kriRouter.delete(
  '/:id',
  requireRole('ADMIN', 'GERENTE'),
  (req, res, next) => kriController.delete(req, res, next),
);

// Mediciones (nested)
kriRouter.post(
  '/:id/measurements',
  requireRole('ADMIN', 'GERENTE', 'AUDITOR'),
  validate(RecordMeasurementDto),
  (req, res, next) => kriController.recordMeasurement(req, res, next),
);

kriRouter.get(
  '/:id/history',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR', 'CONSULTOR'),
  validateQuery(HistoryQueryDto),
  (req, res, next) => kriController.history(req, res, next),
);
