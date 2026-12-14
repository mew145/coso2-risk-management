import { Router } from 'express';
import { authenticate } from '../../middleware/auth.middleware.js';
import { requireRole } from '../../middleware/rbac.middleware.js';
import { validate } from '../../middleware/validation.middleware.js';
import { expertAdminController as ctrl } from './expert-admin.controller.js';
import {
  UpsertMFDto,
  UpsertOutputMFDto,
  CreateRuleDto,
  UpdateRuleDto,
  UpsertEngineConfigDto,
  CreateRecommendationRuleDto,
  UpdateRecommendationRuleDto,
} from './expert-admin.dto.js';

export const expertAdminRouter: Router = Router();

expertAdminRouter.use(authenticate);
expertAdminRouter.use(requireRole('ADMIN'));

// Factor MFs
expertAdminRouter.get('/mfs/factor/:factorId', (req, res, next) => ctrl.getMFsByFactor(req, res, next));
expertAdminRouter.put('/mfs/factor', validate(UpsertMFDto), (req, res, next) => ctrl.upsertMF(req, res, next));

// Component Output MFs
expertAdminRouter.get('/output-mfs/component/:componentId', (req, res, next) => ctrl.getOutputMFsByComponent(req, res, next));
expertAdminRouter.put('/output-mfs/component', validate(UpsertOutputMFDto), (req, res, next) => ctrl.upsertOutputMF(req, res, next));

// Fuzzy Rules
expertAdminRouter.get('/rules/generic', (req, res, next) => ctrl.getGenericRules(req, res, next));
expertAdminRouter.get('/rules/component/:componentId', (req, res, next) => ctrl.getRulesByComponent(req, res, next));
expertAdminRouter.post('/rules', validate(CreateRuleDto), (req, res, next) => ctrl.createRule(req, res, next));
expertAdminRouter.put('/rules/:id', validate(UpdateRuleDto), (req, res, next) => ctrl.updateRule(req, res, next));
expertAdminRouter.delete('/rules/:id', (req, res, next) => ctrl.deleteRule(req, res, next));

// Engine Config
expertAdminRouter.get('/config/component/:componentId', (req, res, next) => ctrl.getEngineConfig(req, res, next));
expertAdminRouter.put('/config', validate(UpsertEngineConfigDto), (req, res, next) => ctrl.upsertEngineConfig(req, res, next));

// Recommendation Rules
expertAdminRouter.get('/production-rules', (req, res) => ctrl.getProductionRules(req, res));
expertAdminRouter.get('/rec-rules', (req, res, next) => ctrl.getAllRecommendationRules(req, res, next));
expertAdminRouter.post('/rec-rules', validate(CreateRecommendationRuleDto), (req, res, next) => ctrl.createRecommendationRule(req, res, next));
expertAdminRouter.put('/rec-rules/:id', validate(UpdateRecommendationRuleDto), (req, res, next) => ctrl.updateRecommendationRule(req, res, next));
expertAdminRouter.delete('/rec-rules/:id', (req, res, next) => ctrl.deleteRecommendationRule(req, res, next));
