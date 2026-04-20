import { Router } from 'express';
import { authenticate } from '../../middleware/auth.middleware.js';
import { requireRole } from '../../middleware/rbac.middleware.js';
import { validate, validateQuery } from '../../middleware/validation.middleware.js';
import { CreateUserDto, UpdateUserDto, UpdateProfileDto, UpdateRoleDto, UserQueryDto } from './user.dto.js';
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
