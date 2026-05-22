import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth.middleware.js';
import { requireRole } from '../../middleware/rbac.middleware.js';
import { validate } from '../../middleware/validation.middleware.js';
import { reportRateLimiter } from '../../middleware/rateLimiter.middleware.js';
import { reportController } from './report.controller.js';

const ConsolidatedReportDto = z.object({
  projectIds: z.array(z.string().uuid()).min(1, 'Seleccione al menos un proyecto').max(20, 'Máximo 20 proyectos'),
});

export const reportRouter: Router = Router();

reportRouter.use(authenticate);
reportRouter.use(reportRateLimiter);

reportRouter.get(
  '/instances/:id/diagnosis.pdf',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR'),
  (req, res, next) => reportController.diagnosisPdf(req, res, next),
);

reportRouter.get(
  '/instances/:id/responses.xlsx',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR'),
  (req, res, next) => reportController.responsesXlsx(req, res, next),
);

reportRouter.get(
  '/projects/:id/risks.xlsx',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR'),
  (req, res, next) => reportController.risksXlsx(req, res, next),
);

reportRouter.get(
  '/projects/:id/executive-summary.pdf',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR'),
  (req, res, next) => reportController.executiveSummaryPdf(req, res, next),
);

reportRouter.post(
  '/consolidated.pdf',
  requireRole('ADMIN', 'GERENTE'),
  validate(ConsolidatedReportDto),
  (req, res, next) => reportController.consolidatedPdf(req, res, next),
);
