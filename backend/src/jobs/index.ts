import { registerJob, startScheduler } from './scheduler.js';
import { runKriAlertsJob } from './kri-alerts.job.js';
import { runInstanceDeadlinesJob } from './instance-deadlines.job.js';
import { runMitigationRemindersJob } from './mitigation-reminders.job.js';
import { runBackupJob, runBackupWatchdogJob } from './backup.job.js';
import { runAuditRetentionJob } from './audit-retention.job.js';
import { startDiagnoseWorker } from './queue.js';

export { triggerJob, stopScheduler } from './scheduler.js';
export { getDiagnoseQueue, stopBullMqInfrastructure } from './queue.js';

/**
 * Registra jobs y arranca el scheduler.
 * Llamar UNA vez al startup del servidor.
 *
 * Horarios UTC (Bolivia es UTC-4, ajustar si se requiere hora local específica):
 * - 06:00 UTC = 02:00 Bolivia → backup DB (madrugada, mínimo tráfico)
 * - 09:00 UTC = 05:00 Bolivia → watchdog de respaldos (dead-man switch)
 * - 11:00 UTC = 07:00 Bolivia → deadlines (auditor empieza el día)
 * - 12:00 UTC = 08:00 Bolivia → KRI alerts
 * - 13:00 UTC = 09:00 Bolivia → mitigation reminders
 */
export function startJobs(): void {
  registerJob({ id: 'backup',               hourUtc: 6,  handler: runBackupJob });
  registerJob({ id: 'backup-watchdog',      hourUtc: 9,  handler: runBackupWatchdogJob });
  registerJob({ id: 'instance-deadlines',   hourUtc: 11, handler: runInstanceDeadlinesJob });
  registerJob({ id: 'kri-alerts',           hourUtc: 12, handler: runKriAlertsJob });
  registerJob({ id: 'mitigation-reminders', hourUtc: 13, handler: runMitigationRemindersJob });
  registerJob({ id: 'audit-retention',      hourUtc: 4,  handler: runAuditRetentionJob });
  startScheduler();
  // BullMQ worker para diagnósticos asíncronos (no bloquea request thread)
  startDiagnoseWorker();
}
