import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('../config/prisma.js', () => ({
  prisma: {
    user: { findUnique: vi.fn() },
    notificationPreference: { findUnique: vi.fn(), findMany: vi.fn(), upsert: vi.fn() },
    notification: { create: vi.fn() },
  },
}));

vi.mock('../shared/utils/email.js', () => ({
  sendEmail: vi.fn().mockResolvedValue({ success: true }),
  buildNotificationEmail: vi.fn().mockReturnValue({ subject: 'S', html: '<p>H</p>' }),
}));

import { NotificationService } from '../modules/notifications/notification.service.js';
import { prisma } from '../config/prisma.js';
import { sendEmail } from '../shared/utils/email.js';

const USER = 'u1';
const activeVerified = { email: 'a@b.co', emailVerified: new Date(), isActive: true, deletedAt: null };

describe('NotificationService.notifyUser', () => {
  let svc: NotificationService;

  beforeEach(() => {
    vi.clearAllMocks();
    svc = new NotificationService();
    vi.mocked(prisma.notification.create).mockResolvedValue({ id: 'n1' } as never);
  });

  it('no notifica si el usuario está inactivo o eliminado', async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ ...activeVerified, isActive: false } as never);
    vi.mocked(prisma.notificationPreference.findUnique).mockResolvedValue(null as never);

    const r = await svc.notifyUser(USER, 'X', 't', 'm');
    expect(r).toEqual({ inAppNotificationId: null, emailSent: false });
    expect(prisma.notification.create).not.toHaveBeenCalled();
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it('por defecto (sin preferencia) usa ambos canales', async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue(activeVerified as never);
    vi.mocked(prisma.notificationPreference.findUnique).mockResolvedValue(null as never);

    const r = await svc.notifyUser(USER, 'X', 't', 'm');
    expect(prisma.notification.create).toHaveBeenCalledTimes(1);
    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(r).toEqual({ inAppNotificationId: 'n1', emailSent: true });
  });

  it('respeta preferencia que desactiva el email', async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue(activeVerified as never);
    vi.mocked(prisma.notificationPreference.findUnique).mockResolvedValue(
      { inAppEnabled: true, emailEnabled: false } as never,
    );

    const r = await svc.notifyUser(USER, 'X', 't', 'm');
    expect(prisma.notification.create).toHaveBeenCalledTimes(1);
    expect(sendEmail).not.toHaveBeenCalled();
    expect(r.emailSent).toBe(false);
  });

  it('no envía email si el correo no está verificado', async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue(
      { ...activeVerified, emailVerified: null } as never,
    );
    vi.mocked(prisma.notificationPreference.findUnique).mockResolvedValue(null as never);

    await svc.notifyUser(USER, 'X', 't', 'm');
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it('forceChannels override las preferencias (email obligatorio)', async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue(activeVerified as never);
    vi.mocked(prisma.notificationPreference.findUnique).mockResolvedValue(
      { inAppEnabled: false, emailEnabled: false } as never,
    );

    const r = await svc.notifyUser(USER, 'X', 't', 'm', undefined, {
      forceChannels: { inApp: false, email: true },
    });
    expect(prisma.notification.create).not.toHaveBeenCalled();
    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(r.emailSent).toBe(true);
  });
});

describe('NotificationService.upsertPreference', () => {
  it('crea/actualiza y devuelve los canales', async () => {
    const svc = new NotificationService();
    vi.mocked(prisma.notificationPreference.upsert).mockResolvedValue(
      { eventType: 'KRI_ALERT', inAppEnabled: true, emailEnabled: false } as never,
    );

    const r = await svc.upsertPreference(USER, 'KRI_ALERT', { emailEnabled: false });
    expect(r).toEqual({ eventType: 'KRI_ALERT', inAppEnabled: true, emailEnabled: false });
    expect(prisma.notificationPreference.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId_eventType: { userId: USER, eventType: 'KRI_ALERT' } },
      }),
    );
  });
});
