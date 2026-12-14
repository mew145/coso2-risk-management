import { prisma } from '../config/prisma.js';
import { logger } from '../shared/utils/logger.js';

/**
 * Retención de auditoría: poda SOLO ruido de sesión (LOGIN/LOGOUT/LOGIN_FAILED/
 * ACCOUNT_LOCKED) más viejo que `AUDIT_NOISE_RETENTION_DAYS`. Estos eventos NO están
 * encadenados (seq IS NULL) → el trigger append-only permite su borrado y la cadena
 * de hashes (mutaciones) nunca se toca → siempre verificable.
 */
const NOISE_ACTIONS = ['LOGIN', 'LOGOUT', 'LOGIN_FAILED', 'ACCOUNT_LOCKED'] as const;

export async function runAuditRetentionJob(): Promise<void> {
  const days = Number(process.env['AUDIT_NOISE_RETENTION_DAYS'] ?? 180);
  const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

  const res = await prisma.auditLog.deleteMany({
    where: { seq: null, action: { in: NOISE_ACTIONS as unknown as string[] } as never, createdAt: { lt: cutoff } },
  });

  logger.info('audit-retention: ruido de sesión podado', { count: res.count, retentionDays: days });
}
