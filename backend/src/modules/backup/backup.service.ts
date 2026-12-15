import { prisma } from '../../config/prisma.js';
import { writeAuditLog } from '../../shared/utils/audit.js';
import { buildCursorArgs, buildPaginatedResult } from '../../shared/utils/pagination.js';
import { runBackupJob } from '../../jobs/backup.job.js';
import type { BackupQueryInput } from './backup.dto.js';

const backupSelect = {
  id: true,
  type: true,
  filePath: true,
  sizeBytes: true,
  status: true,
  checksum: true,
  encrypted: true,
  algorithm: true,
  createdAt: true,
  createdBy: { select: { id: true, fullName: true, email: true } },
} as const;

export class BackupService {
  async list(query: BackupQueryInput) {
    const limit = query.limit ?? 25;
    const args = buildCursorArgs({ cursor: query.cursor, limit });

    const [items, totalCount] = await Promise.all([
      prisma.backupRecord.findMany({ ...args, select: backupSelect }),
      prisma.backupRecord.count(),
    ]);

    return buildPaginatedResult(items, limit, totalCount);
  }

  /** Dispara un backup manual (cifrado si hay BACKUP_PUBLIC_KEY) y deja AuditLog. */
  async runManual(userId: string, ipAddress?: string) {
    // El BackupRecord y su AuditLog se escriben en la MISMA transacción (hook del job):
    // si la auditoría falla, no queda registro (y el job elimina el archivo generado).
    let createdId: string | undefined;
    await runBackupJob({
      type: 'manual',
      userId,
      onRecorded: async (tx, created) => {
        createdId = created.id;
        await writeAuditLog(
          {
            userId,
            action: 'CREATE',
            entityType: 'BackupRecord',
            entityId: created.id,
            newValues: {
              type: 'manual',
              encrypted: created.encrypted,
              sizeBytes: created.sizeBytes,
            },
            ipAddress,
          },
          { tx },
        );
      },
    });

    // Lectura post-commit (solo para responder; la auditoría ya quedó persistida)
    return prisma.backupRecord.findFirst({
      where: createdId ? { id: createdId } : { type: 'manual', createdById: userId },
      select: backupSelect,
      orderBy: { createdAt: 'desc' },
    });
  }
}

export const backupService = new BackupService();
