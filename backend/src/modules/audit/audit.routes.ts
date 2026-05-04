import { Router } from 'express';
import { authenticate } from '../../middleware/auth.middleware.js';
import { requireRole } from '../../middleware/rbac.middleware.js';
import { validateQuery } from '../../middleware/validation.middleware.js';
import { AuditLogQueryDto } from './audit.dto.js';
import { auditLogController } from './audit.controller.js';

export const auditRouter: Router = Router();

auditRouter.use(authenticate);

auditRouter.get(
  '/',
  requireRole('ADMIN', 'GERENTE'),
  validateQuery(AuditLogQueryDto),
  (req, res, next) => auditLogController.findAll(req, res, next),
);

auditRouter.get(
  '/:id',
  requireRole('ADMIN', 'GERENTE'),
  (req, res, next) => auditLogController.findById(req, res, next),
);
