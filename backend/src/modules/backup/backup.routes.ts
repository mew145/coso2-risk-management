import { Router } from 'express';
import { authenticate } from '../../middleware/auth.middleware.js';
import { requireRole } from '../../middleware/rbac.middleware.js';
import { validateQuery } from '../../middleware/validation.middleware.js';
import { BackupQueryDto } from './backup.dto.js';
import { backupController } from './backup.controller.js';

export const backupRouter: Router = Router();

backupRouter.use(authenticate);

backupRouter.get(
  '/',
  requireRole('ADMIN'),
  validateQuery(BackupQueryDto),
  (req, res, next) => backupController.list(req, res, next),
);

backupRouter.post(
  '/run',
  requireRole('ADMIN'),
  (req, res, next) => backupController.run(req, res, next),
);
