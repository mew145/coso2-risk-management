import { Router } from 'express';
import { authenticate } from '../../middleware/auth.middleware.js';
import { validateQuery } from '../../middleware/validation.middleware.js';
import { notificationController } from './notification.controller.js';
import { NotificationQueryDto } from './notification.dto.js';

export const notificationRouter: Router = Router();

notificationRouter.use(authenticate);

notificationRouter.get(
  '/',
  validateQuery(NotificationQueryDto),
  (req, res, next) => notificationController.list(req, res, next),
);

notificationRouter.patch(
  '/:id/read',
  (req, res, next) => notificationController.markRead(req, res, next),
);

notificationRouter.patch(
  '/read-all',
  (req, res, next) => notificationController.markAllRead(req, res, next),
);

// Preferencias por evento (in-app/email). Static path antes que /:id para evitar shadow
notificationRouter.get(
  '/preferences',
  (req, res, next) => notificationController.listPreferences(req, res, next),
);

notificationRouter.put(
  '/preferences/:eventType',
  (req, res, next) => notificationController.upsertPreference(req, res, next),
);

notificationRouter.delete(
  '/:id',
  (req, res, next) => notificationController.remove(req, res, next),
);
