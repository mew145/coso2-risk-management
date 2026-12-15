import { Router } from 'express';
import { authenticate } from '../../middleware/auth.middleware.js';
import { requireRole } from '../../middleware/rbac.middleware.js';
import { validate, validateQuery } from '../../middleware/validation.middleware.js';
import { idempotency } from '../../middleware/idempotency.middleware.js';
import { CreateClientDto, UpdateClientDto, ClientQueryDto } from './client.dto.js';
import { clientController } from './client.controller.js';

export const clientRouter: Router = Router();

clientRouter.use(authenticate);

clientRouter.get(
  '/',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR'),
  validateQuery(ClientQueryDto),
  (req, res, next) => clientController.findAll(req, res, next),
);

clientRouter.post(
  '/',
  requireRole('ADMIN', 'GERENTE'),
  idempotency,
  validate(CreateClientDto),
  (req, res, next) => clientController.create(req, res, next),
);

clientRouter.get(
  '/:id',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR'),
  (req, res, next) => clientController.findById(req, res, next),
);

clientRouter.get(
  '/:id/metrics',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR'),
  (req, res, next) => clientController.metrics(req, res, next),
);

clientRouter.put(
  '/:id',
  requireRole('ADMIN', 'GERENTE'),
  validate(UpdateClientDto),
  (req, res, next) => clientController.update(req, res, next),
);

clientRouter.delete(
  '/:id',
  requireRole('ADMIN', 'GERENTE'),
  (req, res, next) => clientController.delete(req, res, next),
);
