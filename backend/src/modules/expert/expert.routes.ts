import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middleware/validation.middleware.js';
import { authenticate } from '../../middleware/auth.middleware.js';
import { requireRole } from '../../middleware/rbac.middleware.js';
import { expertController } from './expert.controller.js';

export const SensitivityDto = z.object({
  factorId: z.string().uuid({ message: 'factorId debe ser un UUID válido' }),
  delta: z.number({ message: 'delta debe ser numérico' })
    .min(-1, { message: 'delta debe estar entre -1 y 1' })
    .max(1, { message: 'delta debe estar entre -1 y 1' }),
});
export type SensitivityInput = z.infer<typeof SensitivityDto>;

export const expertRouter: Router = Router();

expertRouter.use(authenticate);

expertRouter.post(
  '/instances/:id/diagnose',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR'),
  (req, res, next) => expertController.diagnose(req, res, next),
);

expertRouter.get(
  '/instances/:id/diagnosis',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR', 'CONSULTOR'),
  (req, res, next) => expertController.getLatest(req, res, next),
);

expertRouter.post(
  '/instances/:id/sensitivity',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR', 'AUDITOR'),
  validate(SensitivityDto),
  (req, res, next) => expertController.sensitivity(req, res, next),
);
