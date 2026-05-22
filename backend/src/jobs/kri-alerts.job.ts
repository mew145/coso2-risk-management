import { prisma } from '../config/prisma.js';
import { KRIStatus } from '../generated/prisma/client.js';
import { notificationService } from '../modules/notifications/notification.service.js';
import { getIO } from '../websocket/socket.js';
import { WS_EVENTS } from '../websocket/events.js';
import { logger } from '../shared/utils/logger.js';

// Días sin medición tras los cuales se considera "obsoleto"
const STALE_MEASUREMENT_DAYS = 7;

const FREQUENCY_DAYS: Record<string, number> = {
  DIARIA: 1,
  SEMANAL: 7,
  MENSUAL: 30,
  TRIMESTRAL: 90,
  ANUAL: 365,
};

/**
 * Job diario:
 * 1. KRIs activos en zona RED o YELLOW → notif a manager + supervisor del proyecto.
 *    Idempotencia: no duplicar si ya hay notif del mismo tipo hoy con el mismo kriId.
 * 2. KRIs sin medición reciente (según frequency) → notif al manager "sin medir".
 */
export async function runKriAlertsJob(): Promise<void> {
  const kris = await prisma.kRI.findMany({
    where: {
      deletedAt: null,
      isActive: true,
      project: { deletedAt: null, status: { notIn: ['CERRADO'] } },
    },
    select: {
      id: true,
      name: true,
      projectId: true,
      frequency: true,
      project: { select: { managerId: true, supervisorId: true, name: true } },
      history: {
        orderBy: { calculatedAt: 'desc' },
        take: 1,
        select: { value: true, status: true, calculatedAt: true },
      },
    },
  });

  const sinceMidnightUtc = new Date();
  sinceMidnightUtc.setUTCHours(0, 0, 0, 0);

  let redCount = 0;
  let yellowCount = 0;
  let staleCount = 0;

  for (const kri of kris) {
    const latest = kri.history[0];
    const recipients = Array.from(new Set([kri.project.managerId, kri.project.supervisorId]));

    if (latest) {
      const isAlert = latest.status === KRIStatus.RED || latest.status === KRIStatus.YELLOW;
      if (isAlert) {
        const alreadySent = await prisma.notification.findFirst({
          where: {
            type: 'KRI_ALERT',
            createdAt: { gte: sinceMidnightUtc },
            metadata: { path: ['kriId'], equals: kri.id },
          },
          select: { id: true },
        });
        if (!alreadySent) {
          const isRed = latest.status === KRIStatus.RED;
          if (isRed) redCount++;
          else yellowCount++;
          const statusLabel = isRed ? 'ROJO' : 'AMARILLO';
          const title = `KRI en zona ${statusLabel}`;
          const message = `"${kri.name}" (${kri.project.name}) valor ${latest.value}`;
          await notifyUsers(recipients, 'KRI_ALERT', title, message, { kriId: kri.id, status: latest.status });
        }
      }

      // Stale measurement check
      const expectedDays = FREQUENCY_DAYS[kri.frequency] ?? STALE_MEASUREMENT_DAYS;
      const daysSince = Math.floor((Date.now() - latest.calculatedAt.getTime()) / (1000 * 60 * 60 * 24));
      if (daysSince > expectedDays * 2) {
        const alreadySent = await prisma.notification.findFirst({
          where: {
            type: 'KRI_STALE',
            createdAt: { gte: sinceMidnightUtc },
            metadata: { path: ['kriId'], equals: kri.id },
          },
          select: { id: true },
        });
        if (!alreadySent) {
          staleCount++;
          const title = 'KRI sin medición reciente';
          const message = `"${kri.name}" lleva ${daysSince} días sin nueva medición (frecuencia ${kri.frequency})`;
          await notifyUsers(recipients, 'KRI_STALE', title, message, { kriId: kri.id, daysSince });
        }
      }
    } else {
      // Sin mediciones nunca
      const alreadySent = await prisma.notification.findFirst({
        where: {
          type: 'KRI_NO_DATA',
          createdAt: { gte: sinceMidnightUtc },
          metadata: { path: ['kriId'], equals: kri.id },
        },
        select: { id: true },
      });
      if (!alreadySent) {
        const title = 'KRI sin mediciones';
        const message = `"${kri.name}" no tiene mediciones registradas. Inicia su monitoreo.`;
        await notifyUsers(recipients, 'KRI_NO_DATA', title, message, { kriId: kri.id });
      }
    }
  }

  logger.info('kri-alerts: scan complete', { scanned: kris.length, red: redCount, yellow: yellowCount, stale: staleCount });
}

async function notifyUsers(
  userIds: string[],
  type: string,
  title: string,
  message: string,
  metadata: Record<string, unknown>,
): Promise<void> {
  for (const uid of userIds) {
    try {
      const notif = await notificationService.createForUser(uid, type, title, message, metadata);
      try {
        const io = getIO();
        io.to(`user:${uid}`).emit(WS_EVENTS.NOTIFICATION_NEW, notif);
      } catch { /* socket may not be initialized in test */ }
    } catch (err) {
      logger.error('kri-alerts: notify failed', { userId: uid, error: err instanceof Error ? err.message : String(err) });
    }
  }
}
