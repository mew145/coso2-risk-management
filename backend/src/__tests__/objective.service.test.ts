import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('../config/prisma.js', () => {
  const prisma: Record<string, unknown> = {
    auditProject: { findFirst: vi.fn() },
    objective: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    risk: { updateMany: vi.fn() },
    riskEvent: { updateMany: vi.fn() },
  };
  // $transaction: callback interactivo (tx = mismo mock) o array de promesas
  prisma.$transaction = vi.fn((arg: unknown) =>
    typeof arg === 'function' ? (arg as (tx: unknown) => unknown)(prisma) : Promise.all(arg as Promise<unknown>[]),
  );
  return { prisma };
});

vi.mock('../shared/utils/audit.js', () => ({ writeAuditLog: vi.fn() }));

import { ObjectiveService } from '../modules/objectives/objective.service.js';
import { prisma } from '../config/prisma.js';
import { writeAuditLog } from '../shared/utils/audit.js';
import { ObjectiveCategory } from '../generated/prisma/client.js';
import { UpdateObjectiveDto } from '../modules/objectives/objective.dto.js';

const USER = 'user-1';
const PROJECT = 'proj-1';

describe('ObjectiveService', () => {
  let service: ObjectiveService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new ObjectiveService();
  });

  describe('createObjective', () => {
    it('crea objetivo con AuditLog cuando el proyecto existe', async () => {
      vi.mocked(prisma.auditProject.findFirst).mockResolvedValue({ id: PROJECT } as never);
      vi.mocked(prisma.objective.create).mockResolvedValue({ id: 'obj-1' } as never);

      await service.createObjective(
        { projectId: PROJECT, title: 'Salvaguardar activos', category: ObjectiveCategory.OPERATIVO, toleranceThreshold: 9 },
        USER,
        '1.2.3.4',
      );

      expect(prisma.objective.create).toHaveBeenCalledTimes(1);
      expect(writeAuditLog).toHaveBeenCalledTimes(1);
      const log = vi.mocked(writeAuditLog).mock.calls[0]![0] as { entityType: string; action: string };
      expect(log.entityType).toBe('Objective');
      expect(log.action).toBe('CREATE');
    });

    it('rechaza con notFound cuando el proyecto no existe', async () => {
      vi.mocked(prisma.auditProject.findFirst).mockResolvedValue(null);
      await expect(
        service.createObjective(
          { projectId: 'missing', title: 'X', category: ObjectiveCategory.ESTRATEGICO },
          USER,
        ),
      ).rejects.toThrow(/Proyecto no encontrado/);
      expect(prisma.objective.create).not.toHaveBeenCalled();
    });
  });

  describe('updateObjective — optimistic locking', () => {
    const baseObjective = {
      id: 'obj-1', projectId: PROJECT, code: null, title: 'T', description: null,
      category: ObjectiveCategory.OPERATIVO, toleranceThreshold: 9, ownerUserId: null,
      status: 'ACTIVO', version: 3, createdAt: new Date(), updatedAt: new Date(),
    };

    it('lanza 409 STALE_VERSION cuando expectedVersion no coincide', async () => {
      vi.mocked(prisma.objective.findFirst).mockResolvedValue(baseObjective as never);
      await expect(
        service.updateObjective('obj-1', { title: 'Nuevo', expectedVersion: 1 }, USER),
      ).rejects.toMatchObject({ statusCode: 409, code: 'STALE_VERSION' });
      expect(prisma.objective.updateMany).not.toHaveBeenCalled();
    });

    it('UPDATE condicional por versión + AuditLog cuando expectedVersion coincide', async () => {
      vi.mocked(prisma.objective.findFirst).mockResolvedValue(baseObjective as never);
      vi.mocked(prisma.objective.updateMany).mockResolvedValue({ count: 1 } as never);

      await service.updateObjective('obj-1', { title: 'Nuevo título', expectedVersion: 3 }, USER);

      expect(prisma.objective.updateMany).toHaveBeenCalledWith(expect.objectContaining({
        where: { id: 'obj-1', version: 3, deletedAt: null },
        data: expect.objectContaining({ title: 'Nuevo título', version: { increment: 1 } }),
      }));
      expect(writeAuditLog).toHaveBeenCalledTimes(1);
      const log = vi.mocked(writeAuditLog).mock.calls[0]![0] as { previousValues: { title: string } };
      expect(log.previousValues.title).toBe('T');
    });

    it('carrera concurrente: misma versión leída pero updateMany afecta 0 filas → 409 sin AuditLog', async () => {
      vi.mocked(prisma.objective.findFirst).mockResolvedValue(baseObjective as never);
      vi.mocked(prisma.objective.updateMany).mockResolvedValue({ count: 0 } as never);

      await expect(
        service.updateObjective('obj-1', { title: 'Perdedor', expectedVersion: 3 }, USER),
      ).rejects.toMatchObject({ statusCode: 409, code: 'STALE_VERSION' });
      expect(writeAuditLog).not.toHaveBeenCalled();
    });

    it('rechaza con notFound cuando el objetivo no existe', async () => {
      vi.mocked(prisma.objective.findFirst).mockResolvedValue(null);
      await expect(
        service.updateObjective('missing', { title: 'X', expectedVersion: 0 }, USER),
      ).rejects.toThrow(/no encontrado/);
    });
  });

  describe('deleteObjective', () => {
    it('soft delete + limpia FK objectiveId en risks/eventos + AuditLog', async () => {
      vi.mocked(prisma.objective.findFirst).mockResolvedValue({
        id: 'obj-1', title: 'T', category: ObjectiveCategory.OPERATIVO,
      } as never);
      vi.mocked(prisma.objective.update).mockResolvedValue({ id: 'obj-1' } as never);
      vi.mocked(prisma.risk.updateMany).mockResolvedValue({ count: 2 } as never);
      vi.mocked(prisma.riskEvent.updateMany).mockResolvedValue({ count: 1 } as never);

      await service.deleteObjective('obj-1', USER);

      expect(prisma.objective.update).toHaveBeenCalledWith(expect.objectContaining({
        where: { id: 'obj-1' },
        data: expect.objectContaining({ deletedAt: expect.any(Date) }),
      }));
      expect(prisma.risk.updateMany).toHaveBeenCalledWith({ where: { objectiveId: 'obj-1' }, data: { objectiveId: null } });
      expect(prisma.riskEvent.updateMany).toHaveBeenCalledWith({ where: { objectiveId: 'obj-1' }, data: { objectiveId: null } });
      const log = vi.mocked(writeAuditLog).mock.calls[0]![0] as { newValues: { clearedObjectiveIdFromRisks: number; clearedObjectiveIdFromEvents: number } };
      expect(log.newValues.clearedObjectiveIdFromRisks).toBe(2);
      expect(log.newValues.clearedObjectiveIdFromEvents).toBe(1);
      // AuditLog dentro de la transacción (tx pasado)
      expect(vi.mocked(writeAuditLog).mock.calls[0]![1]).toEqual(expect.objectContaining({ tx: expect.anything() }));
    });
  });

  describe('UpdateObjectiveDto', () => {
    it('expectedVersion es obligatorio (mensaje en español)', () => {
      const r = UpdateObjectiveDto.safeParse({ title: 'Nuevo' });
      expect(r.success).toBe(false);
      expect(r.error?.issues[0]?.path).toEqual(['expectedVersion']);
      expect(r.error?.issues[0]?.message).toMatch(/expectedVersion es requerido/);
    });
    it('acepta expectedVersion entero', () => {
      expect(UpdateObjectiveDto.safeParse({ title: 'Nuevo', expectedVersion: 2 }).success).toBe(true);
    });
  });
});
