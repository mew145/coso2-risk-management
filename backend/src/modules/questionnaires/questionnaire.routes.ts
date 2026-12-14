import { Router } from 'express';
import { authenticate } from '../../middleware/auth.middleware.js';
import { requireRole } from '../../middleware/rbac.middleware.js';
import { validate, validateQuery } from '../../middleware/validation.middleware.js';
import { idempotency } from '../../middleware/idempotency.middleware.js';
import { planillaUpload } from '../../config/storage.js';
import { questionnaireController } from './questionnaire.controller.js';
import { instanceController } from './instance.controller.js';
import { templateAdminController as tac } from './template-admin.controller.js';
import {
  CreateInstanceDto,
  UpdateResponseDto,
  ChangeInstanceStatusDto,
  InstanceQueryDto,
  UpdateInstanceDueDateDto,
  ReopenInstanceDto,
} from './instance.dto.js';
import {
  CreateTemplateDto,
  UpdateTemplateDto,
  CreateComponentDto,
  UpdateComponentDto,
  CreateFactorDto,
  UpdateFactorDto,
  CreateQuestionDto,
  UpdateQuestionDto,
  CreateSubQuestionDto,
  UpdateSubQuestionDto,
} from './template-admin.dto.js';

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

// ── Autoría del catálogo COSO (templates) — ADMIN/GERENTE ──
const W = requireRole('ADMIN', 'GERENTE');

questionnaireRouter.post('/templates', W, validate(CreateTemplateDto), (req, res, next) => tac.createTemplate(req, res, next));
questionnaireRouter.put('/templates/:id', W, validate(UpdateTemplateDto), (req, res, next) => tac.updateTemplate(req, res, next));
questionnaireRouter.delete('/templates/:id', W, (req, res, next) => tac.deleteTemplate(req, res, next));

questionnaireRouter.post('/templates/:id/components', W, validate(CreateComponentDto), (req, res, next) => tac.createComponent(req, res, next));
questionnaireRouter.put('/components/:id', W, validate(UpdateComponentDto), (req, res, next) => tac.updateComponent(req, res, next));
questionnaireRouter.delete('/components/:id', W, (req, res, next) => tac.deleteComponent(req, res, next));

questionnaireRouter.post('/components/:id/factors', W, validate(CreateFactorDto), (req, res, next) => tac.createFactor(req, res, next));
questionnaireRouter.put('/factors/:id', W, validate(UpdateFactorDto), (req, res, next) => tac.updateFactor(req, res, next));
questionnaireRouter.delete('/factors/:id', W, (req, res, next) => tac.deleteFactor(req, res, next));

questionnaireRouter.post('/factors/:id/questions', W, validate(CreateQuestionDto), (req, res, next) => tac.createQuestion(req, res, next));
questionnaireRouter.put('/questions/:id', W, validate(UpdateQuestionDto), (req, res, next) => tac.updateQuestion(req, res, next));
questionnaireRouter.delete('/questions/:id', W, (req, res, next) => tac.deleteQuestion(req, res, next));

questionnaireRouter.post('/questions/:id/subquestions', W, validate(CreateSubQuestionDto), (req, res, next) => tac.createSubQuestion(req, res, next));
questionnaireRouter.put('/subquestions/:id', W, validate(UpdateSubQuestionDto), (req, res, next) => tac.updateSubQuestion(req, res, next));
questionnaireRouter.delete('/subquestions/:id', W, (req, res, next) => tac.deleteSubQuestion(req, res, next));

questionnaireRouter.post(
  '/instances',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR'),
  idempotency,
  validate(CreateInstanceDto),
  (req, res, next) => instanceController.create(req, res, next),
);

questionnaireRouter.get(
  '/instances',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR', 'CONSULTOR'),
  validateQuery(InstanceQueryDto),
  (req, res, next) => instanceController.list(req, res, next),
);

questionnaireRouter.get(
  '/instances/:id',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR', 'CONSULTOR'),
  (req, res, next) => instanceController.detail(req, res, next),
);

questionnaireRouter.put(
  '/instances/:id/responses/:mainQuestionId',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR'),
  validate(UpdateResponseDto),
  (req, res, next) => instanceController.updateResponse(req, res, next),
);

// Planilla Excel de respuestas: descarga para completar fuera de línea e importación (todo o nada)
questionnaireRouter.get(
  '/instances/:id/planilla.xlsx',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR'),
  (req, res, next) => instanceController.downloadTemplate(req, res, next),
);

questionnaireRouter.post(
  '/instances/:id/planilla',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR'),
  planillaUpload.single('file'),
  (req, res, next) => instanceController.importExcel(req, res, next),
);

// AUDITOR: solo EN_PROGRESO/OBSERVADO → PENDIENTE_REVISION de su propia instancia (validado en service)
questionnaireRouter.patch(
  '/instances/:id/status',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR'),
  validate(ChangeInstanceStatusDto),
  (req, res, next) => instanceController.changeStatus(req, res, next),
);

// ISA 230 ¶16 — reapertura excepcional de instancia APROBADO (solo ADMIN)
questionnaireRouter.post(
  '/instances/:id/reopen',
  requireRole('ADMIN'),
  validate(ReopenInstanceDto),
  (req, res, next) => instanceController.reopen(req, res, next),
);

questionnaireRouter.get(
  '/instances/:id/transitions',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR', 'CONSULTOR'),
  (req, res, next) => instanceController.getTransitions(req, res, next),
);

questionnaireRouter.patch(
  '/instances/:id/due-date',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR'),
  validate(UpdateInstanceDueDateDto),
  (req, res, next) => instanceController.updateDueDate(req, res, next),
);

questionnaireRouter.delete(
  '/instances/:id',
  requireRole('ADMIN', 'GERENTE'),
  (req, res, next) => instanceController.remove(req, res, next),
);
