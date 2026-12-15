import { prisma } from '../../config/prisma.js';
import { AppError } from '../../shared/errors/appError.js';
import { sendEmail, buildNotificationEmail } from '../../shared/utils/email.js';
import { logger } from '../../shared/utils/logger.js';
import { writeAuditLog } from '../../shared/utils/audit.js';
import type { NotificationQueryInput } from './notification.dto.js';

export interface NotifyOptions {
  /** URL del recurso para botón en email */
  actionUrl?: string;
  /** Label del botón */
  actionLabel?: string;
  /** Forzar canal específico ignorando preferencias (ej. password reset = email obligatorio) */
  forceChannels?: { inApp?: boolean; email?: boolean };
}

const notifSelect = {
  id: true,
  type: true,
  title: true,
  message: true,
  isRead: true,
  metadata: true,
  createdAt: true,
} as const;

export class NotificationService {
  async list(userId: string, query: NotificationQueryInput) {
    const where: Record<string, unknown> = { userId };
    if (query.unreadOnly) where.isRead = false;

    const notifications = await prisma.notification.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: query.limit,
      select: notifSelect,
    });

    const unreadCount = await prisma.notification.count({ where: { userId, isRead: false } });

    return { notifications, unreadCount };
  }

  async markRead(id: string, userId: string) {
    const notif = await prisma.notification.findUnique({ where: { id } });
    if (!notif || notif.userId !== userId) throw AppError.notFound('Notificación no encontrada');

    return prisma.notification.update({
      where: { id },
      data: { isRead: true },
      select: notifSelect,
    });
  }

  async markAllRead(userId: string) {
    await prisma.notification.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true },
    });
  }

  async deleteNotification(id: string, userId: string, ipAddress?: string) {
    const notif = await prisma.notification.findUnique({ where: { id } });
    if (!notif || notif.userId !== userId) throw AppError.notFound('Notificación no encontrada');

    // Borrado + AuditLog atómicos
    await prisma.$transaction(async (tx) => {
      await tx.notification.delete({ where: { id } });
      await writeAuditLog(
        {
          userId,
          action: 'DELETE',
          entityType: 'Notification',
          entityId: id,
          previousValues: { type: notif.type, title: notif.title, isRead: notif.isRead },
          ipAddress: ipAddress ?? null,
        },
        { tx },
      );
    });
  }

  async createForUser(
    userId: string,
    type: string,
    title: string,
    message: string,
    metadata?: Record<string, unknown>,
  ) {
    return prisma.notification.create({
      data: { userId, type, title, message, metadata: metadata ? JSON.parse(JSON.stringify(metadata)) : undefined },
      select: notifSelect,
    });
  }

  /**
   * Multi-channel notification respetando preferencias del usuario.
   * - Lee NotificationPreference para (userId, eventType=type). Default true en ambos canales.
   * - Crea Notification in-app si inAppEnabled.
   * - Envía email si emailEnabled + user tiene email verificado.
   * Cada canal falla independiente: si email falla, in-app sigue.
   */
  async notifyUser(
    userId: string,
    type: string,
    title: string,
    message: string,
    metadata?: Record<string, unknown>,
    options?: NotifyOptions,
  ): Promise<{ inAppNotificationId: string | null; emailSent: boolean }> {
    const [user, pref] = await Promise.all([
      prisma.user.findUnique({
        where: { id: userId },
        select: { email: true, emailVerified: true, isActive: true, deletedAt: true },
      }),
      prisma.notificationPreference.findUnique({
        where: { userId_eventType: { userId, eventType: type } },
      }),
    ]);

    if (!user || !user.isActive || user.deletedAt) {
      return { inAppNotificationId: null, emailSent: false };
    }

    const inAppEnabled = options?.forceChannels?.inApp ?? pref?.inAppEnabled ?? true;
    const emailEnabled = options?.forceChannels?.email ?? pref?.emailEnabled ?? true;

    let inAppId: string | null = null;
    if (inAppEnabled) {
      try {
        const notif = await this.createForUser(userId, type, title, message, metadata);
        inAppId = notif.id;
      } catch (err) {
        logger.error('notifyUser: in-app create failed', {
          userId, type, error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    let emailSent = false;
    if (emailEnabled && user.emailVerified) {
      try {
        const { subject, html } = buildNotificationEmail(
          title, message, options?.actionUrl, options?.actionLabel,
        );
        const result = await sendEmail({ to: user.email, subject, html });
        emailSent = result.success;
      } catch (err) {
        logger.error('notifyUser: email send failed', {
          userId, type, error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    return { inAppNotificationId: inAppId, emailSent };
  }

  // ── Preferences CRUD ───────────────────────────────────────────────────────

  async listPreferences(userId: string) {
    return prisma.notificationPreference.findMany({
      where: { userId },
      select: { eventType: true, inAppEnabled: true, emailEnabled: true },
      orderBy: { eventType: 'asc' },
    });
  }

  async upsertPreference(
    userId: string,
    eventType: string,
    channels: { inAppEnabled?: boolean; emailEnabled?: boolean },
  ) {
    return prisma.notificationPreference.upsert({
      where: { userId_eventType: { userId, eventType } },
      create: {
        userId,
        eventType,
        inAppEnabled: channels.inAppEnabled ?? true,
        emailEnabled: channels.emailEnabled ?? true,
      },
      update: {
        ...(channels.inAppEnabled !== undefined && { inAppEnabled: channels.inAppEnabled }),
        ...(channels.emailEnabled !== undefined && { emailEnabled: channels.emailEnabled }),
      },
      select: { eventType: true, inAppEnabled: true, emailEnabled: true },
    });
  }
}

export const notificationService = new NotificationService();
