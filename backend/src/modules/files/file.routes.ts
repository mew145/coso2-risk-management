import { Router } from 'express';
import { authenticate } from '../../middleware/auth.middleware.js';
import { requireRole } from '../../middleware/rbac.middleware.js';
import { validateQuery } from '../../middleware/validation.middleware.js';
import { uploadRateLimiter } from '../../middleware/rateLimiter.middleware.js';
import { evidenceUpload } from '../../config/storage.js';
import { fileController } from './file.controller.js';
import { FileQueryDto } from './file.dto.js';

export const fileRouter: Router = Router();

fileRouter.use(authenticate);

fileRouter.post(
  '/upload',
  uploadRateLimiter,
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR'),
  evidenceUpload.single('file'),
  (req, res, next) => fileController.upload(req, res, next),
);

fileRouter.get(
  '/',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR', 'CONSULTOR'),
  validateQuery(FileQueryDto),
  (req, res, next) => fileController.list(req, res, next),
);

fileRouter.get(
  '/:id/download',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR', 'CONSULTOR'),
  (req, res, next) => fileController.download(req, res, next),
);

fileRouter.delete(
  '/:id',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR'),
  (req, res, next) => fileController.remove(req, res, next),
);
