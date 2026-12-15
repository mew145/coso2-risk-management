// Placeholders:
//   __Resource__   PascalCase singular   (Risk)
//   __resource__   camelCase singular    (risk)
//
// Conventions:
//   - authenticate runs once via router.use, before any role guard.
//   - requireRole takes a varargs list of role strings exactly as in the Role enum.
//   - validate() for body, validateQuery() for query string.
//   - Each handler is wrapped in an arrow so the controller's `this` binding is preserved.

import { Router } from 'express';
import { authenticate } from '../../middleware/auth.middleware.js';
import { requireRole } from '../../middleware/rbac.middleware.js';
import { validate, validateQuery } from '../../middleware/validation.middleware.js';
import {
  Create__Resource__Dto,
  Update__Resource__Dto,
  __Resource__QueryDto,
} from './__resource__.dto.js';
import { __resource__Controller } from './__resource__.controller.js';

export const __resource__Router: Router = Router();

__resource__Router.use(authenticate);

// CUSTOMIZE: tighten the role lists per route based on the RBAC matrix.
// Default reads: ADMIN, GERENTE, SUPERVISOR, AUDITOR
// Default writes: ADMIN, GERENTE

__resource__Router.get(
  '/',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR'),
  validateQuery(__Resource__QueryDto),
  (req, res, next) => __resource__Controller.findAll(req, res, next),
);

__resource__Router.post(
  '/',
  requireRole('ADMIN', 'GERENTE'),
  validate(Create__Resource__Dto),
  (req, res, next) => __resource__Controller.create(req, res, next),
);

__resource__Router.get(
  '/:id',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR'),
  (req, res, next) => __resource__Controller.findById(req, res, next),
);

__resource__Router.put(
  '/:id',
  requireRole('ADMIN', 'GERENTE'),
  validate(Update__Resource__Dto),
  (req, res, next) => __resource__Controller.update(req, res, next),
);

__resource__Router.delete(
  '/:id',
  requireRole('ADMIN', 'GERENTE'),
  (req, res, next) => __resource__Controller.delete(req, res, next),
);
