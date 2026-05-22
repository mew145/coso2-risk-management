import { prisma } from '../config/prisma.js';
import { notificationService } from '../modules/notifications/notification.service.js';
import { getIO } from '../websocket/socket.js';
import { WS_EVENTS } from '../websocket/events.js';
import { logger } from '../shared/utils/logger.js';

const REMINDER_DAYS = [7, 3, 0]; // antes del deadline
const OVERDUE_DAYS = [1, 7];      // después del deadline

const COMPLETED_STATUSES = ['COMPLETADO', 'COMPLETED'];

/**
 * Job diario:
 * MitigationPlans con deadline y followUpStatus != COMPLETADO:
 * - D-7, D-3, D-0: recordatorio al responsable
 * - D+1, D+7: alerta de vencido al responsable + manager del proyecto
 * Si followUpStatus distinto a COMPLETADO al D+1 → auto-marcar como VENCIDO.
 */
export async function runMitigationRemindersJob(): Promise<void> {
  const todayUtc = new Date();
  todayUtc.setUTCHours(0, 0, 0, 0);

  const sinceMidnightUtc = new Date();
  sinceMidnightUtc.setUTCHours(0, 0, 0, 0);

  const buckets = [
    ...REMINDER_DAYS.map((d) => ({ days: d, type: 'MITIGATION_DUE_SOON', label: d === 0 ? 'vence hoy' : `vence en ${d} día${d === 1 ? '' : 's'}` })),
    ...OVERDUE_DAYS.map((d) => ({ days: -d, type: 'MITIGATION_OVERDUE', label: `vencido hace ${d} día${d === 1 ? '' : 's'}` })),
  ];

  let totalNotified = 0;
  let autoMarkedOverdue = 0;

  for (const bucket of buckets) {
    const target = new Date(todayUtc.getTime() + bucket.days * 24 * 60 * 60 * 1000);
    const nextDay = new Date(target.getTime() + 24 * 60 * 60 * 1000);

    const plans = await prisma.mitigationPlan.findMany({
      where: {
        deadline: { gte: target, lt: nextDay },
        followUpStatus: { notIn: COMPLETED_STATUSES },
      },
      select: {
        id: true,
        proposedActions: true,
        responsibleUserId: true,
        deadline: true,
        followUpStatus: true,
        risk: { select: { id: true, description: true, projectId: true, project: { select: { managerId: true, name: true } } } },
      },
    });

    for (const plan of plans) {
      const recipients: string[] = [];
      if (plan.responsibleUserId) recipients.push(plan.responsibleUserId);
      if (bucket.type === 'MITIGATION_OVERDUE' && plan.risk?.project?.managerId) {
        recipients.push(plan.risk.project.managerId);
      }
      const uniqueRecipients = Array.from(new Set(recipients));

      const title = `Plan de mitigación ${bucket.label}`;
      const message = `Riesgo: ${plan.risk?.description ?? ''} — proyecto ${plan.risk?.project?.name ?? ''}`;
      const metadata = { mitigationPlanId: plan.id, riskId: plan.risk?.id, deadline: plan.deadline?.toISOString() };

      for (const uid of uniqueRecipients) {
        const already = await prisma.notification.findFirst({
          where: {
            userId: uid,
            type: bucket.type,
            createdAt: { gte: sinceMidnightUtc },
            metadata: { path: ['mitigationPlanId'], equals: plan.id },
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
          logger.error('mitigation-reminders: notify failed', { userId: uid, error: err instanceof Error ? err.message : String(err) });
        }
      }

      // Auto-mark as VENCIDO si pasó deadline y aún PENDIENTE/EN_CURSO
      if (bucket.days === -1 && plan.followUpStatus !== 'VENCIDO') {
        await prisma.mitigationPlan.update({
          where: { id: plan.id },
          data: { followUpStatus: 'VENCIDO' },
        });
        autoMarkedOverdue++;
      }
    }
  }

  logger.info('mitigation-reminders: scan complete', { notified: totalNotified, markedOverdue: autoMarkedOverdue });
}
