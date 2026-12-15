import type { NextFunction, Request, Response } from 'express';
import { successResponse } from '../../shared/dto/response.dto.js';
import { notificationService } from './notification.service.js';
import type { JwtPayload } from '../../middleware/auth.middleware.js';
import type { NotificationQueryInput } from './notification.dto.js';

export class NotificationController {
  async list(req: Request, res: Response, next: NextFunction) {
    try {
      const { userId } = req.user as unknown as JwtPayload;
      const rawLimit = Array.isArray(req.query.limit) ? req.query.limit[0] : req.query.limit;
      const rawUnread = Array.isArray(req.query.unreadOnly) ? req.query.unreadOnly[0] : req.query.unreadOnly;
      const query: NotificationQueryInput = {
        limit: rawLimit ? Number(rawLimit) : 50,
        unreadOnly: rawUnread === 'true',
      };
      const result = await notificationService.list(userId, query);
      res.json(successResponse(result, 'Notificaciones obtenidas'));
    } catch (err) { next(err); }
  }

  async markRead(req: Request, res: Response, next: NextFunction) {
    try {
      const { userId } = req.user as unknown as JwtPayload;
      const notif = await notificationService.markRead(req.params['id'] as string, userId);
      res.json(successResponse(notif, 'Notificación marcada como leída'));
    } catch (err) { next(err); }
  }

  async markAllRead(req: Request, res: Response, next: NextFunction) {
    try {
      const { userId } = req.user as unknown as JwtPayload;
      await notificationService.markAllRead(userId);
      res.json(successResponse(null, 'Notificaciones marcadas como leídas'));
    } catch (err) { next(err); }
  }

  async remove(req: Request, res: Response, next: NextFunction) {
    try {
      const { userId } = req.user as unknown as JwtPayload;
      const ip = Array.isArray(req.ip) ? req.ip[0] : req.ip;
      await notificationService.deleteNotification(req.params['id'] as string, userId, ip);
      res.json(successResponse(null, 'Notificación eliminada'));
    } catch (err) { next(err); }
  }

  async listPreferences(req: Request, res: Response, next: NextFunction) {
    try {
      const { userId } = req.user as unknown as JwtPayload;
      const prefs = await notificationService.listPreferences(userId);
      res.json(successResponse(prefs, 'Preferencias obtenidas'));
    } catch (err) { next(err); }
  }

  async upsertPreference(req: Request, res: Response, next: NextFunction) {
    try {
      const { userId } = req.user as unknown as JwtPayload;
      const eventType = req.params['eventType'] as string;
      const { inAppEnabled, emailEnabled } = req.body as {
        inAppEnabled?: boolean;
        emailEnabled?: boolean;
      };
      const pref = await notificationService.upsertPreference(userId, eventType, {
        inAppEnabled,
        emailEnabled,
      });
      res.json(successResponse(pref, 'Preferencia actualizada'));
    } catch (err) { next(err); }
  }
}

export const notificationController = new NotificationController();
