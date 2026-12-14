import { Router } from 'express';
import { authenticate } from '../../middleware/auth.middleware.js';
import { requireRole } from '../../middleware/rbac.middleware.js';
import { validate, validateQuery } from '../../middleware/validation.middleware.js';
import { idempotency } from '../../middleware/idempotency.middleware.js';
import { CreateProjectDto, UpdateProjectDto, ChangeStatusDto, ChangeReportStageDto, AssignTeamDto, ProjectQueryDto } from './project.dto.js';
import { projectController } from './project.controller.js';

export const projectRouter: Router = Router();

projectRouter.use(authenticate);

projectRouter.get(
  '/',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR', 'CONSULTOR'),
  validateQuery(ProjectQueryDto),
  (req, res, next) => projectController.findAll(req, res, next),
);

projectRouter.post(
  '/',
  requireRole('ADMIN', 'GERENTE'),
  idempotency,
  validate(CreateProjectDto),
  (req, res, next) => projectController.create(req, res, next),
);

projectRouter.get(
  '/:id',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR', 'CONSULTOR'),
  (req, res, next) => projectController.findById(req, res, next),
);

projectRouter.put(
  '/:id',
  requireRole('ADMIN', 'GERENTE'),
  validate(UpdateProjectDto),
  (req, res, next) => projectController.update(req, res, next),
);

projectRouter.patch(
  '/:id/status',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR'),
  validate(ChangeStatusDto),
  (req, res, next) => projectController.changeStatus(req, res, next),
);

projectRouter.patch(
  '/:id/report-stage',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR'),
  validate(ChangeReportStageDto),
  (req, res, next) => projectController.changeReportStage(req, res, next),
);

projectRouter.get(
  '/:id/team',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR', 'CONSULTOR'),
  (req, res, next) => projectController.getTeam(req, res, next),
);

projectRouter.put(
  '/:id/team',
  requireRole('ADMIN', 'GERENTE'),
  validate(AssignTeamDto),
  (req, res, next) => projectController.assignTeam(req, res, next),
);

projectRouter.delete(
  '/:id',
  requireRole('ADMIN', 'GERENTE'),
  (req, res, next) => projectController.delete(req, res, next),
);
