import { Router } from 'express';
import { authenticate } from '../../middleware/auth.middleware.js';
import { requireRole } from '../../middleware/rbac.middleware.js';
import { validate, validateQuery } from '../../middleware/validation.middleware.js';
import {
  CreateObjectiveDto,
  UpdateObjectiveDto,
  ObjectiveQueryDto,
} from './objective.dto.js';
import { objectiveController } from './objective.controller.js';

export const objectiveRouter: Router = Router();

objectiveRouter.use(authenticate);

objectiveRouter.get(
  '/',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR', 'CONSULTOR'),
  validateQuery(ObjectiveQueryDto),
  (req, res, next) => objectiveController.findAll(req, res, next),
);

objectiveRouter.post(
  '/',
  requireRole('ADMIN', 'GERENTE'),
  validate(CreateObjectiveDto),
  (req, res, next) => objectiveController.create(req, res, next),
);

objectiveRouter.get(
  '/:id',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR', 'CONSULTOR'),
  (req, res, next) => objectiveController.findById(req, res, next),
);

objectiveRouter.patch(
  '/:id',
  requireRole('ADMIN', 'GERENTE'),
  validate(UpdateObjectiveDto),
  (req, res, next) => objectiveController.update(req, res, next),
);

objectiveRouter.delete(
  '/:id',
  requireRole('ADMIN', 'GERENTE'),
  (req, res, next) => objectiveController.delete(req, res, next),
);
