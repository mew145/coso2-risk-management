import { Router } from 'express';
import { authenticate } from '../../middleware/auth.middleware.js';
import { requireRole } from '../../middleware/rbac.middleware.js';
import { validate, validateQuery } from '../../middleware/validation.middleware.js';
import {
  CreateReportTemplateDto,
  UpdateReportTemplateDto,
  ReportTemplateQueryDto,
  RenderInlineDto,
  RenderSavedDto,
} from './report-template.dto.js';
import { reportTemplateController as c } from './report-template.controller.js';

export const reportTemplateRouter: Router = Router();

reportTemplateRouter.use(authenticate);

const R = requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR');

// Estáticas antes de /:id
reportTemplateRouter.get('/metrics', R, (req, res, next) => c.catalog(req, res, next));
reportTemplateRouter.get('/metric-data', R, (req, res, next) => c.metricData(req, res, next));
reportTemplateRouter.post('/render.pdf', R, validate(RenderInlineDto), (req, res, next) => c.renderInline(req, res, next));

reportTemplateRouter.get('/', R, validateQuery(ReportTemplateQueryDto), (req, res, next) => c.list(req, res, next));
reportTemplateRouter.post('/', R, validate(CreateReportTemplateDto), (req, res, next) => c.create(req, res, next));
reportTemplateRouter.get('/:id', R, (req, res, next) => c.getById(req, res, next));
reportTemplateRouter.patch('/:id', R, validate(UpdateReportTemplateDto), (req, res, next) => c.update(req, res, next));
reportTemplateRouter.delete('/:id', R, (req, res, next) => c.remove(req, res, next));
reportTemplateRouter.post('/:id/render.pdf', R, validate(RenderSavedDto), (req, res, next) => c.renderSaved(req, res, next));
