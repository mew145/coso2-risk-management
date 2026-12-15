import { Router } from 'express';
import { authenticate } from '../../middleware/auth.middleware.js';
import { requireRole } from '../../middleware/rbac.middleware.js';
import { validateQuery } from '../../middleware/validation.middleware.js';
import { AuditLogQueryDto, AuditLogExportQueryDto, AuditStatsQueryDto, AuditEntityHistoryQueryDto } from './audit.dto.js';
import { auditLogController } from './audit.controller.js';

export const auditRouter: Router = Router();

auditRouter.use(authenticate);
const R = requireRole('ADMIN', 'GERENTE');

auditRouter.get('/', R, validateQuery(AuditLogQueryDto), (req, res, next) => auditLogController.findAll(req, res, next));
auditRouter.get('/export', R, validateQuery(AuditLogExportQueryDto), (req, res, next) => auditLogController.exportLogs(req, res, next));

// Estáticas antes de /:id
auditRouter.get('/verify', R, (req, res, next) => auditLogController.verify(req, res, next));
auditRouter.get('/stats', R, validateQuery(AuditStatsQueryDto), (req, res, next) => auditLogController.stats(req, res, next));
auditRouter.get('/entity/:entityType/:entityId', R, validateQuery(AuditEntityHistoryQueryDto), (req, res, next) => auditLogController.entityHistory(req, res, next));

auditRouter.get('/:id', R, (req, res, next) => auditLogController.findById(req, res, next));
