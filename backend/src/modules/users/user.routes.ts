import { Router } from 'express';
import { authenticate } from '../../middleware/auth.middleware.js';
import { requireRole } from '../../middleware/rbac.middleware.js';
import { validate, validateQuery } from '../../middleware/validation.middleware.js';
import { avatarUpload } from '../../config/storage.js';
import { CreateUserDto, UpdateUserDto, UpdateProfileDto, UpdateRoleDto, UserQueryDto, AssignableUsersQueryDto } from './user.dto.js';
import { userController } from './user.controller.js';

export const userRouter: Router = Router();

// All user routes require authentication
userRouter.use(authenticate);

// ── Profile routes (any authenticated user) — must be before /:id ───────

userRouter.get('/me', (req, res, next) =>
  userController.getMe(req, res, next),
);

userRouter.put('/me', validate(UpdateProfileDto), (req, res, next) =>
  userController.updateMe(req, res, next),
);

userRouter.post('/me/avatar', avatarUpload.single('avatar'), (req, res, next) =>
  userController.uploadAvatar(req, res, next),
);

// GDPR data export (derecho de acceso). Cualquier user su propia data.
userRouter.get('/me/export', (req, res, next) =>
  userController.exportMyData(req, res, next),
);

// ── Usuarios asignables (selectores de equipo/auditor) — must be before /:id ──
userRouter.get(
  '/assignable',
  requireRole('ADMIN', 'GERENTE', 'SUPERVISOR'),
  validateQuery(AssignableUsersQueryDto),
  (req, res, next) => userController.findAssignable(req, res, next),
);

// ── Admin-only routes ──────────────────────────────────────────────────

userRouter.get('/', requireRole('ADMIN'), validateQuery(UserQueryDto), (req, res, next) =>
  userController.findAll(req, res, next),
);

userRouter.post('/', requireRole('ADMIN'), validate(CreateUserDto), (req, res, next) =>
  userController.create(req, res, next),
);

userRouter.get('/:id', requireRole('ADMIN'), (req, res, next) =>
  userController.findById(req, res, next),
);

userRouter.put('/:id', requireRole('ADMIN'), validate(UpdateUserDto), (req, res, next) =>
  userController.update(req, res, next),
);

userRouter.patch('/:id/role', requireRole('ADMIN'), validate(UpdateRoleDto), (req, res, next) =>
  userController.updateRole(req, res, next),
);

userRouter.delete('/:id', requireRole('ADMIN'), (req, res, next) =>
  userController.deactivate(req, res, next),
);
