import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('../config/prisma.js', () => {
  const prisma: Record<string, unknown> = {
    client: { findFirst: vi.fn() },
    riskAppetite: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
  };
  // $transaction ejecuta el callback con el mismo mock como cliente de transacción
  prisma.$transaction = vi.fn((fn: (tx: unknown) => unknown) => fn(prisma));
  return { prisma };
});

vi.mock('../shared/utils/audit.js', () => ({ writeAuditLog: vi.fn() }));

import { AppetiteService } from '../modules/appetite/appetite.service.js';
import { prisma } from '../config/prisma.js';
import { writeAuditLog } from '../shared/utils/audit.js';
import { ObjectiveCategory, AppetiteLevel } from '../generated/prisma/client.js';

const USER = 'user-1';
const CLIENT = 'client-1';

describe('AppetiteService', () => {
  let service: AppetiteService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new AppetiteService();
  });

  describe('createAppetite', () => {
    it('crea apetito con AuditLog cuando no hay duplicado', async () => {
      vi.mocked(prisma.client.findFirst).mockResolvedValue({ id: CLIENT } as never);
      vi.mocked(prisma.riskAppetite.findFirst).mockResolvedValue(null); // sin activo previo
      vi.mocked(prisma.riskAppetite.create).mockResolvedValue({ id: 'app-1' } as never);

      await service.createAppetite(
        { clientId: CLIENT, category: ObjectiveCategory.ESTRATEGICO, level: AppetiteLevel.MODERADO, maxExposureScore: 12 },
        USER,
      );

      expect(prisma.riskAppetite.create).toHaveBeenCalledTimes(1);
      expect(writeAuditLog).toHaveBeenCalledTimes(1);
      const log = vi.mocked(writeAuditLog).mock.calls[0]![0] as { entityType: string; action: string };
      expect(log.entityType).toBe('RiskAppetite');
      expect(log.action).toBe('CREATE');
    });

    it('rechaza con conflict cuando ya existe apetito activo para la categoría', async () => {
      vi.mocked(prisma.client.findFirst).mockResolvedValue({ id: CLIENT } as never);
      vi.mocked(prisma.riskAppetite.findFirst).mockResolvedValue({ id: 'app-existing' } as never);

      await expect(
        service.createAppetite(
          { clientId: CLIENT, category: ObjectiveCategory.ESTRATEGICO, level: AppetiteLevel.ALTO, maxExposureScore: 20 },
          USER,
        ),
      ).rejects.toMatchObject({ statusCode: 409 });
      expect(prisma.riskAppetite.create).not.toHaveBeenCalled();
    });

    it('rechaza con notFound cuando la empresa no existe', async () => {
      vi.mocked(prisma.client.findFirst).mockResolvedValue(null);
      await expect(
        service.createAppetite(
          { clientId: 'missing', category: ObjectiveCategory.OPERATIVO, level: AppetiteLevel.BAJO, maxExposureScore: 6 },
          USER,
        ),
      ).rejects.toThrow(/Empresa no encontrada/);
    });

    it('traduce violación del índice único parcial (P2002) a conflict, no 500', async () => {
      // findActive no detecta el duplicado (carrera TOCTOU) → el índice de DB lo atrapa
      vi.mocked(prisma.client.findFirst).mockResolvedValue({ id: CLIENT } as never);
      vi.mocked(prisma.riskAppetite.findFirst).mockResolvedValue(null);
      vi.mocked(prisma.riskAppetite.create).mockRejectedValue({ code: 'P2002' });

      await expect(
        service.createAppetite(
          { clientId: CLIENT, category: ObjectiveCategory.ESTRATEGICO, level: AppetiteLevel.MODERADO, maxExposureScore: 12 },
          USER,
        ),
      ).rejects.toMatchObject({ statusCode: 409 });
    });
  });

  describe('updateAppetite — optimistic locking', () => {
    const baseAppetite = {
      id: 'app-1', clientId: CLIENT, category: ObjectiveCategory.ESTRATEGICO,
      level: AppetiteLevel.MODERADO, maxExposureScore: 12, statement: null,
      version: 2, createdAt: new Date(), updatedAt: new Date(),
    };

    it('lanza 409 STALE_VERSION cuando expectedVersion no coincide', async () => {
      vi.mocked(prisma.riskAppetite.findFirst).mockResolvedValue(baseAppetite as never);
      await expect(
        service.updateAppetite('app-1', { maxExposureScore: 15, expectedVersion: 0 }, USER),
      ).rejects.toMatchObject({ statusCode: 409, code: 'STALE_VERSION' });
      expect(prisma.riskAppetite.updateMany).not.toHaveBeenCalled();
    });

    it('UPDATE condicional por versión + AuditLog cuando expectedVersion coincide', async () => {
      vi.mocked(prisma.riskAppetite.findFirst).mockResolvedValue(baseAppetite as never);
      vi.mocked(prisma.riskAppetite.updateMany).mockResolvedValue({ count: 1 } as never);

      await service.updateAppetite('app-1', { maxExposureScore: 15, expectedVersion: 2 }, USER);

      expect(prisma.riskAppetite.updateMany).toHaveBeenCalledWith(expect.objectContaining({
        where: { id: 'app-1', version: 2, deletedAt: null },
      }));
      expect(writeAuditLog).toHaveBeenCalledTimes(1);
    });

    it('carrera concurrente: updateMany count 0 → 409 STALE_VERSION', async () => {
      vi.mocked(prisma.riskAppetite.findFirst).mockResolvedValue(baseAppetite as never);
      vi.mocked(prisma.riskAppetite.updateMany).mockResolvedValue({ count: 0 } as never);
      await expect(
        service.updateAppetite('app-1', { maxExposureScore: 15, expectedVersion: 2 }, USER),
      ).rejects.toMatchObject({ statusCode: 409, code: 'STALE_VERSION' });
      expect(writeAuditLog).not.toHaveBeenCalled();
    });
  });

  describe('deleteAppetite', () => {
    it('hace soft delete y registra AuditLog', async () => {
      vi.mocked(prisma.riskAppetite.findFirst).mockResolvedValue({
        id: 'app-1', category: ObjectiveCategory.ESTRATEGICO, level: AppetiteLevel.MODERADO, maxExposureScore: 12,
      } as never);
      vi.mocked(prisma.riskAppetite.update).mockResolvedValue({ id: 'app-1' } as never);

      await service.deleteAppetite('app-1', USER);

      expect(prisma.riskAppetite.update).toHaveBeenCalledWith(expect.objectContaining({
        where: { id: 'app-1' },
        data: expect.objectContaining({ deletedAt: expect.any(Date) }),
      }));
      expect(writeAuditLog).toHaveBeenCalledTimes(1);
    });
  });
});
