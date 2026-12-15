import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth.middleware.js';
import { requireRole } from '../../middleware/rbac.middleware.js';
import { validate } from '../../middleware/validation.middleware.js';
import { reportRateLimiter } from '../../middleware/rateLimiter.middleware.js';
import { reportController } from './report.controller.js';
import {
  requireProjectAccess,
  requireInstanceAccess,
  requireClientAccess,
  requireReportStageFor,
} from '../../middleware/access.middleware.js';

/*
 * RBAC CONSULTOR (NAG 224 confidencialidad de papeles de trabajo + ISA 230 / ISQM 1):
 * - SIN planillas de papeles de trabajo (planilla-disenio/funcionamiento.xlsx, responses.xlsx).
 * - diagnosis.pdf solo de instancias de proyectos asignados.
 * - Informes CGR ejecutivo/analítico solo con reportStage ≥ INFORME_REVISADO.
 */

const ConsolidatedReportDto = z.object({
  projectIds: z.array(z.string().uuid()).min(1, 'Seleccione al menos un proyecto').max(20, 'Máximo 20 proyectos'),
});

export const reportRouter: Router = Router();

reportRouter.use(authenticate);
reportRouter.use(reportRateLimiter);

// Historial de informes emitidos (versionado + checksum)
reportRouter.get(
  '/history',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR'),
  (req, res, next) => reportController.history(req, res, next),
);

reportRouter.get(
  '/history/:id/download',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR'),
  (req, res, next) => reportController.downloadHistory(req, res, next),
);

reportRouter.get(
  '/instances/:id/diagnosis.pdf',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR', 'CONSULTOR'),
  requireInstanceAccess(),
  (req, res, next) => reportController.diagnosisPdf(req, res, next),
);

reportRouter.get(
  '/instances/:id/responses.xlsx',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR'),
  requireInstanceAccess(),
  (req, res, next) => reportController.responsesXlsx(req, res, next),
);

reportRouter.get(
  '/projects/:id/risks.xlsx',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR'),
  requireProjectAccess(),
  (req, res, next) => reportController.risksXlsx(req, res, next),
);

reportRouter.get(
  '/projects/:id/executive-summary.pdf',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR'),
  requireProjectAccess(),
  (req, res, next) => reportController.executiveSummaryPdf(req, res, next),
);

// Reportes estadísticos (gráficas ECharts SSR)
reportRouter.get(
  '/projects/:id/madurez-coso.pdf',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR'),
  requireProjectAccess(),
  (req, res, next) => reportController.madurezCosoPdf(req, res, next),
);

reportRouter.get(
  '/projects/:id/mapa-riesgos.pdf',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR'),
  requireProjectAccess(),
  (req, res, next) => reportController.mapaRiesgosPdf(req, res, next),
);

reportRouter.get(
  '/projects/:id/tablero-kri.pdf',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR'),
  requireProjectAccess(),
  (req, res, next) => reportController.tableroKriPdf(req, res, next),
);

reportRouter.get(
  '/projects/:id/deficiencias-cgr.pdf',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR'),
  requireProjectAccess(),
  (req, res, next) => reportController.deficienciasCgrPdf(req, res, next),
);

reportRouter.get(
  '/projects/:id/ejecutivo-visual.pdf',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR'),
  requireProjectAccess(),
  (req, res, next) => reportController.ejecutivoVisualPdf(req, res, next),
);

reportRouter.get(
  '/projects/:id/cobertura-avance.pdf',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR'),
  requireProjectAccess(),
  (req, res, next) => reportController.coberturaAvancePdf(req, res, next),
);

reportRouter.get(
  '/clients/:id/evolucion.pdf',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR'),
  requireClientAccess(),
  (req, res, next) => reportController.evolucionClientePdf(req, res, next),
);

reportRouter.post(
  '/comparativo-portafolio.pdf',
  requireRole('ADMIN', 'GERENTE'),
  validate(ConsolidatedReportDto),
  (req, res, next) => reportController.comparativoPortafolioPdf(req, res, next),
);

// CGR Informe Ejecutivo oficial — G/CE-018 v2 § 7.2.1
reportRouter.get(
  '/projects/:id/cgr-executive.pdf',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'CONSULTOR'),
  requireProjectAccess(),
  requireReportStageFor('INFORME_REVISADO'),
  (req, res, next) => reportController.cgrExecutivePdf(req, res, next),
);

// CGR Informe Analítico oficial — G/CE-018 v2 § 7.2.2
reportRouter.get(
  '/projects/:id/cgr-analytical.pdf',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'CONSULTOR'),
  requireProjectAccess(),
  requireReportStageFor('INFORME_REVISADO'),
  (req, res, next) => reportController.cgrAnalyticalPdf(req, res, next),
);

// CGR Planillas — G/CE-018 v2 § 6.3
reportRouter.get(
  '/projects/:id/planilla-disenio.xlsx',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR'),
  requireProjectAccess(),
  (req, res, next) => reportController.planillaDisenio(req, res, next),
);

reportRouter.get(
  '/projects/:id/planilla-funcionamiento.xlsx',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR'),
  requireProjectAccess(),
  (req, res, next) => reportController.planillaFuncionamiento(req, res, next),
);

reportRouter.post(
  '/consolidated.pdf',
  requireRole('ADMIN', 'GERENTE'),
  validate(ConsolidatedReportDto),
  (req, res, next) => reportController.consolidatedPdf(req, res, next),
);
