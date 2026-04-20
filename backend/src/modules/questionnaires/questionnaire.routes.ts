import { Router } from 'express';
import { authenticate } from '../../middleware/auth.middleware.js';
import { requireRole } from '../../middleware/rbac.middleware.js';
import { validate, validateQuery } from '../../middleware/validation.middleware.js';
import { questionnaireController } from './questionnaire.controller.js';
import { instanceController } from './instance.controller.js';
import {
  CreateInstanceDto,
  UpdateResponseDto,
  ChangeInstanceStatusDto,
  InstanceQueryDto,
} from './instance.dto.js';

export const questionnaireRouter: Router = Router();

questionnaireRouter.use(authenticate);

questionnaireRouter.get(
  '/templates',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR'),
  (req, res, next) => questionnaireController.list(req, res, next),
);

questionnaireRouter.get(
  '/templates/:formCode',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR'),
  (req, res, next) => questionnaireController.detail(req, res, next),
);

questionnaireRouter.post(
  '/instances',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR'),
  validate(CreateInstanceDto),
  (req, res, next) => instanceController.create(req, res, next),
);

questionnaireRouter.get(
  '/instances',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR'),
  validateQuery(InstanceQueryDto),
  (req, res, next) => instanceController.list(req, res, next),
);

questionnaireRouter.get(
  '/instances/:id',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR'),
  (req, res, next) => instanceController.detail(req, res, next),
);

questionnaireRouter.put(
  '/instances/:id/responses/:mainQuestionId',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR'),
  validate(UpdateResponseDto),
  (req, res, next) => instanceController.updateResponse(req, res, next),
);

questionnaireRouter.patch(
  '/instances/:id/status',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR'),
  validate(ChangeInstanceStatusDto),
  (req, res, next) => instanceController.changeStatus(req, res, next),
);
