import { prisma } from '../config/prisma.js';
import { ApprovalStatus } from '../generated/prisma/client.js';
import { notificationService } from '../modules/notifications/notification.service.js';
import { getIO } from '../websocket/socket.js';
import { WS_EVENTS } from '../websocket/events.js';
import { logger } from '../shared/utils/logger.js';

// Días previos al vencimiento que disparan recordatorios
const REMINDER_DAYS = [7, 3, 0];
// Días pasados el vencimiento que disparan alertas de "vencido"
const OVERDUE_DAYS = [1, 7, 30];

interface Bucket {
  daysOffset: number; // 7 (D-7), 0 (D-0), -1 (D+1), etc.
  type: 'INSTANCE_DUE_SOON' | 'INSTANCE_OVERDUE';
  labelEs: string;
}

const ACTIVE_STATUSES = [
  ApprovalStatus.EN_PROGRESO,
  ApprovalStatus.PENDIENTE_REVISION,
  ApprovalStatus.OBSERVADO,
  ApprovalStatus.PENDIENTE_APROBACION,
];

/**
 * Job diario:
 * Instancias con dueDate definido y status activo (no APROBADO):
 * - D-7, D-3, D-0: recordatorio
 * - D+1, D+7, D+30: vencido
 * Idempotencia por notificaciones del día.
 */
export async function runInstanceDeadlinesJob(): Promise<void> {
  const todayUtc = new Date();
  todayUtc.setUTCHours(0, 0, 0, 0);

  const buckets: Bucket[] = [
    ...REMINDER_DAYS.map((d): Bucket => ({
      daysOffset: d,
      type: 'INSTANCE_DUE_SOON',
      labelEs: d === 0 ? 'vence hoy' : `vence en ${d} día${d === 1 ? '' : 's'}`,
    })),
    ...OVERDUE_DAYS.map((d): Bucket => ({
      daysOffset: -d,
      type: 'INSTANCE_OVERDUE',
      labelEs: `vencida hace ${d} día${d === 1 ? '' : 's'}`,
    })),
  ];

  const sinceMidnightUtc = new Date();
  sinceMidnightUtc.setUTCHours(0, 0, 0, 0);

  let totalNotified = 0;

  for (const bucket of buckets) {
    const target = new Date(todayUtc.getTime() + bucket.daysOffset * 24 * 60 * 60 * 1000);
    const nextDay = new Date(target.getTime() + 24 * 60 * 60 * 1000);

    const instances = await prisma.questionnaireInstance.findMany({
      where: {
        deletedAt: null,
        status: { in: ACTIVE_STATUSES },
        dueDate: { gte: target, lt: nextDay },
      },
      select: {
        id: true,
        auditorId: true,
        projectId: true,
        dueDate: true,
        template: { select: { name: true, formCode: true } },
        project: { select: { name: true, managerId: true } },
      },
    });

    for (const inst of instances) {
      const recipients = Array.from(new Set([inst.auditorId, inst.project.managerId]));
      const title = `Cuestionario ${bucket.labelEs}`;
      const message = `"${inst.template.name}" (${inst.template.formCode}) — proyecto ${inst.project.name}`;
      const metadata = { instanceId: inst.id, projectId: inst.projectId, dueDate: inst.dueDate?.toISOString() };

      for (const uid of recipients) {
        const already = await prisma.notification.findFirst({
          where: {
            userId: uid,
            type: bucket.type,
            createdAt: { gte: sinceMidnightUtc },
            metadata: { path: ['instanceId'], equals: inst.id },
          },
          select: { id: true },
        });
        if (already) continue;

        try {
          const notif = await notificationService.createForUser(uid, bucket.type, title, message, metadata);
          try {
            const io = getIO();
            io.to(`user:${uid}`).emit(WS_EVENTS.NOTIFICATION_NEW, notif);
          } catch { /* socket may not be initialized */ }
          totalNotified++;
        } catch (err) {
          logger.error('instance-deadlines: notify failed', { userId: uid, error: err instanceof Error ? err.message : String(err) });
        }
      }
    }
  }

  logger.info('instance-deadlines: scan complete', { notified: totalNotified });
}
