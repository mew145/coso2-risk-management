import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('../config/prisma.js', () => ({
  prisma: {
    backupRecord: { findFirst: vi.fn() },
    user: { findMany: vi.fn() },
  },
}));

vi.mock('../modules/notifications/notification.service.js', () => ({
  notificationService: { notifyUser: vi.fn().mockResolvedValue({}) },
}));

import { runBackupWatchdogJob } from '../jobs/backup.job.js';
import { prisma } from '../config/prisma.js';
import { notificationService } from '../modules/notifications/notification.service.js';

describe('runBackupWatchdogJob (dead-man switch)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.user.findMany).mockResolvedValue([{ id: 'admin-1' }] as never);
  });

  it('alerta a los admins cuando NO existe ningún backup', async () => {
    vi.mocked(prisma.backupRecord.findFirst).mockResolvedValue(null as never);

    await runBackupWatchdogJob();

    expect(notificationService.notifyUser).toHaveBeenCalledWith(
      'admin-1',
      'BACKUP_MISSING',
      expect.any(String),
      expect.stringContaining('No existe'),
      expect.any(Object),
    );
  });

  it('alerta cuando el último backup supera el umbral de 26h', async () => {
    const old = new Date(Date.now() - 40 * 3600 * 1000); // 40h
    vi.mocked(prisma.backupRecord.findFirst).mockResolvedValue({ createdAt: old } as never);

    await runBackupWatchdogJob();

    expect(notificationService.notifyUser).toHaveBeenCalledWith(
      'admin-1',
      'BACKUP_MISSING',
      expect.any(String),
      expect.any(String),
      expect.any(Object),
    );
  });

  it('NO alerta cuando hay un backup reciente', async () => {
    const recent = new Date(Date.now() - 2 * 3600 * 1000); // 2h
    vi.mocked(prisma.backupRecord.findFirst).mockResolvedValue({ createdAt: recent } as never);

    await runBackupWatchdogJob();

    expect(notificationService.notifyUser).not.toHaveBeenCalled();
  });
});
