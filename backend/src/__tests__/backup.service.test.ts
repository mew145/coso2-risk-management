import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('../config/prisma.js', () => ({
  prisma: {
    backupRecord: { findMany: vi.fn(), count: vi.fn(), findFirst: vi.fn() },
    auditLog: { create: vi.fn() },
  },
}));

vi.mock('../jobs/backup.job.js', () => ({
  runBackupJob: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../shared/utils/audit.js', () => ({ writeAuditLog: vi.fn() }));

import { BackupService } from '../modules/backup/backup.service.js';
import { prisma } from '../config/prisma.js';
import { runBackupJob } from '../jobs/backup.job.js';
import { writeAuditLog } from '../shared/utils/audit.js';

describe('BackupService.list', () => {
  beforeEach(() => vi.clearAllMocks());

  it('devuelve resultado paginado por cursor', async () => {
    const rows = Array.from({ length: 3 }, (_, i) => ({ id: `b${i}`, type: 'automatic' }));
    vi.mocked(prisma.backupRecord.findMany).mockResolvedValue(rows as never);
    vi.mocked(prisma.backupRecord.count).mockResolvedValue(3 as never);

    const r = await new BackupService().list({ limit: 25 });
    expect(r.items).toHaveLength(3);
    expect(r.totalCount).toBe(3);
    expect(r.nextCursor).toBeNull();
  });

  it('marca nextCursor cuando hay más páginas', async () => {
    // limit 2 → repo trae limit+1=3 ítems → hay siguiente página
    const rows = [{ id: 'b0' }, { id: 'b1' }, { id: 'b2' }];
    vi.mocked(prisma.backupRecord.findMany).mockResolvedValue(rows as never);
    vi.mocked(prisma.backupRecord.count).mockResolvedValue(10 as never);

    const r = await new BackupService().list({ limit: 2 });
    expect(r.items).toHaveLength(2);
    expect(r.nextCursor).toBe('b1');
  });
});

describe('BackupService.runManual', () => {
  const TX = { __tx: true };
  const created = { id: 'bk1', type: 'manual', encrypted: true, sizeBytes: 1234 };

  beforeEach(() => {
    vi.clearAllMocks();
    // Simula el job: crea el registro y ejecuta el hook DENTRO de su transacción
    vi.mocked(runBackupJob).mockImplementation(async (opts) => {
      await opts?.onRecorded?.(TX as never, created);
    });
  });

  it('dispara el job manual y escribe el AuditLog dentro de la transacción del registro', async () => {
    vi.mocked(prisma.backupRecord.findFirst).mockResolvedValue(created as never);

    const r = await new BackupService().runManual('admin-1', '1.2.3.4');

    expect(runBackupJob).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'manual', userId: 'admin-1', onRecorded: expect.any(Function) }),
    );
    expect(writeAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'admin-1',
        action: 'CREATE',
        entityType: 'BackupRecord',
        entityId: 'bk1',
        ipAddress: '1.2.3.4',
      }),
      { tx: TX },
    );
    expect(prisma.backupRecord.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'bk1' } }),
    );
    expect(r).toEqual(created);
  });

  it('atomicidad: si writeAuditLog falla dentro del hook, runManual rechaza (el job revierte el registro)', async () => {
    vi.mocked(writeAuditLog).mockRejectedValueOnce(new Error('audit down'));

    await expect(new BackupService().runManual('admin-1')).rejects.toThrow('audit down');
    expect(prisma.backupRecord.findFirst).not.toHaveBeenCalled();
  });
});
